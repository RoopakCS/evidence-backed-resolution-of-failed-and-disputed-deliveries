using RabbitMQ.Client;

namespace Docket.Messaging;

public static class NotificationTopology
{
    public static async Task DeclareAsync(IChannel channel, RabbitMqSettings s, CancellationToken ct)
    {
        await channel.ExchangeDeclareAsync(s.Exchange, ExchangeType.Topic, true, cancellationToken: ct);
        await channel.ExchangeDeclareAsync(s.DeadLetterExchange, ExchangeType.Direct, true, cancellationToken: ct);
        await channel.QueueDeclareAsync(s.DeadLetterQueue, true, false, false, new Dictionary<string, object?> { ["x-queue-type"] = "quorum" }, cancellationToken: ct);
        await channel.QueueBindAsync(s.DeadLetterQueue, s.DeadLetterExchange, s.Queue, cancellationToken: ct);
        await channel.QueueDeclareAsync(s.Queue, true, false, false, new Dictionary<string, object?>
        { ["x-queue-type"] = "quorum", ["x-dead-letter-strategy"] = "at-least-once", ["x-overflow"] = "reject-publish", ["x-dead-letter-exchange"] = s.DeadLetterExchange, ["x-dead-letter-routing-key"] = s.Queue }, cancellationToken: ct);
        foreach (var key in s.RoutingKeys.Values)
            await channel.QueueBindAsync(s.Queue, s.Exchange, key, cancellationToken: ct);
        // Retry queues return directly to this subscriber, without redelivering to other services.
        for (var i = 0; i < s.RetryDelaysSeconds.Length; i++)
            await channel.QueueDeclareAsync($"{s.Queue}.retry.{i + 1}", true, false, false,
                new Dictionary<string, object?> { ["x-queue-type"] = "quorum", ["x-dead-letter-strategy"] = "at-least-once", ["x-overflow"] = "reject-publish", ["x-message-ttl"] = s.RetryDelaysSeconds[i] * 1000,
                    ["x-dead-letter-exchange"] = "", ["x-dead-letter-routing-key"] = s.Queue }, cancellationToken: ct);
    }
}
