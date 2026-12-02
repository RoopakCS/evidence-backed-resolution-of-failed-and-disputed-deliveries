namespace TicketManagementService.Clients.Interfaces;

public interface IShipmentServiceClient
{
    /// <summary>
    /// Fetches the CustomerId owning the given shipment from ShipmentManagementService.
    /// </summary>
    Task<Guid?> GetCustomerIdByShipmentAsync(Guid shipmentId, CancellationToken cancellationToken = default);
}
