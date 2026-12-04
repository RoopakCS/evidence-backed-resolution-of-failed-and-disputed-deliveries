using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TicketManagementService.Data;
using TicketManagementService.Models.Enums;
namespace TicketManagementService.Controllers;
[ApiController, Route("api/internal/delivery-clearance"), Authorize(Roles = "DeliveryService")]
public sealed class DeliveryClearanceController(TicketDbContext db) : ControllerBase
{
    [HttpGet("{shipmentId:guid}/{attemptId:guid}")]
    public async Task<IActionResult> Get(Guid shipmentId, Guid attemptId, CancellationToken ct)
    {
        if (User.FindFirst("sub")?.Value != "delivery-attempt-service") return Forbid();
        var evaluated = await db.FailureEvaluationReceipts.AnyAsync(r => r.AttemptId == attemptId && r.ShipmentId == shipmentId, ct);
        var tickets = await db.Tickets.AsNoTracking().Where(t => t.ShipmentId == shipmentId && t.BlocksDelivery).ToListAsync(ct);
        var canRetry = evaluated && tickets.Any(t => t.DeliveryAttemptId == attemptId) && tickets.All(t =>
            t.Status is TicketStatus.Resolved or TicketStatus.Closed && t.NextAction == DeliveryResolutionAction.RetryDelivery);
        var state = !evaluated ? "ticket_pending" : tickets.Any(t => t.NextAction == DeliveryResolutionAction.ReturnParcel && t.Status is TicketStatus.Resolved or TicketStatus.Closed)
            ? "return_selected" : canRetry ? "retry_permitted" : "blocked_by_ticket";
        return Ok(new { canRetry, state, tickets = tickets.Select(t => new { ticketId = t.Id, t.TicketNumber }), reason = canRetry ? "All blocking tickets permit retry delivery." : "Delivery is held until all blocking tickets permit retry; return decisions prohibit reassignment." });
    }
}
