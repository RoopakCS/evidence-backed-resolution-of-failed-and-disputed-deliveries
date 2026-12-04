using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ShipmentManagementService.Data;

namespace ShipmentManagementService.Controllers;

[ApiController, Route("api/internal/notification-recipients"), Authorize(Roles = "NotificationService,TicketService")]
public class NotificationRecipientController(ShipmentDbContext db) : ControllerBase
{
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
    {
        if (User.FindFirst("sub")?.Value is not ("notification-service" or "ticket-management-service")) return Forbid();
        var shipment = await db.Shipments.AsNoTracking().Where(s => s.Id == id)
            .Select(s => new { s.CustomerId, s.TrackingNumber }).SingleOrDefaultAsync(ct);
        return shipment is null ? NotFound() : Ok(shipment);
    }
}
