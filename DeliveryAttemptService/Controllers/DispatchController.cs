using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Services.Implementations;
using DeliveryAttemptService.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DeliveryAttemptService.Controllers;

[ApiController, Route("api/dispatch"), Authorize(Roles = "Administrator")]
public class DispatchController(DeliveryAttemptDbContext db, IIdempotencyService idempotency, TicketClearanceClient clearance) : ControllerBase
{
    [HttpGet("shipments")]
    public async Task<IActionResult> List([FromQuery] DispatchStage stage = DispatchStage.AwaitingReturn, CancellationToken ct = default)
    {
        if (!Enum.IsDefined(stage)) throw new ServiceException(400, "Invalid dispatch stage.");
        var rows = await (from state in db.ShipmentDispatches.AsNoTracking()
                         join assignment in db.DriverAssignments.AsNoTracking() on state.LatestAssignmentId equals assignment.Id
                         where state.Stage == stage orderby state.UpdatedAt
                         select new { state.ShipmentId, state.LatestAssignmentId, state.Stage, state.Revision, state.UpdatedAt,
                             state.BlockingAttemptId, assignment.TrackingNumber, assignment.RecipientName, assignment.ClosedAt }).ToListAsync(ct);
        var result = new List<object>();
        foreach (var row in rows)
        {
            var held = row.BlockingAttemptId.HasValue;
            if (row.BlockingAttemptId is Guid attemptId)
            {
                try { await clearance.EnsureRetryAllowedAsync(row.ShipmentId, attemptId, ct); held = false; }
                catch (ServiceException) { }
                catch (HttpRequestException) { }
                catch (TaskCanceledException) when (!ct.IsCancellationRequested) { }
            }
            result.Add(new { row.ShipmentId, row.LatestAssignmentId, row.Stage, row.Revision, row.UpdatedAt,
                row.TrackingNumber, row.RecipientName, row.ClosedAt, deliveryHeld = held });
        }
        return Ok(result);
    }

    [HttpGet("shipments/{shipmentId:guid}/history")]
    public async Task<IActionResult> History(Guid shipmentId, CancellationToken ct) =>
        Ok(await db.DispatchTransitions.AsNoTracking().Where(t => t.ShipmentId == shipmentId).OrderBy(t => t.Revision).ToListAsync(ct));

    [HttpPost("shipments/{shipmentId:guid}/confirm-return")]
    public Task<IActionResult> ConfirmReturn(Guid shipmentId, HubActionRequest request, CancellationToken ct) =>
        Transition(shipmentId, request, DispatchStage.AwaitingReturn, DispatchStage.ReturnedToHub, ct);

    [HttpPost("shipments/{shipmentId:guid}/ready-for-reassignment")]
    public Task<IActionResult> Ready(Guid shipmentId, HubActionRequest request, CancellationToken ct) =>
        Transition(shipmentId, request, DispatchStage.ReturnedToHub, DispatchStage.AwaitingReassignment, ct);

    private async Task<IActionResult> Transition(Guid shipmentId, HubActionRequest request, DispatchStage expected, DispatchStage next, CancellationToken ct)
    {
        if (request.AssignmentId == Guid.Empty || string.IsNullOrWhiteSpace(request.IdempotencyKey))
            throw new ServiceException(400, "AssignmentId and IdempotencyKey are required.");
        var actorId = User.GetRequiredUserId();
        var action = $"Hub:{next}:{shipmentId:D}";
        var hash = idempotency.ComputeHash(request);
        var cached = await idempotency.GetAsync(request.IdempotencyKey.Trim(), actorId, action, ct);
        if (cached is not null)
        {
            if (cached.RequestHash != hash) throw new ServiceException(409, "Idempotency key payload mismatch.");
            return Content(cached.ResponseBody, "application/json");
        }
        var state = await db.ShipmentDispatches.FindAsync([shipmentId], ct) ?? throw new ServiceException(404, "Dispatch record not found.");
        var assignment = await db.DriverAssignments.FindAsync([request.AssignmentId], ct);
        if (state.Stage != expected || state.LatestAssignmentId != request.AssignmentId || assignment?.Status != AssignmentStatus.Closed || assignment.ClosureReason != AssignmentClosureReason.DeliveryFailed)
            throw new ServiceException(409, "Hub action does not match the current closed failed assignment and dispatch stage.");
        await DispatchLifecycle.StageAsync(db, assignment, next, actorId, ct: ct);
        var response = new { state.ShipmentId, state.LatestAssignmentId, state.Stage, state.Revision, state.UpdatedAt };
        idempotency.StageRecord(request.IdempotencyKey.Trim(), actorId, action, action, assignment.Id, 200, response, hash);
        await db.SaveChangesAsync(ct);
        return Ok(response);
    }
}

public class HubActionRequest
{
    public Guid AssignmentId { get; set; }
    [Required, StringLength(100)] public string IdempotencyKey { get; set; } = string.Empty;
}
