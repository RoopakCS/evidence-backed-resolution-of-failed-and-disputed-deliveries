using Microsoft.Extensions.Logging;
using System.Text;
using System.Text.Json;
using RabbitMQ.Client;

namespace Docket.Messaging;

public interface IEventPublisher
{
    Task PublishAsync(string eventType, string payload, CancellationToken ct);
}

public sealed class EventPublisher(RabbitMqConnection connection, RabbitMqSettings settings, ILogger<EventPublisher> logger) : IEventPublisher
{
    public async Task PublishAsync(string eventType, string payload, CancellationToken ct)
    {
        if (!settings.RoutingKeys.TryGetValue(eventType, out var route)) throw new InvalidDataException("Unsupported outbox event type.");
        using var doc = JsonDocument.Parse(payload);
        var idProperty = doc.RootElement.EnumerateObject().First(p => p.Name.Equals("eventId", StringComparison.OrdinalIgnoreCase));
        var id = idProperty.Value.GetGuid();
        if (id == Guid.Empty) throw new InvalidDataException("EventId is required.");
        var conn = await connection.GetAsync(ct);
        await using var channel = await conn.CreateChannelAsync(new CreateChannelOptions(true, true), ct);
        await NotificationTopology.DeclareAsync(channel, settings, ct);
        if (eventType == nameof(Contracts.DeliveryAttemptFailed))
            await NotificationTopology.DeclareAsync(channel, settings.ForSubscriber(settings.TicketQueue, eventType), ct);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(20));
        await channel.BasicPublishAsync(settings.Exchange, route, true, new BasicProperties
        { Persistent = true, ContentType = "application/json", Type = eventType, MessageId = id.ToString(), CorrelationId = id.ToString() },
            Encoding.UTF8.GetBytes(payload), timeout.Token);
        logger.LogInformation("Published event {EventId} {EventType} using {RoutingKey}", id, eventType, route);
    }
}
