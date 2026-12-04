using System.Text.Json;
using Contracts;
using Microsoft.EntityFrameworkCore;
using TicketManagementService.Clients.Interfaces;
using TicketManagementService.Data;
using TicketManagementService.Models;
using TicketManagementService.Services.Interfaces;

namespace TicketManagementService.Messaging;

public sealed class FailureTicketHandler(TicketDbContext db, IExceptionRuleEvaluator evaluator, IShipmentServiceClient shipments)
{
    public async Task HandleAsync(string type, byte[] body, string? messageId, CancellationToken ct)
    {
        if (type != nameof(DeliveryAttemptFailed)) throw new InvalidDataException("Unsupported ticket event.");
        var evt = JsonSerializer.Deserialize<DeliveryAttemptFailed>(body, new JsonSerializerOptions(JsonSerializerDefaults.Web))
            ?? throw new InvalidDataException("Missing failure event.");
        if (evt.EventId == Guid.Empty || messageId != evt.EventId.ToString() || evt.ShipmentId == Guid.Empty || evt.AttemptId == Guid.Empty)
            throw new InvalidDataException("Invalid failure event identity.");
        if (evt.Reason is not ("RecipientUnavailable" or "AddressIssue" or "AccessBlocked" or "RecipientRefused" or "Other"))
            throw new InvalidDataException("Unknown failure reason.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (await db.FailureEvaluationReceipts.AnyAsync(r => r.AttemptId == evt.AttemptId, ct)) return;
        if (evt.Reason != "RecipientUnavailable")
        {
            var customer = evt.CustomerId != Guid.Empty ? evt.CustomerId :
                await shipments.GetCustomerIdByShipmentAsync(evt.ShipmentId, ct) ?? throw new HttpRequestException("Shipment recipient unavailable.");
            await evaluator.EvaluateAndCreateTicketsAsync(evt, customer, evt.DriverId == Guid.Empty ? null : evt.DriverId,
                Math.Max(1, evt.FailedAttemptCount), evt.EvidenceIds, ct);
            if (!db.ChangeTracker.Entries<Ticket>().Any(e => e.State == EntityState.Added) &&
                !await db.Tickets.AnyAsync(t => t.DeliveryAttemptId == evt.AttemptId && t.BlocksDelivery, ct))
                throw new InvalidOperationException("No active blocking failure rule matched; delivery remains held.");
        }
        db.FailureEvaluationReceipts.Add(new() { AttemptId = evt.AttemptId, ShipmentId = evt.ShipmentId, EventId = evt.EventId });
        db.Set<ProcessedEvent>().Add(new() { Id = Guid.NewGuid(), EventId = evt.EventId, EventType = type, ProcessedAt = DateTime.UtcNow });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }
}
