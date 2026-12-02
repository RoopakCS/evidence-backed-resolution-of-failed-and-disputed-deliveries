using System.ComponentModel.DataAnnotations;

namespace TicketManagementService.DTOs.Requests;

public class LinkEvidenceRequest
{
    [Required(ErrorMessage = "EvidenceId is required.")]
    public Guid EvidenceId { get; set; }

    public Guid? DeliveryAttemptId { get; set; }

    [StringLength(1000, ErrorMessage = "Notes cannot exceed 1000 characters.")]
    public string? Notes { get; set; }
}
