namespace TicketManagementService.Models;

/// <summary>
/// Stores references to evidence items (owned by DeliveryAttemptService) linked to a ticket.
/// Physical files and evidence metadata remain in DeliveryAttemptService / S3.
/// </summary>
public class TicketEvidenceReference
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>
    /// Local FK to the parent ticket.
    /// </summary>
    public Guid TicketId { get; set; }

    /// <summary>
    /// Plain UUID reference to an Evidence record in DeliveryAttemptService.
    /// </summary>
    public Guid EvidenceId { get; set; }

    /// <summary>
    /// Optional plain UUID reference to the associated DeliveryAttempt in DeliveryAttemptService.
    /// </summary>
    public Guid? DeliveryAttemptId { get; set; }

    /// <summary>
    /// Optional note explaining why this evidence is linked to the ticket.
    /// </summary>
    public string? Notes { get; set; }

    /// <summary>
    /// Identity ID of the user or system that linked this evidence.
    /// </summary>
    public Guid? LinkedByUserId { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // Navigation property
    public Ticket? Ticket { get; set; }
}
