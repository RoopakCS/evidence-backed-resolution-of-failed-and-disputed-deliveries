using NotificationService.Models.Enums;

namespace NotificationService.DTOs.Responses;

/// <summary>
/// Provider delivery status exposed to callers.
/// Does not leak provider secrets or internal error details.
/// </summary>
public class DeliveryStatusResponse
{
    public Guid Id { get; set; }

    public Guid? NotificationId { get; set; }

    public NotificationChannel Channel { get; set; }

    public DeliveryStatus Status { get; set; }

    public int Attempts { get; set; }

    public DateTime? LastAttemptAt { get; set; }

    public DateTime? DeliveredAt { get; set; }
}
