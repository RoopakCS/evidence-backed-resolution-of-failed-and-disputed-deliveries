using Docket.Messaging;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using TicketManagementService.Data;
using TicketManagementService.Models;
using Xunit;

namespace NotificationService.Tests;

public sealed class OutboxTests
{
    [Fact]
    public async Task FailedPublishRetainsEventAndConfirmedPublishMarksItProcessed()
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        var publisher = new Mock<IEventPublisher>();
        var registration = new ServiceCollection().AddDbContext<TicketDbContext>(o => o.UseSqlite(connection)).AddSingleton(publisher.Object);
        await using var services = registration.BuildServiceProvider();
        var db = services.GetRequiredService<TicketDbContext>(); await db.Database.EnsureCreatedAsync();
        var message = new OutboxMessage { EventId = Guid.NewGuid(), EventType = "TicketCreated", Payload = "{}" };
        db.OutboxMessages.Add(message); await db.SaveChangesAsync();
        var worker = new OutboxWorker<TicketDbContext, OutboxMessage>(services.GetRequiredService<IServiceScopeFactory>(), NullLogger<OutboxWorker<TicketDbContext, OutboxMessage>>.Instance, new RabbitMqSettings());
        publisher.Setup(p => p.PublishAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ThrowsAsync(new IOException("Broker offline"));
        await worker.DispatchAsync(default); db.ChangeTracker.Clear();
        var retained = await db.OutboxMessages.SingleAsync(); Assert.Null(retained.ProcessedAt); Assert.Equal(1, retained.RetryCount); Assert.NotNull(retained.LastError);
        retained.LockedUntil = DateTime.UtcNow.AddMinutes(-1); await db.SaveChangesAsync();
        publisher.Setup(p => p.PublishAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
        await worker.DispatchAsync(default); db.ChangeTracker.Clear(); Assert.NotNull((await db.OutboxMessages.SingleAsync()).ProcessedAt);
    }
}
