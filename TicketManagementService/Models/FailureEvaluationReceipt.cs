namespace TicketManagementService.Models;
public sealed class FailureEvaluationReceipt
{
    public Guid AttemptId { get; set; }
    public Guid ShipmentId { get; set; }
    public Guid EventId { get; set; }
    public DateTime ProcessedAt { get; set; } = DateTime.UtcNow;
}
