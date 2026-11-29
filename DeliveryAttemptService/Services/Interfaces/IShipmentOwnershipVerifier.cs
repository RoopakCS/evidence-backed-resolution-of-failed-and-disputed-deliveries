namespace DeliveryAttemptService.Services.Interfaces;

/// <summary>
/// Verifies customer ownership of shipments against the authoritative ShipmentManagementService.
/// </summary>
public interface IShipmentOwnershipVerifier
{
    Task EnsureCustomerOwnsShipmentAsync(
        Guid shipmentId,
        Guid customerId,
        CancellationToken ct = default);
}
