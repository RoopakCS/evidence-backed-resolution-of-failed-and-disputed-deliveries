namespace ShipmentManagementService.Models;

public class DeliveryLifecycleReceipt
{
    public Guid Id { get; set; }
    public Guid ShipmentId { get; set; }
    public long Revision { get; set; }
    public string PayloadHash { get; set; } = string.Empty;
    public DateTime ReceivedAt { get; set; }
}
