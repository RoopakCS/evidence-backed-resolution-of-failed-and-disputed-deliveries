using Contracts;

namespace NotificationService.Services.Interfaces;

public interface INotificationEventHandler
{
    Task HandleShipmentOutForDeliveryAsync(ShipmentOutForDelivery evt, CancellationToken cancellationToken = default);
    Task HandleShipmentInstructionUpdatedAsync(
        ShipmentInstructionUpdated evt,
        CancellationToken cancellationToken = default);

    Task HandleDeliveryAttemptCompletedAsync(
        DeliveryAttemptCompleted evt,
        CancellationToken cancellationToken = default);

    Task HandleDeliveryAttemptFailedAsync(
        DeliveryAttemptFailed evt,
        CancellationToken cancellationToken = default);

    Task HandleTicketCreatedAsync(
        TicketCreated evt,
        CancellationToken cancellationToken = default);

    Task HandleTicketStatusUpdatedAsync(
        TicketStatusUpdated evt,
        CancellationToken cancellationToken = default);
}
