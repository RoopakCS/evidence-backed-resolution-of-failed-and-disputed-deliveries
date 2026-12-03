using DeliveryAttemptService.Models.Enums;

namespace DeliveryAttemptService.DTOs.Responses;

public class AttemptResponse
{
    public string SubmissionStatus { get; set; } = string.Empty;
    public string? FailureSubReason { get; set; }
    public string VerificationResult { get; set; } = string.Empty;
    public string? DocumentCategory { get; set; }
    public DateTime? VerificationRecordedAt { get; set; }
    public string Handover { get; set; } = string.Empty;
    public string? AlternateRecipientName { get; set; }
    public string? AlternateRecipientRelationship { get; set; }
    public string? ContactAttemptMethod { get; set; }
    public string? ContactAttemptOutcome { get; set; }
    public Guid? AssignmentId { get; set; }
    public Guid AttemptId { get; set; }

    public Guid ShipmentId { get; set; }

    public Guid DriverId { get; set; }

    public AttemptResult Result { get; set; }

    public FailureReason? FailureReason { get; set; }

    public string? AttemptNote { get; set; }

    public double? Latitude { get; set; }

    public double? Longitude { get; set; }

    public DateTime CapturedAt { get; set; }

    public DateTime ReceivedAt { get; set; }

    public DateTime CreatedAt { get; set; }

    public List<EvidenceResponse> Evidence { get; set; } = new();
}
