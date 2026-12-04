using NotificationService.Models.Enums;

namespace NotificationService.Models;

/// <summary>
/// In-app notification record for inbox/read-unread history.
/// Add this model only when an in-app inbox feature is required.
/// </summary>
public class Notification
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>
    /// Recipient user identifier (plain UUID reference to Identity Service).
    /// </summary>
    public Guid UserId { get; set; }

    public string Title { get; set; } = string.Empty;

    public string Body { get; set; } = string.Empty;

    public NotificationType NotificationType { get; set; }

    /// <summary>
    /// ID of the related domain entity (e.g. ShipmentId, TicketId).
    /// </summary>
    public Guid? RelatedEntityId { get; set; }

    /// <summary>
    /// Type discriminator for the related entity (e.g. "Shipment", "Ticket").
    /// </summary>
    public string? RelatedEntityType { get; set; }

    public DateTime? ReadAt { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // Navigation collection
    public ICollection<NotificationDelivery> Deliveries { get; set; } = new List<NotificationDelivery>();
}
