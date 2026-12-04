using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShipmentManagementService.Services.Interfaces;
using ShipmentManagementService.DTOs.Requests;
namespace ShipmentManagementService.Controllers;
[ApiController, Route("api/internal/ticket-returns"), Authorize(Roles = "TicketService")]
public sealed class TicketReturnsController(IReturnService returns) : ControllerBase
{
    [HttpPost("{shipmentId:guid}")]
    public async Task<IActionResult> Create(Guid shipmentId, TicketReturnRequest request, CancellationToken ct)
    {
        if (User.FindFirst("sub")?.Value != "ticket-management-service") return Forbid();
        if (request.TicketId == Guid.Empty || request.ActorId == Guid.Empty) return BadRequest();
        var result = await returns.InitiateAsync(shipmentId, new InitiateReturnRequest { ReturnReason = request.Explanation },
            request.ActorId, "Administrator", $"ticket-return-{request.TicketId}", ct);
        return Ok(result);
    }
    public sealed record TicketReturnRequest(Guid TicketId, Guid ActorId, [Required, StringLength(500)] string Explanation);
}
