using System.Text.Json;
using Contracts;
using Docket.Messaging;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using NotificationService.Configuration;
using NotificationService.Data;
using NotificationService.Handlers.Driver;
using NotificationService.Messaging.Consumers;
using NotificationService.Messaging.Serialization;
using NotificationService.Services.Implementations;
using NotificationService.Services.Interfaces;
using TicketManagementService.Data;
using TicketManagementService.Messaging;
using TicketManagementService.Repositories.Implementations;
using TicketManagementService.Repositories.Interfaces;
using TicketManagementService.Services.Implementations;
using TicketManagementService.Services.Interfaces;
using Xunit;

namespace NotificationService.Tests;

public sealed class FailurePipelineIntegrationTests
{
    [BrokerFact]
    public async Task FailedAttemptCreatesTicketAndCustomerNotificationsThroughIndependentQueues()
    {
        var settings = RabbitMqSettings.Load(new ConfigurationBuilder().AddEnvironmentVariables().Build());
        var id = Guid.NewGuid().ToString("N");
        settings.Exchange = "docket.test.failure." + id;
        settings.Queue = "notification.test." + id;
        settings.TicketQueue = "ticket.test." + id;
        settings.DeadLetterExchange = "docket.test.dlx." + id;
        settings.DeadLetterQueue = settings.Queue + ".dlq";
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["RabbitMQ:Host"] = settings.Host, ["RabbitMQ:Port"] = settings.Port.ToString(),
            ["RabbitMQ:User"] = settings.User, ["RabbitMQ:Password"] = settings.Password,
            ["RabbitMQ:VirtualHost"] = settings.VirtualHost, ["RabbitMQ:Exchange"] = settings.Exchange,
            ["RabbitMQ:TicketQueue"] = settings.TicketQueue, ["RabbitMQ:DeadLetterExchange"] = settings.DeadLetterExchange
        }).Build();
        var ticketFile = Path.Combine(Path.GetTempPath(), "docket_ticket_pipeline_" + id + ".db");
        var notificationFile = Path.Combine(Path.GetTempPath(), "docket_notification_pipeline_" + id + ".db");
        var user = Guid.NewGuid();
        var notificationShipment = new Mock<NotificationService.Clients.Interfaces.IShipmentServiceClient>();
        notificationShipment.Setup(c => c.GetCustomerIdByShipmentAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(user);
        var services = new ServiceCollection();
        services.AddSingleton<IConfiguration>(config); services.AddSingleton(settings);
        services.AddSingleton<RabbitMqConnection>(); services.AddSingleton<IEventPublisher, EventPublisher>(); services.AddLogging();
        services.AddDbContext<TicketDbContext>(o => o.UseSqlite("Data Source=" + ticketFile));
        services.AddDbContext<NotificationDbContext>(o => o.UseSqlite("Data Source=" + notificationFile));
        services.AddScoped<ITicketRepository, TicketRepository>(); services.AddScoped<IExceptionRuleRepository, ExceptionRuleRepository>();
        services.AddScoped<IExceptionRuleEvaluator, ExceptionRuleEvaluator>(); services.AddScoped<FailureTicketHandler>();
        services.AddSingleton(Mock.Of<TicketManagementService.Clients.Interfaces.IShipmentServiceClient>());
        services.AddSingleton(notificationShipment.Object);
        services.AddSingleton<IEmailTemplateService, EmailTemplateService>();
        services.AddSingleton<IOptions<AdminNotificationSettings>>(Options.Create(new AdminNotificationSettings()));
        services.AddScoped<NotificationIntentService>(); services.AddScoped<DriverAccountHandler>();
        services.AddScoped<INotificationEventHandler, NotificationEventHandler>(); services.AddScoped<NotificationEventDispatcher>();
        await using var provider = services.BuildServiceProvider();
        using (var scope = provider.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<TicketDbContext>().Database.EnsureCreatedAsync();
            await scope.ServiceProvider.GetRequiredService<NotificationDbContext>().Database.EnsureCreatedAsync();
        }
        var connection = provider.GetRequiredService<RabbitMqConnection>();
        using var ticketWorker = new FailureTicketConsumer(connection, config, provider.GetRequiredService<IServiceScopeFactory>(), NullLogger<FailureTicketConsumer>.Instance);
        using var notificationWorker = new NotificationEventConsumer(connection, settings, provider.GetRequiredService<IServiceScopeFactory>(), NullLogger<NotificationEventConsumer>.Instance);
        try
        {
            await ticketWorker.StartAsync(default); await notificationWorker.StartAsync(default);
            var evt = new DeliveryAttemptFailed { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow,
                ShipmentId = Guid.NewGuid(), AttemptId = Guid.NewGuid(), CustomerId = user, DriverId = Guid.NewGuid(),
                Reason = "AddressIssue", FailureSubReason = "IncorrectAddress", AttemptNote = "Address needs correction" };
            var publisher = provider.GetRequiredService<IEventPublisher>();
            await publisher.PublishAsync(nameof(DeliveryAttemptFailed), JsonSerializer.Serialize(evt), default);
            await publisher.PublishAsync(nameof(DeliveryAttemptFailed), JsonSerializer.Serialize(evt), default);
            await Until(async () => { using var scope = provider.CreateScope(); return await scope.ServiceProvider.GetRequiredService<TicketDbContext>().Tickets.CountAsync() == 1; });
            var outbox = new OutboxWorker<TicketDbContext, TicketManagementService.Models.OutboxMessage>(provider.GetRequiredService<IServiceScopeFactory>(),
                NullLogger<OutboxWorker<TicketDbContext, TicketManagementService.Models.OutboxMessage>>.Instance, settings);
            await outbox.DispatchAsync(default);
            await Until(async () => { using var scope = provider.CreateScope(); return await scope.ServiceProvider.GetRequiredService<NotificationDbContext>().Notifications.CountAsync() == 2; });
            using var final = provider.CreateScope();
            var tickets = final.ServiceProvider.GetRequiredService<TicketDbContext>();
            var notifications = final.ServiceProvider.GetRequiredService<NotificationDbContext>();
            Assert.True((await tickets.Tickets.SingleAsync()).BlocksDelivery);
            Assert.Equal(2, await notifications.NotificationDeliveries.CountAsync());
            Assert.All(await notifications.NotificationDeliveries.ToListAsync(), d => Assert.Equal(NotificationService.Models.Enums.DeliveryStatus.Pending, d.Status));
        }
        finally
        {
            using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            await ticketWorker.StopAsync(stop.Token); await notificationWorker.StopAsync(stop.Token);
            var conn = await connection.GetAsync(default); await using var channel = await conn.CreateChannelAsync();
            foreach (var q in new[] { settings.Queue, settings.TicketQueue })
            {
                await channel.QueueDeleteAsync(q, false, false); await channel.QueueDeleteAsync(q + ".dlq", false, false);
                for (var i = 0; i < settings.RetryDelaysSeconds.Length; i++) await channel.QueueDeleteAsync($"{q}.retry.{i + 1}", false, false);
            }
            await channel.ExchangeDeleteAsync(settings.Exchange); await channel.ExchangeDeleteAsync(settings.DeadLetterExchange);
            // Only these uniquely named temporary test files are removed.
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            File.Delete(ticketFile); File.Delete(notificationFile);
        }
    }
    private static async Task Until(Func<Task<bool>> condition)
    {
        for (var i = 0; i < 100; i++) { if (await condition()) return; await Task.Delay(200); }
        Assert.Fail("Timed out waiting for the isolated RabbitMQ pipeline.");
    }
}
