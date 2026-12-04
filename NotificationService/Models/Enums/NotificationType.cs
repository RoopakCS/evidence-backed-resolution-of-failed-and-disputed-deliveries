namespace NotificationService.Models.Enums;

/// <summary>
/// Classification of the notification content.
/// </summary>
public enum NotificationType
{
    ShipmentUpdate,
    DeliveryCompleted,
    DeliveryFailed,
    TicketCreated,
    TicketStatusUpdated,
    EscalationAlert,
    General
}
