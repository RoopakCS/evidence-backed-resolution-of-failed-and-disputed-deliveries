using System.ComponentModel.DataAnnotations;
using DeliveryAttemptService.Models.Enums;

namespace DeliveryAttemptService.DTOs.Requests;

public class InstructionDecisionRequest : IValidatableObject
{
    [Required(ErrorMessage = "InstructionId is required.")]
    public Guid InstructionId { get; set; }

    [Required(ErrorMessage = "ShipmentId is required.")]
    public Guid ShipmentId { get; set; }

    public Guid? DeliveryAttemptId { get; set; }

    [Required(ErrorMessage = "Decision is required.")]
    public DriverInstructionDecision Decision { get; set; }

    [StringLength(500, ErrorMessage = "Reason cannot exceed 500 characters.")]
    public string? Reason { get; set; }

    [Required(ErrorMessage = "DecidedAt is required.")]
    public DateTime DecidedAt { get; set; }

    [Required(ErrorMessage = "IdempotencyKey is required.")]
    [StringLength(100, ErrorMessage = "IdempotencyKey cannot exceed 100 characters.")]
    public string IdempotencyKey { get; set; } = string.Empty;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (InstructionId == Guid.Empty)
            yield return new ValidationResult("InstructionId must not be empty.", new[] { nameof(InstructionId) });
        if (ShipmentId == Guid.Empty)
            yield return new ValidationResult("ShipmentId must not be empty.", new[] { nameof(ShipmentId) });
        if (DeliveryAttemptId.HasValue && DeliveryAttemptId.Value == Guid.Empty)
            yield return new ValidationResult("DeliveryAttemptId must not be empty.", new[] { nameof(DeliveryAttemptId) });
        if (DecidedAt == default)
            yield return new ValidationResult("DecidedAt must be provided.", new[] { nameof(DecidedAt) });
        if (!Enum.IsDefined(Decision))
            yield return new ValidationResult("Decision is invalid.", new[] { nameof(Decision) });
    }
}
