using TicketManagementService.Models.Enums;

namespace TicketManagementService.DTOs.Responses;

public class ExceptionRuleResponse
{
    public Guid Id { get; set; }

    public string Name { get; set; } = string.Empty;

    public string Description { get; set; } = string.Empty;

    public string RuleType { get; set; } = string.Empty;

    public string Configuration { get; set; } = string.Empty;

    public TicketSeverity Severity { get; set; }

    public bool Active { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public Guid CreatedBy { get; set; }

    public Guid UpdatedBy { get; set; }
}
