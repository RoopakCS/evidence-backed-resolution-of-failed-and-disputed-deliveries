using ShipmentManagementService.Models.Enums;

namespace ShipmentManagementService.DTOs.Responses;

/// <summary>
/// Publicly accessible shipment preview for a shareable invite link without customer PII.
/// </summary>
public class PublicSharePreviewResponse
{
    public string TrackingNumber { get; set; } = string.Empty;

    public ShipmentStatus Status { get; set; }

    public DateTime StatusUpdatedAt { get; set; }

    public TimeSpan StatusAge { get; set; }

    public DateTime ExpectedDeliveryDate { get; set; }

    public string City { get; set; } = string.Empty;

    public string State { get; set; } = string.Empty;

    public string Country { get; set; } = string.Empty;

    public bool IsClaimed { get; set; }

    public List<ShipmentStatusHistoryResponse> History { get; set; } = new();
}
