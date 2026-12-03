using System.ComponentModel.DataAnnotations;

namespace ShipmentManagementService.DTOs.Requests;

public class RecordAttemptOutcomeRequest
{
    [Required]
    public Guid AttemptId { get; set; }

    [Required]
    [StringLength(30)]
    public string Result { get; set; } = string.Empty;

    [StringLength(100)]
    public string? FailureReason { get; set; }

    public DateTime? OccurredAt { get; set; }
}
