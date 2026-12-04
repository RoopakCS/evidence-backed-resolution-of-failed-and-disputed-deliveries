namespace TicketManagementService.Clients.Interfaces;

public sealed record ShipmentParticipants(Guid CustomerId, Guid? ReceiverId);

public interface IShipmentServiceClient
{
    /// <summary>
    /// Fetches the CustomerId owning the given shipment from ShipmentManagementService.
    /// </summary>
    Task<Guid?> GetCustomerIdByShipmentAsync(Guid shipmentId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Fetches both sender CustomerId and optional ReceiverId for the given shipment.
    /// </summary>
    Task<ShipmentParticipants?> GetShipmentParticipantsAsync(Guid shipmentId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Fetches all shipment IDs where the user is either the sender or confirmed receiver.
    /// </summary>
    Task<IReadOnlyList<Guid>> GetAccessibleShipmentIdsAsync(Guid customerId, CancellationToken cancellationToken = default);
}
