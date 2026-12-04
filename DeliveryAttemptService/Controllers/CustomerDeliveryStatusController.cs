using Docket.Security.Claims;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Services.Implementations;
using DeliveryAttemptService.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DeliveryAttemptService.Controllers;

[ApiController, Route("api/attempts/shipment/{shipmentId:guid}/delivery-status"), Authorize(Roles = "Customer")]
public sealed class CustomerDeliveryStatusController(DeliveryAttemptDbContext db, IShipmentOwnershipVerifier ownership,
    TicketClearanceClient tickets) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(Guid shipmentId, CancellationToken ct)
    {
        await ownership.EnsureCustomerOwnsShipmentAsync(shipmentId, User.GetRequiredUserId(), ct);
        var dispatch = await db.ShipmentDispatches.AsNoTracking().SingleOrDefaultAsync(s => s.ShipmentId == shipmentId, ct);
        if (dispatch?.BlockingAttemptId is not Guid attemptId)
            return Ok(new { shipmentId, holdState = "no_recorded_hold", dispatchStage = dispatch?.Stage.ToString(), retrievedAt = DateTime.UtcNow });
        try
        {
            var clearance = await tickets.GetAsync(shipmentId, attemptId, ct);
            return Ok(new { shipmentId, holdState = clearance.State ?? "unavailable", dispatchStage = dispatch.Stage.ToString(),
                ticketReferences = clearance.Tickets, retrievedAt = DateTime.UtcNow });
        }
        catch (ServiceException ex) when (ex.StatusCode == 503)
        {
            return Ok(new { shipmentId, holdState = "unavailable", dispatchStage = dispatch.Stage.ToString(), retrievedAt = DateTime.UtcNow });
        }
    }
}
