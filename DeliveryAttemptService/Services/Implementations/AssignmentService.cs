using System.Text.Json;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.DTOs.Responses;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Repositories.Interfaces;
using DeliveryAttemptService.Services.Interfaces;
using DeliveryAttemptService.Services.Mapping;
using Microsoft.EntityFrameworkCore;

namespace DeliveryAttemptService.Services.Implementations;

public class AssignmentService(IAssignmentRepository assignments, IDriverVerificationClient verification,
    DeliveryAttemptDbContext db, IIdempotencyService idempotency, ShipmentAssignmentSource source, TicketClearanceClient clearance) : IAssignmentService
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    public async Task<List<DriverAssignmentResponse>> GetAssignmentsForDriverAsync(Guid driverId, DateTime? dateUtc,
        bool includeAllDates = false, CancellationToken ct = default)
    {
        var items = includeAllDates ? await assignments.GetByDriverAsync(driverId, ct)
            : await assignments.GetByDriverAndDateAsync(driverId, (dateUtc ?? DateTime.UtcNow).ToUniversalTime().Date, ct);
        return items.Select(AttemptMapper.ToResponse).ToList();
    }

    // Kept at the existing POST endpoint for compatibility; a different key always creates a NEW record.
    public async Task<DriverAssignmentResponse> UpsertAssignmentAsync(CreateDriverAssignmentRequest request, Guid actorId,
        CancellationToken ct = default)
    {
        const string action = "CreateAssignment";
        if (string.IsNullOrWhiteSpace(request.IdempotencyKey)) throw new ServiceException(400, "IdempotencyKey is required.");
        var hash = idempotency.ComputeHash(request);
        var cached = await idempotency.GetAsync(request.IdempotencyKey.Trim(), actorId, action, ct);
        if (cached is not null)
        {
            if (cached.RequestHash != hash) throw new ServiceException(409, "Idempotency key was used for a different assignment request.");
            return JsonSerializer.Deserialize<DriverAssignmentResponse>(cached.ResponseBody, JsonOptions)!;
        }
        if (await assignments.GetByShipmentAsync(request.ShipmentId, ct) is not null)
            throw new ServiceException(409, "Shipment already has an active assignment.");
        var dispatch = await db.ShipmentDispatches.FindAsync([request.ShipmentId], ct);
        if (dispatch is not null && dispatch.Stage != DispatchStage.AwaitingReassignment)
            throw new ServiceException(409, "Shipment must be physically returned and released for reassignment first.");
        if (dispatch is not null)
        {
            var previous = await db.DriverAssignments.FindAsync([dispatch.LatestAssignmentId], ct);
            if (previous?.Status != AssignmentStatus.Closed)
                throw new ServiceException(409, "The previous assignment has not closed.");
        }
        if (dispatch?.BlockingAttemptId is Guid blockingAttempt)
            await clearance.EnsureRetryAllowedAsync(request.ShipmentId, blockingAttempt, ct);
        await verification.EnsureDriverVerifiedAndActiveAsync(request.DriverId, ct);
        var snapshot = await source.GetAsync(request, ct, dispatch is not null);
        var now = DateTime.UtcNow;
        var assignment = new DriverAssignment
        {
            ShipmentId = request.ShipmentId, DriverId = request.DriverId, CustomerId = snapshot.CustomerId,
            RequireRecipientSignature = snapshot.RequireRecipientSignature,
            RequireRecipientIdVerification = snapshot.RequireRecipientIdVerification,
            AllowAlternateRecipient = snapshot.AllowAlternateRecipient,
            TrackingNumber = snapshot.TrackingNumber, RecipientName = snapshot.RecipientName, RecipientPhone = snapshot.RecipientPhone,
            AddressLine1 = snapshot.AddressLine1, AddressLine2 = snapshot.AddressLine2, City = snapshot.City,
            State = snapshot.State, PostalCode = snapshot.PostalCode, Country = snapshot.Country,
            Latitude = snapshot.Latitude, Longitude = snapshot.Longitude, ScheduledDate = (request.ScheduledDate ?? now).ToUniversalTime().Date,
            InstructionsJson = AttemptMapper.SerializeInstructions(snapshot.Instructions), CreatedAt = now, UpdatedAt = now,
            CreatedByUserId = actorId, Status = AssignmentStatus.Active, DeliveryState = "Assigned"
        };
        db.DriverAssignments.Add(assignment);
        await DispatchLifecycle.StageAsync(db, assignment, dispatch is null ? DispatchStage.Assigned : DispatchStage.Reassigned, actorId, ct: ct);
        var response = AttemptMapper.ToResponse(assignment);
        idempotency.StageRecord(request.IdempotencyKey.Trim(), actorId, "POST /api/driver/assignments", action,
            assignment.Id, 201, response, hash);
        await db.SaveChangesAsync(ct);
        return response;
    }
}
