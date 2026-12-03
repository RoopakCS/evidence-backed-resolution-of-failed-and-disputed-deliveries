using System.Text.Json;
using Contracts;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.Models;

namespace DeliveryAttemptService.Services.Implementations;

public static class DispatchLifecycle
{
    public static async Task StageAsync(DeliveryAttemptDbContext db, DriverAssignment assignment, DispatchStage stage,
        Guid? actorId, Guid? attemptId = null, CancellationToken ct = default)
    {
        var dispatch = await db.ShipmentDispatches.FindAsync([assignment.ShipmentId], ct);
        if (dispatch is null)
        {
            dispatch = new ShipmentDispatch { ShipmentId = assignment.ShipmentId };
            db.ShipmentDispatches.Add(dispatch);
        }
        dispatch.LatestAssignmentId = assignment.Id;
        dispatch.Stage = stage;
        dispatch.Revision++;
        dispatch.UpdatedAt = DateTime.UtcNow;
        var transition = new DispatchTransition
        {
            ShipmentId = assignment.ShipmentId, AssignmentId = assignment.Id, Stage = stage,
            ActorUserId = actorId, AttemptId = attemptId, Revision = dispatch.Revision, OccurredAt = dispatch.UpdatedAt
        };
        db.DispatchTransitions.Add(transition);
        db.OutboxMessages.Add(new OutboxMessage
        {
            Id = transition.Id, EventType = nameof(DeliveryLifecycleChanged), OccurredAt = transition.OccurredAt,
            Payload = JsonSerializer.Serialize(new DeliveryLifecycleChanged
            {
                EventId = transition.Id, ShipmentId = transition.ShipmentId, AssignmentId = transition.AssignmentId,
                AttemptId = attemptId, ActorUserId = actorId, Stage = stage.ToString(),
                Revision = transition.Revision, OccurredAt = transition.OccurredAt
            }, new JsonSerializerOptions(JsonSerializerDefaults.Web))
        });
    }
}
