using Contracts;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using NotificationService.BackgroundServices;
using NotificationService.Clients.Interfaces;
using NotificationService.Configuration;
using NotificationService.Data;
using NotificationService.Handlers.Driver;
using NotificationService.Messaging.Serialization;
using NotificationService.Models;
using NotificationService.Models.Enums;
using NotificationService.Services.Implementations;
using NotificationService.Services.Interfaces;
using Xunit;

namespace NotificationService.Tests;

public sealed class NotificationEventHandlerTests : IDisposable
{
    private readonly SqliteConnection connection = new("Data Source=:memory:");
    private readonly ServiceProvider services;
    private readonly NotificationDbContext db;
    private readonly Mock<IEmailService> email = new();
    private readonly Mock<IShipmentServiceClient> shipments = new();
    private readonly EmailSettings settings = new();
    private readonly Guid userId = Guid.NewGuid();
    public NotificationEventHandlerTests()
    {
        connection.Open();
        var registrations = new ServiceCollection();
        registrations.AddDbContext<NotificationDbContext>(o => o.UseSqlite(connection));
        registrations.AddSingleton(email.Object);
        registrations.AddSingleton(Mock.Of<IIdentityServiceClient>());
        services = registrations.BuildServiceProvider();
        db = services.GetRequiredService<NotificationDbContext>(); db.Database.EnsureCreated();
        shipments.Setup(s => s.GetCustomerIdByShipmentAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(userId);
    }
    private NotificationIntentService Intents() => new(db, Options.Create(new AdminNotificationSettings()));
    private NotificationEventHandler Handler() => new(shipments.Object, new EmailTemplateService(), Intents());
    private DeliveryAttemptCompleted Completed() => new() { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, AttemptId = Guid.NewGuid(), ShipmentId = Guid.NewGuid() };
    private EmailDeliveryWorker Worker() => new(services.GetRequiredService<IServiceScopeFactory>(), Options.Create(settings), NullLogger<EmailDeliveryWorker>.Instance);
    [Fact]
    public async Task DuplicateProducesOneNotificationAndDeliveryWithoutSendingEmail()
    {
        var evt = Completed(); await Handler().HandleDeliveryAttemptCompletedAsync(evt); await Handler().HandleDeliveryAttemptCompletedAsync(evt);
        Assert.Equal(1, await db.Notifications.CountAsync()); Assert.Equal(1, await db.NotificationDeliveries.CountAsync()); Assert.Equal(1, await db.ProcessedEvents.CountAsync());
        email.Verify(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task DisabledEmailStillCreatesInboxNotification()
    {
        db.NotificationPreferences.Add(new NotificationPreference { UserId = userId, Channel = NotificationChannel.Email, Enabled = false }); await db.SaveChangesAsync();
        await Handler().HandleDeliveryAttemptCompletedAsync(Completed());
        Assert.Single(await db.Notifications.ToListAsync()); Assert.Empty(await db.NotificationDeliveries.ToListAsync()); Assert.Single(await db.ProcessedEvents.ToListAsync());
    }
    [Fact]
    public async Task MissingSmtpLeavesPendingDeliveryWithNoAttempts()
    {
        await Handler().HandleDeliveryAttemptCompletedAsync(Completed()); await Worker().DeliverBatchAsync(default);
        var delivery = await db.NotificationDeliveries.SingleAsync(); Assert.Equal(DeliveryStatus.Pending, delivery.Status); Assert.Equal(0, delivery.Attempts);
        email.Verify(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()), Times.Never);
    }
    [Fact]
    public async Task TransientEmailFailureSchedulesRetryThenStopsAtLimit()
    {
        settings.DeliveryEnabled = true; settings.SmtpHost = "mock.invalid"; settings.FromEmail = "sender@example.com"; settings.MaxAttempts = 2;
        await Intents().PersistAsync(Guid.NewGuid(), "DriverActivated", userId, NotificationType.General, userId, "Account", new EmailTemplate { Subject = "Test", HtmlBody = "Test", PlainTextBody = "Test" }, default, "driver@example.com");
        email.Setup(e => e.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>())).ReturnsAsync(EmailSendResult.Failed("Temporary failure", true));
        await Worker().DeliverBatchAsync(default); db.ChangeTracker.Clear();
        var first = await db.NotificationDeliveries.SingleAsync(); Assert.Equal(DeliveryStatus.Pending, first.Status); Assert.Equal(1, first.Attempts); Assert.True(first.NextAttemptAt > DateTime.UtcNow);
        first.NextAttemptAt = DateTime.UtcNow.AddMinutes(-1); await db.SaveChangesAsync();
        await Worker().DeliverBatchAsync(default); db.ChangeTracker.Clear();
        var final = await db.NotificationDeliveries.SingleAsync(); Assert.Equal(DeliveryStatus.Failed, final.Status); Assert.Equal(2, final.Attempts);
    }
    [Fact]
    public async Task DriverLinkIsKeptOutOfInboxAndNameIsEscaped()
    {
        await new DriverAccountHandler(Intents()).HandleAsync(new DriverCreated { EventId = Guid.NewGuid(), UserId = userId, Email = "driver@example.com", FullName = "<script>", ActionUrl = "https://driver.example/account#token=secret", ExpiresAt = DateTime.UtcNow.AddHours(1) }, default);
        Assert.DoesNotContain("secret", (await db.Notifications.SingleAsync()).Body);
        var delivery = await db.NotificationDeliveries.SingleAsync(); Assert.Contains("token=secret", delivery.HtmlBody); Assert.DoesNotContain("<script>", delivery.HtmlBody);
    }
    [Fact]
    public async Task DispatcherRejectsInvalidIdentityAndUnknownType()
    {
        var dispatcher = new NotificationEventDispatcher(Handler(), new DriverAccountHandler(Intents()), db);
        var evt = Completed(); var bytes = System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(evt);
        await Assert.ThrowsAsync<InvalidDataException>(() => dispatcher.DispatchAsync("unknown", bytes, null, default));
        await Assert.ThrowsAsync<InvalidDataException>(() => dispatcher.DispatchAsync("unknown", bytes, evt.EventId.ToString(), default));
        Assert.Empty(await db.ProcessedEvents.ToListAsync());
    }
    [Fact]
    public async Task AllCustomerEventsPersist()
    {
        var h = Handler(); var shipment = Guid.NewGuid(); await h.HandleDeliveryAttemptCompletedAsync(Completed());
        await h.HandleDeliveryAttemptFailedAsync(new() { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, AttemptId = Guid.NewGuid(), ShipmentId = shipment, Reason = "No answer" });
        await h.HandleShipmentInstructionUpdatedAsync(new() { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, ShipmentId = shipment, InstructionId = Guid.NewGuid(), State = "Active" });
        await h.HandleShipmentOutForDeliveryAsync(new() { EventId = Guid.NewGuid(), CustomerId = userId, ShipmentId = shipment, TrackingNumber = "TRACK-1" });
        await h.HandleTicketCreatedAsync(new() { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, ShipmentId = shipment, TicketId = Guid.NewGuid(), Source = "CustomerDispute", Severity = "High" });
        await h.HandleTicketStatusUpdatedAsync(new() { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, ShipmentId = shipment, TicketId = Guid.NewGuid(), NewStatus = "Resolved" });
        Assert.Equal(6, await db.Notifications.CountAsync()); Assert.Equal(6, await db.NotificationDeliveries.CountAsync());
    }
    [Fact]
    public void TemplatesEscapeTextAndOmitDatabaseIds()
    {
        var evt = new DeliveryAttemptFailed { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, AttemptId = Guid.NewGuid(), ShipmentId = Guid.NewGuid(), Reason = "<script>alert(1)</script>" };
        var template = new EmailTemplateService().BuildDeliveryAttemptFailed(evt);
        Assert.DoesNotContain("<script>", template.HtmlBody); Assert.DoesNotContain(evt.ShipmentId.ToString(), template.HtmlBody); Assert.DoesNotContain(evt.AttemptId.ToString(), template.PlainTextBody);
    }
    [Theory]
    [InlineData(0, false)]
    [InlineData(2, false)]
    [InlineData(3, true)]
    [InlineData(8, true)]
    public void ConsumerRetriesStopAtConfiguredLimit(int retries, bool dead) =>
        Assert.Equal(dead, NotificationService.Messaging.Consumers.ConsumerRetryPolicy.ShouldDeadLetter(new HttpRequestException(), retries, 3));
    [Fact]
    public void PermanentPayloadFailureGoesStraightToDeadLetters() =>
        Assert.True(NotificationService.Messaging.Consumers.ConsumerRetryPolicy.ShouldDeadLetter(new InvalidDataException(), 0, 3));
    public void Dispose() { services.Dispose(); connection.Dispose(); }
}
