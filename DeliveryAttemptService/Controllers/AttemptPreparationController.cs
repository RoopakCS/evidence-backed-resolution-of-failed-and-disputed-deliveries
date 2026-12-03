using DeliveryAttemptService.Data;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Models.Enums;
using DeliveryAttemptService.Services.Implementations;
using DeliveryAttemptService.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DeliveryAttemptService.Controllers;

[ApiController, Route("api/attempts"), Authorize(Roles = "Driver")]
public class AttemptPreparationController(AttemptPreparationService preparation, DeliveryAttemptDbContext db, IAttemptService attempts) : ControllerBase
{
    [HttpPost("evidence-policy")]
    public async Task<IActionResult> Policy(PolicySelection request, CancellationToken ct)
    {
        var assignment = await preparation.ActiveAssignment(User.GetRequiredUserId(), request.AssignmentId, ct);
        return Ok(DeliveryEvidencePolicy.Evaluate(assignment, new RecordAttemptRequest { Result = request.Result,
            FailureReason = request.FailureReason, FailureSubReason = request.FailureSubReason, Handover = request.Handover, CapturedAt = DateTime.UtcNow }));
    }
    [HttpPost("drafts")]
    public async Task<IActionResult> Prepare(RecordAttemptRequest request, CancellationToken ct) => Ok(await preparation.Prepare(User.GetRequiredUserId(), request, ct));
    [HttpPut("{attemptId:guid}/draft")]
    public async Task<IActionResult> Update(Guid attemptId, RecordAttemptRequest request, CancellationToken ct) => Ok(await preparation.Update(User.GetRequiredUserId(), attemptId, request, ct));
    [HttpGet("{attemptId:guid}/readiness")]
    public async Task<IActionResult> Readiness(Guid attemptId, CancellationToken ct) => Ok(await preparation.Readiness(User.GetRequiredUserId(), attemptId, ct));
    [HttpPost("{attemptId:guid}/submit")]
    public async Task<IActionResult> Submit(Guid attemptId, CancellationToken ct)
    {
        var driverId = User.GetRequiredUserId();
        var draft = await db.DeliveryAttempts.AsNoTracking().SingleOrDefaultAsync(a => a.Id == attemptId && a.DriverId == driverId, ct);
        if (draft is null) return NotFound();
        var request = AttemptPreparationService.ReadRequest(draft); request.PreparedAttemptId = attemptId; request.DraftVersion = null;
        var (response, _) = await attempts.RecordAttemptAsync(driverId, request, ct);
        return Ok(response);
    }
}
public class PolicySelection
{
    public Guid AssignmentId { get; set; }
    public AttemptResult Result { get; set; }
    public FailureReason? FailureReason { get; set; }
    public string? FailureSubReason { get; set; }
    public RecipientHandover Handover { get; set; }
}
