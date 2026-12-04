namespace NotificationService.Models.Enums;

/// <summary>
/// Delivery status of a notification through a specific channel/provider.
/// </summary>
public enum DeliveryStatus
{
    Pending,
    Sent,
    Delivered,
    Failed,
    Bounced,
    DeadLettered
}
