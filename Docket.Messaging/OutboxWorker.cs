using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Docket.Messaging;

public sealed class OutboxWorker<TContext, TMessage>(IServiceScopeFactory scopes, ILogger<OutboxWorker<TContext, TMessage>> logger, RabbitMqSettings settings)
    : BackgroundService where TContext : DbContext where TMessage : class, IOutboxMessage
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await DispatchAsync(stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogWarning("Outbox dispatch deferred ({ErrorType}).", ex.GetType().Name); }
            await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
        }
    }
    public async Task DispatchAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TContext>();
        var publisher = scope.ServiceProvider.GetRequiredService<IEventPublisher>();
        var now = DateTime.UtcNow;
        var supported = EventRoutes.All.Keys.ToArray();
        var messages = await db.Set<TMessage>().AsNoTracking().Where(m => m.ProcessedAt == null && m.FailedAt == null &&
            (m.LockedUntil == null || m.LockedUntil < now) && Enumerable.Contains(supported, m.EventType)).Take(50).ToListAsync(ct);
        foreach (var message in messages)
        {
            var owner = Guid.NewGuid().ToString();
            var claimed = await db.Set<TMessage>().Where(m => m.Id == message.Id && m.ProcessedAt == null &&
                (m.LockedUntil == null || m.LockedUntil < now)).ExecuteUpdateAsync(s => s
                    .SetProperty(m => m.LockedBy, owner).SetProperty(m => m.LockedUntil, DateTime.UtcNow.AddMinutes(2)), ct);
            if (claimed == 0) continue;
            try
            {
                await publisher.PublishAsync(message.EventType, message.Payload, ct);
                await db.Set<TMessage>().Where(m => m.Id == message.Id && m.LockedBy == owner).ExecuteUpdateAsync(s => s
                    .SetProperty(m => m.ProcessedAt, DateTime.UtcNow).SetProperty(m => m.LockedUntil, (DateTime?)null)
                    .SetProperty(m => m.LockedBy, (string?)null).SetProperty(m => m.LastError, (string?)null), ct);
                logger.LogInformation("Published outbox {OutboxId} {EventType}", message.Id, message.EventType);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                var attempts = message.RetryCount + 1;
                var permanent = ex is InvalidDataException or System.Text.Json.JsonException;
                await db.Set<TMessage>().Where(m => m.Id == message.Id && m.LockedBy == owner).ExecuteUpdateAsync(s => s
                    .SetProperty(m => m.RetryCount, attempts).SetProperty(m => m.LastError, ex.GetType().Name)
                    .SetProperty(m => m.FailedAt, permanent ? DateTime.UtcNow : (DateTime?)null)
                    .SetProperty(m => m.LockedUntil, DateTime.UtcNow.AddSeconds(Math.Min(settings.PublisherRetryMaxSeconds, settings.PublisherRetryBaseSeconds * Math.Pow(2, Math.Min(attempts, 16)))))
                    .SetProperty(m => m.LockedBy, (string?)null), ct);
                logger.LogWarning("Outbox {OutboxId} deferred, attempt {Attempt}, permanent {Permanent}", message.Id, attempts, permanent);
            }
        }
    }
}
