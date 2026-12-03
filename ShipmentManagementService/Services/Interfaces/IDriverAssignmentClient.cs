namespace ShipmentManagementService.Services.Interfaces;

/// <summary>
/// Queries DeliveryAttemptService to scope driver read access to assigned shipments only.
/// </summary>
public interface IDriverAssignmentClient
{
    Task<IReadOnlySet<Guid>> GetAssignedShipmentIdsAsync(CancellationToken ct = default);

    Task<bool> IsAssignedToShipmentAsync(Guid shipmentId, CancellationToken ct = default);
}
