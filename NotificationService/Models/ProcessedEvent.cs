namespace NotificationService.Models;

/// <summary>
/// Tracks processed domain event IDs to prevent duplicate notification processing.
/// </summary>
public class ProcessedEvent
{
    public Guid EventId { get; set; }

    public string EventType { get; set; } = string.Empty;

    public DateTime ProcessedAt { get; set; } = DateTime.UtcNow;
}
