namespace NotificationService.Clients.Interfaces;

public interface IShipmentServiceClient
{
    Task<Guid?> GetCustomerIdByShipmentAsync(
        Guid shipmentId,
        CancellationToken cancellationToken = default);
}
