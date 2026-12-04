using System.Text;
using System.Text.Json;
using Contracts;
using Docket.Messaging;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using RabbitMQ.Client;
using Xunit;

namespace NotificationService.Tests;

// Uses an existing local broker. Never targets the application's queues.
public sealed class BrokerFactAttribute : FactAttribute
{
    public BrokerFactAttribute()
    {
        if (Environment.GetEnvironmentVariable("DOCKET_RABBITMQ_TESTS") != "1")
            Skip = "Set DOCKET_RABBITMQ_TESTS=1 with an available RabbitMQ broker and RABBITMQ_* credentials.";
    }
}

public sealed class RabbitMqIntegrationTests
{
    [BrokerFact]
    public async Task ConfirmedEventRoutesPersistentlyAndSurvivesConnectionReplacement()
    {
        var settings = Settings();
        await using var connection = new RabbitMqConnection(settings);
        var publisher = new EventPublisher(connection, settings, NullLogger<EventPublisher>.Instance);
        var evt = new DeliveryAttemptCompleted { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, ShipmentId = Guid.NewGuid(), AttemptId = Guid.NewGuid() };
        try
        {
            await publisher.PublishAsync(nameof(DeliveryAttemptCompleted), JsonSerializer.Serialize(evt), default);
            var first = await connection.GetAsync(default);
            await first.CloseAsync();
            var second = await connection.GetAsync(default);
            await using var channel = await second.CreateChannelAsync();
            var delivery = await channel.BasicGetAsync(settings.Queue, false);
            Assert.NotNull(delivery); Assert.Equal(evt.EventId.ToString(), delivery.BasicProperties.MessageId);
            Assert.True(delivery.BasicProperties.Persistent); Assert.Equal("delivery.attempt.completed", delivery.RoutingKey);
            await channel.BasicAckAsync(delivery.DeliveryTag, false);
        }
        finally { await Cleanup(connection, settings); }
    }

    [BrokerFact]
    public async Task RetryQueueReturnsMessageAndDeadLetterQueueRetainsFailure()
    {
        var settings = Settings();
        await using var connection = new RabbitMqConnection(settings);
        var conn = await connection.GetAsync(default);
        await using var channel = await conn.CreateChannelAsync(new CreateChannelOptions(true, true));
        await NotificationTopology.DeclareAsync(channel, settings, default);
        try
        {
            await channel.BasicPublishAsync("", $"{settings.Queue}.retry.1", true,
                new BasicProperties { Persistent = true, Type = "invalid", MessageId = Guid.NewGuid().ToString(),
                    Headers = new Dictionary<string, object?> { ["notification-retry"] = 1 } }, Encoding.UTF8.GetBytes("{}"));
            BasicGetResult? delivery = null;
            for (var i = 0; i < 50 && delivery is null; i++)
            { await Task.Delay(200); delivery = await channel.BasicGetAsync(settings.Queue, false); }
            Assert.NotNull(delivery);
            Assert.Equal(1, Convert.ToInt32(delivery.BasicProperties.Headers!["notification-retry"]));
            await channel.BasicNackAsync(delivery.DeliveryTag, false, false);
            BasicGetResult? dead = null;
            for (var i = 0; i < 50 && dead is null; i++)
            { await Task.Delay(200); dead = await channel.BasicGetAsync(settings.DeadLetterQueue, true); }
            Assert.NotNull(dead);
        }
        finally { await Cleanup(connection, settings); }
    }

    private static RabbitMqSettings Settings()
    {
        var s = RabbitMqSettings.Load(new ConfigurationBuilder().AddEnvironmentVariables().Build());
        var suffix = Guid.NewGuid().ToString("N");
        s.Exchange = $"docket.test.{suffix}"; s.Queue = $"notification.test.{suffix}";
        s.DeadLetterExchange = $"docket.test.dlx.{suffix}"; s.DeadLetterQueue = $"notification.test.dlq.{suffix}";
        s.RetryDelaysSeconds = [1, 2];
        return s;
    }
    private static async Task Cleanup(RabbitMqConnection connection, RabbitMqSettings s)
    {
        var conn = await connection.GetAsync(default); await using var channel = await conn.CreateChannelAsync();
        await channel.QueueDeleteAsync(s.Queue, false, false);
        await channel.QueueDeleteAsync(s.DeadLetterQueue, false, false);
        for (var i = 0; i < s.RetryDelaysSeconds.Length; i++) await channel.QueueDeleteAsync($"{s.Queue}.retry.{i + 1}", false, false);
        await channel.ExchangeDeleteAsync(s.Exchange); await channel.ExchangeDeleteAsync(s.DeadLetterExchange);
    }
}
