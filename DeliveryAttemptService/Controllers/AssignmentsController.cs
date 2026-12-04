using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.DTOs.Responses;
using DeliveryAttemptService.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.Services.Mapping;

namespace DeliveryAttemptService.Controllers;

[ApiController]
[Route("api/driver/assignments")]
[Authorize]
public class AssignmentsController : ControllerBase
{
    private readonly IAssignmentService _assignmentService;

    public AssignmentsController(IAssignmentService assignmentService)
    {
        _assignmentService = assignmentService;
    }

    [HttpGet]
    [Authorize(Roles = "Driver")]
    public async Task<ActionResult<List<DriverAssignmentResponse>>> GetMyAssignments(
        [FromQuery] DateTime? date,
        [FromQuery] bool includeAllDates = false,
        CancellationToken ct = default)
    {
        var driverId = User.GetRequiredUserId();
        var assignments = await _assignmentService.GetAssignmentsForDriverAsync(driverId, date, includeAllDates, ct);
        return Ok(assignments);
    }

    [HttpPost]
    [Authorize(Roles = "Administrator")]
    public async Task<ActionResult<DriverAssignmentResponse>> UpsertAssignment(
        [FromBody] CreateDriverAssignmentRequest request,
        CancellationToken ct)
    {
        var result = await _assignmentService.UpsertAssignmentAsync(request, User.GetRequiredUserId(), ct);
        return StatusCode(201, result);
    }

    [HttpGet("{shipmentId:guid}/instructions")]
    [Authorize(Roles = "Driver")]
    public async Task<IActionResult> GetInstructions(Guid shipmentId,
        [FromServices] DeliveryAttemptDbContext db,
        [FromServices] Services.Implementations.ShipmentAssignmentSource source, CancellationToken ct)
    {
        var driverId = User.GetRequiredUserId();
        if (!await db.DriverAssignments.AnyAsync(a => a.ShipmentId == shipmentId && a.DriverId == driverId
            && a.Status == Models.AssignmentStatus.Active, ct)) return Forbid();
        return Ok(await source.GetInstructionsAsync(shipmentId, ct));
    }

    [HttpGet("history")]
    [Authorize(Roles = "Driver")]
    public async Task<ActionResult<List<DriverAssignmentResponse>>> GetMyHistory([FromServices] DeliveryAttemptDbContext db, CancellationToken ct)
    {
        var driverId = User.GetRequiredUserId();
        var items = await db.DriverAssignments.AsNoTracking().Where(a => a.DriverId == driverId && a.Status == Models.AssignmentStatus.Closed)
            .OrderByDescending(a => a.ClosedAt).ToListAsync(ct);
        return Ok(items.Select(AttemptMapper.ToResponse).ToList());
    }
}
