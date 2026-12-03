namespace Contracts;

public sealed class DeliveryLifecycleChanged
{
    public Guid EventId { get; set; }
    public Guid ShipmentId { get; set; }
    public Guid AssignmentId { get; set; }
    public Guid? AttemptId { get; set; }
    public Guid? ActorUserId { get; set; }
    public long Revision { get; set; }
    public string Stage { get; set; } = string.Empty;
    public DateTime OccurredAt { get; set; }
}
