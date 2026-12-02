namespace TicketManagementService.Configuration;

public sealed class ServiceUrlsSettings
{
    public const string SectionName = "ServiceUrls";

    public string ShipmentManagementService { get; set; } = string.Empty;

    public string DeliveryAttemptService { get; set; } = string.Empty;
}
