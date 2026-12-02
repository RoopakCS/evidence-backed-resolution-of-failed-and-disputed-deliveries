using System.ComponentModel.DataAnnotations;
using TicketManagementService.Models.Enums;

namespace TicketManagementService.DTOs.Requests;

public class CreateExceptionRuleRequest
{
    [Required(ErrorMessage = "Name is required.")]
    [StringLength(150, ErrorMessage = "Name cannot exceed 150 characters.")]
    public string Name { get; set; } = string.Empty;

    [Required(ErrorMessage = "Description is required.")]
    [StringLength(2000, ErrorMessage = "Description cannot exceed 2000 characters.")]
    public string Description { get; set; } = string.Empty;

    [Required(ErrorMessage = "RuleType is required.")]
    [StringLength(100, ErrorMessage = "RuleType cannot exceed 100 characters.")]
    public string RuleType { get; set; } = string.Empty;

    [Required(ErrorMessage = "Configuration JSON is required.")]
    public string Configuration { get; set; } = string.Empty;

    [Required(ErrorMessage = "Severity is required.")]
    public TicketSeverity Severity { get; set; }

    public bool Active { get; set; } = true;
}
