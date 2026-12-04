using System.Security.Cryptography;
using System.Text.Json;
using Contracts;
using Docket.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ShipmentManagementService.Data;
using ShipmentManagementService.Exceptions;
using ShipmentManagementService.Models;
using ShipmentManagementService.Models.Enums;

namespace ShipmentManagementService.Controllers;

[ApiController, Route("api/internal/delivery-lifecycle"), Authorize(Roles = "DeliveryService")]
public class DeliveryLifecycleController(ShipmentDbContext db) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Apply(DeliveryLifecycleChanged message, CancellationToken ct)
    {
        if (User.GetUserId() != "delivery-attempt-service") return Forbid();
        if (message.EventId == Guid.Empty || message.ShipmentId == Guid.Empty || message.AssignmentId == Guid.Empty || message.Revision < 1 || message.OccurredAt == default)
            throw new ServiceException(400, "Invalid delivery lifecycle event.");
        var status = message.Stage switch
        {
            "Assigned" or "Reassigned" => ShipmentStatus.OutForDelivery,
            "AwaitingReturn" => ShipmentStatus.AwaitingHubReturn,
            "ReturnedToHub" => ShipmentStatus.ReturnedToHub,
            "AwaitingReassignment" => ShipmentStatus.AwaitingReassignment,
            "Delivered" => ShipmentStatus.Delivered,
            _ => throw new ServiceException(400, "Unknown delivery lifecycle stage.")
        };
        var hash = Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(message)));
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // Serializes receivers for the same shipment, including concurrent duplicate delivery.
        var locked = await db.Shipments.FromSqlInterpolated($"SELECT * FROM Shipments WHERE Id = {message.ShipmentId} FOR UPDATE").ToListAsync(ct);
        var shipment = locked.SingleOrDefault() ?? throw new ServiceException(404, "Shipment not found.");
        var duplicate = await db.DeliveryLifecycleReceipts.FindAsync([message.EventId], ct);
        if (duplicate is not null)
        {
            if (duplicate.PayloadHash != hash) throw new ServiceException(409, "Event ID payload mismatch.");
            await transaction.CommitAsync(ct);
            return Ok();
        }
        if (await db.DeliveryLifecycleReceipts.AnyAsync(r => r.ShipmentId == message.ShipmentId && r.Revision == message.Revision, ct))
            throw new ServiceException(409, "A different event already owns this lifecycle revision.");
        db.DeliveryLifecycleReceipts.Add(new DeliveryLifecycleReceipt
        { Id = message.EventId, ShipmentId = message.ShipmentId, Revision = message.Revision, PayloadHash = hash, ReceivedAt = DateTime.UtcNow });
        // A delayed assignment/failure event must not roll back a later physical hub confirmation or reassignment.
        if (message.Revision > shipment.DeliveryLifecycleRevision)
        {
            shipment.DeliveryLifecycleRevision = message.Revision;
            shipment.DispatchStage = message.Stage;
            if (shipment.Status is not (ShipmentStatus.Cancelled or ShipmentStatus.ReturnInitiated or ShipmentStatus.Returned))
            {
                if (status == ShipmentStatus.OutForDelivery)
                {
                    var evt = new ShipmentOutForDelivery { EventId = Guid.NewGuid(), OccurredAt = message.OccurredAt,
                        ShipmentId = shipment.Id, CustomerId = shipment.CustomerId, TrackingNumber = shipment.TrackingNumber };
                    db.OutboxMessages.Add(new OutboxMessage { EventType = nameof(ShipmentOutForDelivery),
                        Payload = JsonSerializer.Serialize(evt), OccurredAt = evt.OccurredAt });
                }
                shipment.Status = status;
                shipment.UpdatedAt = DateTime.UtcNow;
            }
        }
        // Preserve every real transition, even if received out of order; projection uses highest revision only.
        db.ShipmentStatusHistories.Add(new ShipmentStatusHistory
        {
            ShipmentId = shipment.Id, Status = status, RecordedByUserId = message.ActorUserId,
            OccurredAt = message.OccurredAt, Note = $"Delivery dispatch: {message.Stage} (revision {message.Revision})."
        });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Ok();
    }
}
