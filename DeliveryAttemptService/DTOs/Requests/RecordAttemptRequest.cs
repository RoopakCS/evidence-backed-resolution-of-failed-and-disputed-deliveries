using System.ComponentModel.DataAnnotations;
using DeliveryAttemptService.Models.Enums;
using DeliveryAttemptService.Models;

namespace DeliveryAttemptService.DTOs.Requests;

public class RecordAttemptRequest : IValidatableObject
{
    public Guid AssignmentId { get; set; }
    public Guid? PreparedAttemptId { get; set; }
    public int? DraftVersion { get; set; }
    [StringLength(60)] public string? FailureSubReason { get; set; }
    public RecipientHandover Handover { get; set; }
    [StringLength(150)] public string? AlternateRecipientName { get; set; }
    [StringLength(100)] public string? AlternateRecipientRelationship { get; set; }
    public RecipientVerification VerificationResult { get; set; }
    [StringLength(40)] public string? DocumentCategory { get; set; }
    [StringLength(40)] public string? ContactAttemptMethod { get; set; }
    [StringLength(40)] public string? ContactAttemptOutcome { get; set; }
    [Range(0, 1000)] public int SignatureStrokeCount { get; set; }
    [Required(ErrorMessage = "ShipmentId is required.")]
    public Guid ShipmentId { get; set; }

    [Required(ErrorMessage = "Result is required.")]
    public AttemptResult Result { get; set; }

    public FailureReason? FailureReason { get; set; }

    [StringLength(1000, ErrorMessage = "Attempt note cannot exceed 1000 characters.")]
    public string? AttemptNote { get; set; }

    [Range(-90.0, 90.0, ErrorMessage = "Latitude must be between -90 and 90 degrees.")]
    public double? Latitude { get; set; }

    [Range(-180.0, 180.0, ErrorMessage = "Longitude must be between -180 and 180 degrees.")]
    public double? Longitude { get; set; }

    [Required(ErrorMessage = "CapturedAt is required.")]
    public DateTime CapturedAt { get; set; }

    [Required(ErrorMessage = "IdempotencyKey is required.")]
    [StringLength(100, ErrorMessage = "IdempotencyKey cannot exceed 100 characters.")]
    public string IdempotencyKey { get; set; } = string.Empty;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (AssignmentId == Guid.Empty)
            yield return new ValidationResult("AssignmentId must be provided.", new[] { nameof(AssignmentId) });
        if (ShipmentId == Guid.Empty)
            yield return new ValidationResult("ShipmentId must not be empty.", new[] { nameof(ShipmentId) });
        if (CapturedAt == default)
            yield return new ValidationResult("CapturedAt must be provided.", new[] { nameof(CapturedAt) });
        if (!Enum.IsDefined(Result))
            yield return new ValidationResult("Result is invalid.", new[] { nameof(Result) });
        if (Result == AttemptResult.Failed && !FailureReason.HasValue)
        {
            yield return new ValidationResult(
                "FailureReason is required when AttemptResult is Failed.",
                new[] { nameof(FailureReason) });
        }
        if (Result == AttemptResult.Failed && string.IsNullOrWhiteSpace(AttemptNote))
        {
            yield return new ValidationResult(
                "AttemptNote is required when AttemptResult is Failed.",
                new[] { nameof(AttemptNote) });
        }
        if (FailureReason.HasValue && !Enum.IsDefined(FailureReason.Value))
            yield return new ValidationResult("FailureReason is invalid.", new[] { nameof(FailureReason) });
        if (Latitude.HasValue != Longitude.HasValue)
        {
            yield return new ValidationResult(
                "Latitude and Longitude must both be provided together.",
                new[] { nameof(Latitude), nameof(Longitude) });
        }
    }
}
