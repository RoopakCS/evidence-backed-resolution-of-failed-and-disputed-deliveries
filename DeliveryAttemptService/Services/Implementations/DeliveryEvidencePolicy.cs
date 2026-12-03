using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Models.Enums;

namespace DeliveryAttemptService.Services.Implementations;

public sealed record EvidencePolicyResult(bool RequirePhoto, bool RecommendPhoto, bool RequireGps,
    bool RequireSignature, bool RequireIdentityVerification, bool RequireContactAttempt, bool AllowAlternateRecipient,
    FailureGroup[] FailureReasons, string[] DocumentCategories, string[] ContactMethods, string[] ContactOutcomes,
    string[] Errors)
{
    public object SignatureRefusal => new { failureReason = "RecipientRefused", failureSubReason = "SignatureRefused" };
    public object[] VerificationFailures =>
    [
        new { result = "Refused", label = "Recipient refused ID", failureReason = "RecipientRefused", failureSubReason = "IdVerificationRefused" },
        new { result = "NoAcceptableId", label = "No acceptable ID", failureReason = "RecipientRefused", failureSubReason = "NoAcceptableId" },
        new { result = "IdentityMismatch", label = "Identity mismatch", failureReason = "RecipientRefused", failureSubReason = "IdentityMismatch" },
        new { result = "CouldNotComplete", label = "Verification could not be completed", failureReason = "Other", failureSubReason = "VerificationCouldNotComplete" }
    ];
}

/// <summary>The single authority for conditional evidence rules. Clients consume this policy, not copies of its tables.</summary>
public static class DeliveryEvidencePolicy
{
    public static readonly FailureGroup[] Catalog =
    [
        new("RecipientUnavailable", "Recipient unavailable", [new("PremisesLocked", "Premises locked"), new("NamedRecipientUnavailable", "Named recipient unavailable"), new("UnauthorizedAlternateRecipient", "Someone else was present but unauthorized"), new("RecipientNotContactable", "Recipient could not be contacted")]),
        new("AddressIssue", "Address issue", [new("IncorrectAddress", "Incorrect address"), new("IncompleteAddress", "Incomplete address"), new("AddressNotFound", "Address not found"), new("LocationMismatch", "Location mismatch")]),
        new("AccessBlocked", "Access blocked", [new("SecurityRefusedAccess", "Security refused access"), new("PremisesInaccessible", "Premises inaccessible"), new("RestrictedArea", "Restricted area"), new("UnsafeConditions", "Unsafe conditions")]),
        new("RecipientRefused", "Recipient refused", [new("PackageRefused", "Refused package"), new("SignatureRefused", "Refused signature"), new("IdVerificationRefused", "Refused ID verification"), new("NoAcceptableId", "No acceptable ID"), new("IdentityMismatch", "Identity mismatch")]),
        new("Other", "Other", [new("Other", "Other — explanation required"), new("VerificationCouldNotComplete", "ID verification could not be completed")])
    ];
    private static readonly string[] Categories = ["GovernmentPhotoId", "Passport", "DrivingLicence"];
    private static readonly string[] Methods = ["Call", "Message", "Doorbell", "NoContactMethodAvailable"];
    private static readonly string[] Outcomes = ["NoAnswer", "Unreachable", "SpokeToRecipient", "NoContactMethodAvailable"];

