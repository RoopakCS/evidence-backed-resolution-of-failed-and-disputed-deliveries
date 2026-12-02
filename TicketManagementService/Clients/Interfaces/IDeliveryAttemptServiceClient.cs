namespace TicketManagementService.Clients.Interfaces;

public sealed record AttemptContextDto(
    Guid? DriverId,
    int AttemptCountForShipment,
    IReadOnlyList<Guid> EvidenceIds);

public interface IDeliveryAttemptServiceClient
{
    /// <summary>
    /// Fetches driver ID, attempt count, and linked evidence IDs from DeliveryAttemptService.
    /// </summary>
    Task<AttemptContextDto?> GetAttemptContextAsync(
        Guid attemptId,
        Guid shipmentId,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Validates that an evidence item exists in DeliveryAttemptService and belongs
    /// to the specified shipment (and delivery attempt, if provided).
    /// </summary>
    Task<bool> ValidateEvidenceOwnershipAsync(
        Guid evidenceId,
        Guid shipmentId,
        Guid? deliveryAttemptId,
        CancellationToken cancellationToken = default);
}
