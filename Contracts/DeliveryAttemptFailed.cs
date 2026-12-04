namespace Contracts
{
    public class DeliveryAttemptFailed
    {
        public required Guid EventId { get; init; }
        public required DateTime OccurredAt { get; init; }
        public required Guid AttemptId { get; init; }
        public required Guid ShipmentId { get; init; }
        public string? FailureSubReason { get; init; }
        public Guid CustomerId { get; init; }
        public Guid DriverId { get; init; }
        public int FailedAttemptCount { get; init; } = 1;
        public bool RequiresTicket { get; init; }
        public string? AttemptNote { get; init; }
        public Guid[] EvidenceIds { get; init; } = [];
        public required string Reason { get; init; }
    }
}