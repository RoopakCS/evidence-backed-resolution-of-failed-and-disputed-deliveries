using NotificationService.Models.Enums;

namespace NotificationService.Models;

/// <summary>
/// Per-user channel preference. Controls which channels a user has enabled.
/// Add this model only when user preference management is required.
/// </summary>
public class NotificationPreference
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>
    /// User identifier (plain UUID reference to Identity Service).
    /// </summary>
    public Guid UserId { get; set; }

    public NotificationChannel Channel { get; set; }

    public bool Enabled { get; set; } = true;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
