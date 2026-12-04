namespace TicketManagementService.Models;

// Retains the existing inbox schema; notification consumption belongs to NotificationService.
public class ProcessedEvent
{
    public Guid Id { get; set; }
    public Guid EventId { get; set; }
    public string EventType { get; set; } = "";
    public DateTime ProcessedAt { get; set; }
}
