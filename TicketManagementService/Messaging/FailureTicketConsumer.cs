using Docket.Messaging;
using Contracts;
namespace TicketManagementService.Messaging;
public sealed class FailureTicketConsumer(RabbitMqConnection connection, IConfiguration config,
    IServiceScopeFactory scopes, ILogger<FailureTicketConsumer> logger)
    : RabbitMqSubscriber(connection, Subscription(config), scopes, logger)
{
    private static RabbitMqSettings Subscription(IConfiguration config)
    {
        var s = RabbitMqSettings.Load(config);
        return s.ForSubscriber(s.TicketQueue, nameof(DeliveryAttemptFailed));
    }
    protected override Task HandleEventAsync(IServiceProvider services, string type, byte[] body, string? messageId, CancellationToken ct) =>
        services.GetRequiredService<FailureTicketHandler>().HandleAsync(type, body, messageId, ct);
}
