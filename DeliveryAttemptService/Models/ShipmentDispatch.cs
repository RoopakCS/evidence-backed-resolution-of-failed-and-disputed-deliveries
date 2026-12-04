namespace DeliveryAttemptService.Models;

public enum DispatchStage { Assigned, AwaitingReturn, ReturnedToHub, AwaitingReassignment, Reassigned, Delivered }
public enum AssignmentStatus { Active, Closed }
public enum AssignmentClosureReason { Delivered, DeliveryFailed, Cancelled, Reassigned }

/// <summary>DeliveryAttemptService's per-shipment dispatch aggregate, not a shared shipment table.</summary>
public class ShipmentDispatch
{
    public Guid ShipmentId { get; set; }
    public Guid? BlockingAttemptId { get; set; }
    public Guid LatestAssignmentId { get; set; }
    public DispatchStage Stage { get; set; }
    public long Revision { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public class DispatchTransition
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ShipmentId { get; set; }
    public Guid AssignmentId { get; set; }
    public Guid? AttemptId { get; set; }
    public Guid? ActorUserId { get; set; }
    public DispatchStage Stage { get; set; }
    public long Revision { get; set; }
    public DateTime OccurredAt { get; set; }
}
