using Docket.Messaging;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Docket.Messaging;

public abstract class RabbitMqSubscriber(RabbitMqConnection connection, RabbitMqSettings settings,
    IServiceScopeFactory scopes, ILogger logger) : BackgroundService
{
    protected abstract Task HandleEventAsync(IServiceProvider services, string type, byte[] body, string? messageId, CancellationToken ct);
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var conn = await connection.GetAsync(stoppingToken);
                await using var channel = await conn.CreateChannelAsync(new CreateChannelOptions(true, true), stoppingToken);
                await NotificationTopology.DeclareAsync(channel, settings, stoppingToken);
                await channel.BasicQosAsync(0, 1, false, stoppingToken);
                var consumer = new AsyncEventingBasicConsumer(channel);
                consumer.ReceivedAsync += async (_, ea) =>
                {
                    var body = ea.Body.ToArray();
                    var type = ea.BasicProperties.Type ?? "";
                    var id = ea.BasicProperties.MessageId;
                    try
                    {
                        using var scope = scopes.CreateScope();
                        await HandleEventAsync(scope.ServiceProvider, type, body, id, stoppingToken);
                        await channel.BasicAckAsync(ea.DeliveryTag, false, stoppingToken);
                        logger.LogInformation("Persisted event {EventId} {EventType}", id, type);
                    }
                    catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
                    catch (Exception ex)
                    {
                        try
                        {
                            var count = ea.BasicProperties.Headers?.TryGetValue("notification-retry", out var retry) == true ? Convert.ToInt32(retry) : 0;
                            var dead = ConsumerRetryPolicy.ShouldDeadLetter(ex, count, settings.RetryDelaysSeconds.Length);
                            var props = new BasicProperties { Persistent = true, Type = type, MessageId = id,
                                CorrelationId = ea.BasicProperties.CorrelationId ?? id, ContentType = "application/json",
                                Headers = new Dictionary<string, object?> { ["notification-retry"] = count + 1,
                                    ["failure-type"] = ex.GetType().Name } };
                            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                            timeout.CancelAfter(TimeSpan.FromSeconds(20));
                            await channel.BasicPublishAsync(dead ? settings.DeadLetterExchange : "",
                                dead ? settings.Queue : $"{settings.Queue}.retry.{count + 1}", true, props, body, timeout.Token);
                            await channel.BasicAckAsync(ea.DeliveryTag, false, stoppingToken);
                            logger.LogWarning("Event {EventId} {Disposition}, retry {Retry}, error {ErrorType}", id,
                                dead ? "dead-lettered" : "deferred", count + 1, ex.GetType().Name);
                        }
                        catch (Exception) when (!stoppingToken.IsCancellationRequested)
                        {
                            // Keep original delivery if a retry/DLQ publish cannot be confirmed.
                            await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
                            await channel.BasicNackAsync(ea.DeliveryTag, false, true, stoppingToken);
                        }
                    }
                };
                var tag = await channel.BasicConsumeAsync(settings.Queue, false, consumer, stoppingToken);
                try { while (channel.IsOpen && !stoppingToken.IsCancellationRequested) await Task.Delay(1000, stoppingToken); }
                finally { if (channel.IsOpen) await channel.BasicCancelAsync(tag, cancellationToken: CancellationToken.None); }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogWarning("Event consumer reconnecting ({ErrorType}).", ex.GetType().Name); }
            if (!stoppingToken.IsCancellationRequested) await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
        }
    }
}
