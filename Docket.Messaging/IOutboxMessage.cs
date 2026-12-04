namespace Docket.Messaging;

public interface IOutboxMessage
{
    Guid Id { get; set; }
    string EventType { get; set; }
    string Payload { get; set; }
    DateTime? ProcessedAt { get; set; }
    int RetryCount { get; set; }
    string? LastError { get; set; }
    DateTime? LockedUntil { get; set; }
    string? LockedBy { get; set; }
    DateTime? FailedAt { get; set; }
}
