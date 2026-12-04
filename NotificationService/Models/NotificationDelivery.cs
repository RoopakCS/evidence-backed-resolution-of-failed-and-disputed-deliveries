using NotificationService.Models.Enums;

namespace NotificationService.Models;

/// <summary>
/// Delivery audit record tracking provider-level status per channel.
/// Add this model only when delivery audit/provider status tracking is required.
/// </summary>
public class NotificationDelivery
{
    public string Subject { get; set; } = "";
    public string HtmlBody { get; set; } = "";
    public string PlainTextBody { get; set; } = "";
    public string? ToEmail { get; set; }
    public DateTime? NextAttemptAt { get; set; }
    public DateTime? LockedUntil { get; set; }
    public string? LockedBy { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public bool Essential { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>
    /// Local FK to the parent notification (nullable if tracking standalone message deliveries).
    /// </summary>
    public Guid? NotificationId { get; set; }

    public NotificationChannel Channel { get; set; }

    public DeliveryStatus Status { get; set; } = DeliveryStatus.Pending;

    /// <summary>
    /// Number of delivery attempts made through the provider.
    /// </summary>
    public int Attempts { get; set; }

    /// <summary>
    /// Provider-assigned message identifier (e.g. SES MessageId, Twilio SID).
    /// </summary>
    public string? ProviderMessageId { get; set; }

    /// <summary>
    /// Last error message from the provider (do not expose to end users).
    /// </summary>
    public string? LastError { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime? LastAttemptAt { get; set; }

    public DateTime? DeliveredAt { get; set; }

    // Navigation property
    public Notification? Notification { get; set; }
}
