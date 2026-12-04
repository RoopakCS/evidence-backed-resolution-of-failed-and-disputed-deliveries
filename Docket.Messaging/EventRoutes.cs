using Contracts;

namespace Docket.Messaging;

public static class EventRoutes
{
    public static readonly IReadOnlyDictionary<string, string> All = new Dictionary<string, string>
    {
        [nameof(ShipmentInstructionUpdated)] = "shipment.instruction.updated",
        [nameof(DeliveryAttemptCompleted)] = "delivery.attempt.completed",
        [nameof(DeliveryAttemptFailed)] = "delivery.attempt.failed",
        [nameof(ShipmentOutForDelivery)] = "shipment.out.for.delivery",
        [nameof(TicketCreated)] = "ticket.created",
        [nameof(TicketStatusUpdated)] = "ticket.status.updated",
        [nameof(DriverCreated)] = "driver.created",
        [nameof(DriverActivated)] = "driver.activated",
        [nameof(DriverPasswordReset)] = "driver.password.reset"
    };
}
