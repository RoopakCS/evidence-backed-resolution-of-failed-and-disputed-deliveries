using Docket.Messaging;
using NotificationService.Messaging.Serialization;
namespace NotificationService.Messaging.Consumers;
public sealed class NotificationEventConsumer(RabbitMqConnection connection, RabbitMqSettings settings,
    IServiceScopeFactory scopes, ILogger<NotificationEventConsumer> logger) : RabbitMqSubscriber(connection, settings, scopes, logger)
{
    protected override Task HandleEventAsync(IServiceProvider services, string type, byte[] body, string? messageId, CancellationToken ct) =>
        services.GetRequiredService<NotificationEventDispatcher>().DispatchAsync(type, body, messageId, ct);
}
