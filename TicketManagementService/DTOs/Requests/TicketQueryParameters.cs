using System.ComponentModel.DataAnnotations;
using TicketManagementService.Models.Enums;

namespace TicketManagementService.DTOs.Requests;

public class TicketQueryParameters
{
    public TicketStatus? Status { get; set; }

    public TicketSeverity? Severity { get; set; }

    public TicketType? TicketType { get; set; }

    public TicketSource? Source { get; set; }

    public Guid? ShipmentId { get; set; }

    public Guid? AssignedAgentId { get; set; }

    [StringLength(200, ErrorMessage = "Search query cannot exceed 200 characters.")]
    public string? Search { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "Page must be at least 1.")]
    public int Page { get; set; } = 1;

    [Range(1, 100, ErrorMessage = "PageSize must be between 1 and 100.")]
    public int PageSize { get; set; } = 20;
}
