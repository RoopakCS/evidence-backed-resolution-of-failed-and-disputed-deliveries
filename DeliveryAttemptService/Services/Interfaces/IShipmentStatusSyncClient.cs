using DeliveryAttemptService.Models.Enums;

namespace DeliveryAttemptService.Services.Interfaces;

/// <summary>
/// Best-effort notification to ShipmentManagementService when a delivery attempt is recorded.
/// </summary>
public interface IShipmentStatusSyncClient
{
    Task SyncAttemptOutcomeAsync(
        Guid shipmentId,
        Guid attemptId,
        AttemptResult result,
        FailureReason? failureReason,
        DateTime occurredAt,
        CancellationToken ct = default);
}
