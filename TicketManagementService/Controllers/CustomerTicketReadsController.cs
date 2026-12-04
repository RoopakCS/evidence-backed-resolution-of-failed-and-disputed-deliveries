using System.Text.Json;
using Docket.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TicketManagementService.Clients.Interfaces;
using TicketManagementService.Data;
using TicketManagementService.Models;
using TicketManagementService.Models.Enums;

namespace TicketManagementService.Controllers;

[ApiController, Route("api/v1/my-tickets"), Authorize(Roles = "Customer")]
public sealed class CustomerTicketReadsController(TicketDbContext db, IShipmentServiceClient shipmentClient) : ControllerBase
{
    private static readonly TicketEventType[] VisibleEvents = [TicketEventType.Created, TicketEventType.StatusChanged,
        TicketEventType.Escalated, TicketEventType.ResolutionRecorded, TicketEventType.Closed, TicketEventType.Reopened];

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] Guid? shipmentId, [FromQuery] string? ticketNumber,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        if (page is < 1 or > 10000 || pageSize is < 1 or > 50 || ticketNumber?.Length > 100) return BadRequest();
        if (!Guid.TryParse(User.GetUserId(), out var owner)) return Unauthorized();
        var accessibleShipmentIds = await shipmentClient.GetAccessibleShipmentIdsAsync(owner, ct);
        var query = db.Tickets.AsNoTracking().Include(t => t.Events.Where(e => e.EventType == TicketEventType.Created))
            .Where(t => t.CustomerId == owner || accessibleShipmentIds.Contains(t.ShipmentId));
        if (shipmentId.HasValue) query = query.Where(t => t.ShipmentId == shipmentId.Value);
        if (!string.IsNullOrWhiteSpace(ticketNumber)) query = query.Where(t => t.TicketNumber == ticketNumber.Trim());
        var totalCount = await query.CountAsync(ct);
        var tickets = await query.OrderByDescending(t => t.CreatedAt).ThenBy(t => t.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Ok(new { items = tickets.Select(Summary), page, pageSize, totalCount,
            hasMore = (long)page * pageSize < totalCount, retrievedAt = DateTime.UtcNow });
    }

    [HttpGet("{ticketNumber}")]
    public async Task<IActionResult> Detail(string ticketNumber, CancellationToken ct)
    {
        if (ticketNumber.Length > 100) return BadRequest();
        if (!Guid.TryParse(User.GetUserId(), out var owner)) return Unauthorized();
        var accessibleShipmentIds = await shipmentClient.GetAccessibleShipmentIdsAsync(owner, ct);
        var ticket = await db.Tickets.AsNoTracking().Include(t => t.Events.Where(e => e.EventType == TicketEventType.Created))
            .SingleOrDefaultAsync(t => (t.CustomerId == owner || accessibleShipmentIds.Contains(t.ShipmentId)) && t.TicketNumber == ticketNumber, ct);
        if (ticket is null) return NotFound();
        var query = db.TicketEvents.AsNoTracking().Where(e => e.TicketId == ticket.Id && Enumerable.Contains(VisibleEvents, e.EventType));
        var total = await query.CountAsync(ct);
        var events = await query.OrderByDescending(e => e.CreatedAt).ThenByDescending(e => e.Id).Take(100).ToListAsync(ct);
        events.Reverse();
        return Ok(new { ticket = Summary(ticket), resolution = ticket.Resolution,
            history = events.Select(e => new { eventType = e.EventType.ToString(), occurredAt = e.CreatedAt,
                previousStatus = Status(e.Metadata, "previousStatus"), newStatus = Status(e.Metadata, "newStatus") }),
            historyTruncated = total > 100, retrievedAt = DateTime.UtcNow });
    }

    // Do not forward descriptions, comments, staff/rule IDs or arbitrary audit metadata.
    private static object Summary(Ticket t) => new { ticketId = t.Id, t.TicketNumber, t.ShipmentId,
        title = t.Source == TicketSource.AutomaticRule ? "Delivery issue requires support review" : t.Title,
        failureReason = FailureReason(t), ticketType = t.TicketType.ToString(), source = t.Source.ToString(), status = t.Status.ToString(),
        t.BlocksDelivery, nextAction = t.NextAction?.ToString(), t.CreatedAt, t.UpdatedAt, t.ResolvedAt, t.ClosedAt };

    private static string? FailureReason(Ticket ticket)
    {
        var metadata = ticket.Events.FirstOrDefault(e => e.EventType == TicketEventType.Created)?.Metadata;
        if (metadata is null) return null;
        try
        {
            using var doc = JsonDocument.Parse(metadata);
            if (doc.RootElement.ValueKind != JsonValueKind.Object || !doc.RootElement.TryGetProperty("failureReason", out var value) || value.ValueKind != JsonValueKind.String) return null;
            return value.GetString() is "RecipientUnavailable" or "AddressIssue" or "AccessBlocked" or "RecipientRefused" or "Other" ? value.GetString() : null;
        }
        catch (JsonException) { return null; }
    }
    private static string? Status(string? metadata, string key)
    {
        if (metadata is null) return null;
        try
        {
            using var doc = JsonDocument.Parse(metadata);
            return doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty(key, out var value)
                && value.ValueKind == JsonValueKind.String && Enum.TryParse<TicketStatus>(value.GetString(), out var status)
                && Enum.IsDefined(status) ? status.ToString() : null;
        }
        catch (JsonException) { return null; }
    }
}
