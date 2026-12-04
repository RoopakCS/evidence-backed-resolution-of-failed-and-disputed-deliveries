namespace ShipmentManagementService.DTOs.Responses;

public class ShareLinkResponse
{
    public Guid ShipmentId { get; set; }

    public string? ShareToken { get; set; }

    public DateTime? ShareTokenCreatedAt { get; set; }

    public bool IsReceiverClaimed { get; set; }
}
