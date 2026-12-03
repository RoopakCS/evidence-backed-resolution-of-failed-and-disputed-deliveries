namespace DeliveryAttemptService.Models;

public enum AttemptSubmissionStatus { Submitted, Draft }
public enum RecipientHandover { NamedRecipient, AlternateRecipient, SafePlace }
public enum RecipientVerification { NotPerformed, Verified, Refused, NoAcceptableId, IdentityMismatch, CouldNotComplete }

public sealed record FailureOption(string Code, string Label);
public sealed record FailureGroup(string Code, string Label, FailureOption[] SubReasons);
