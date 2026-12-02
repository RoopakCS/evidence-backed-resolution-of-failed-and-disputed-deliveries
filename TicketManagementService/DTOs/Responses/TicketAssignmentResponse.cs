namespace TicketManagementService.DTOs.Responses;

public class TicketAssignmentResponse
{
    public Guid Id { get; set; }

    public Guid TicketId { get; set; }

    public Guid AssignedToAgentId { get; set; }

    public Guid AssignedByUserId { get; set; }

    public DateTime AssignedAt { get; set; }

    public DateTime? UnassignedAt { get; set; }

    public string? Reason { get; set; }
}