    public static EvidencePolicyResult Evaluate(DriverAssignment assignment, RecordAttemptRequest request,
        IEnumerable<Evidence>? evidence = null, bool requireArtifacts = true)
    {
        var errors = new List<string>();
        var catalog = Catalog.Select(group => group with { SubReasons = group.SubReasons.Where(option =>
            (option.Code != "SignatureRefused" || assignment.RequireRecipientSignature) &&
            (option.Code is not ("IdVerificationRefused" or "NoAcceptableId" or "IdentityMismatch" or "VerificationCouldNotComplete") || assignment.RequireRecipientIdVerification)).ToArray() }).ToArray();
        var failed = request.Result == AttemptResult.Failed;
        var sub = request.FailureSubReason;
        if (!Enum.IsDefined(request.Result) || !Enum.IsDefined(request.Handover) || !Enum.IsDefined(request.VerificationResult)) errors.Add("Invalid outcome, handover or verification result.");
        if (failed && (!request.FailureReason.HasValue || !catalog.Any(group => group.Code == request.FailureReason.Value.ToString() && group.SubReasons.Any(option => option.Code == sub))))
            errors.Add("Select a valid failure reason and sub-reason.");
        if (failed && string.IsNullOrWhiteSpace(request.AttemptNote)) errors.Add("A failed-attempt explanation is required.");
        var photo = !failed && request.Handover == RecipientHandover.SafePlace;
        var gps = failed || photo;
        var signature = !failed && assignment.RequireRecipientSignature;
        var identity = !failed && assignment.RequireRecipientIdVerification;
        var contact = failed && sub is "NamedRecipientUnavailable" or "RecipientNotContactable";
        var alternate = assignment.AllowAlternateRecipient && !assignment.RequireRecipientIdVerification;
        if (gps && (!request.Latitude.HasValue || !request.Longitude.HasValue)) errors.Add("Device GPS coordinates are required for this situation.");
        if (request.Latitude.HasValue != request.Longitude.HasValue || request.Latitude is < -90 or > 90 || request.Longitude is < -180 or > 180) errors.Add("Invalid location coordinates.");
        if (request.CapturedAt == default) errors.Add("A device capture timestamp is required.");
        if (contact && (!Methods.Contains(request.ContactAttemptMethod) || !Outcomes.Contains(request.ContactAttemptOutcome))) errors.Add("Record how contact was attempted and its outcome.");
        if (!failed && request.Handover == RecipientHandover.SafePlace && (assignment.RequireRecipientSignature || assignment.RequireRecipientIdVerification))
            errors.Add("This shipment requires an authorized recipient in person; safe-place delivery is not allowed.");
        if (!failed && request.Handover == RecipientHandover.AlternateRecipient && (!alternate || string.IsNullOrWhiteSpace(request.AlternateRecipientName) || string.IsNullOrWhiteSpace(request.AlternateRecipientRelationship)))
            errors.Add("Alternate handover requires customer permission, the recipient's name and their relationship. ID-restricted shipments require the named recipient.");
        if (identity && (request.VerificationResult != RecipientVerification.Verified || !Categories.Contains(request.DocumentCategory)))
            errors.Add("Verify the named recipient using an acceptable document category before successful delivery.");
        if (request.VerificationResult == RecipientVerification.Verified && !Categories.Contains(request.DocumentCategory)) errors.Add("Select a supported document category; do not enter ID numbers.");
        if (!failed && request.VerificationResult is RecipientVerification.Refused or RecipientVerification.NoAcceptableId or RecipientVerification.IdentityMismatch or RecipientVerification.CouldNotComplete)
            errors.Add("Unsuccessful identity verification requires a failed delivery attempt.");
        var expected = sub switch { "IdVerificationRefused" => RecipientVerification.Refused, "NoAcceptableId" => RecipientVerification.NoAcceptableId, "IdentityMismatch" => RecipientVerification.IdentityMismatch, "VerificationCouldNotComplete" => RecipientVerification.CouldNotComplete, _ => (RecipientVerification?)null };
        if (failed && expected.HasValue && request.VerificationResult != expected) errors.Add("Record the identity verification result matching the failure sub-reason.");
        var items = (evidence ?? []).ToList();
        if (requireArtifacts && items.Any(item => item.DeletionRequested || !item.IsConfirmed)) errors.Add("Finish verifying or removing every temporary evidence item before submitting.");
        var confirmed = items.Where(item => item.IsConfirmed && !item.DeletionRequested).ToList();
        if (requireArtifacts && photo && !confirmed.Any(item => item.EvidenceType == EvidenceType.DeliveryPhoto && item.MediaType.StartsWith("image/", StringComparison.Ordinal))) errors.Add("A verified safe-place delivery photo is required.");
        if (signature && (request.SignatureStrokeCount < 1 || requireArtifacts && !confirmed.Any(item => item.EvidenceType == EvidenceType.Signature && item.MediaType == "image/png" && item.FileSize >= 200)))
            errors.Add("A non-empty, verified electronic signature is required.");
        return new(photo, failed && (sub == "PremisesLocked" || request.FailureReason is FailureReason.AddressIssue or FailureReason.AccessBlocked), gps,
            signature, identity, contact, alternate, catalog, Categories, Methods, Outcomes, errors.Distinct().ToArray());
    }

    public static void ApplyMetadata(DeliveryAttempt attempt, RecordAttemptRequest request)
    {
        attempt.FailureSubReason = request.Result == AttemptResult.Failed ? request.FailureSubReason : null;
        attempt.Handover = request.Handover;
        attempt.AlternateRecipientName = request.Handover == RecipientHandover.AlternateRecipient ? request.AlternateRecipientName?.Trim() : null;
        attempt.AlternateRecipientRelationship = request.Handover == RecipientHandover.AlternateRecipient ? request.AlternateRecipientRelationship?.Trim() : null;
        attempt.VerificationResult = request.VerificationResult;
        attempt.DocumentCategory = request.VerificationResult == RecipientVerification.Verified ? request.DocumentCategory : null;
        attempt.VerificationRecordedAt = request.VerificationResult == RecipientVerification.NotPerformed ? null : DateTime.UtcNow;
        var needsContact = request.Result == AttemptResult.Failed && request.FailureSubReason is "NamedRecipientUnavailable" or "RecipientNotContactable";
        attempt.ContactAttemptMethod = needsContact ? request.ContactAttemptMethod : null;
        attempt.ContactAttemptOutcome = needsContact ? request.ContactAttemptOutcome : null;
        attempt.SignatureStrokeCount = request.SignatureStrokeCount;
    }
}
