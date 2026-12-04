using System.Text.Json;
using Contracts;
using Microsoft.EntityFrameworkCore;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.DTOs.Responses;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Models.Enums;
using DeliveryAttemptService.Repositories.Interfaces;
using DeliveryAttemptService.Services.Interfaces;
using DeliveryAttemptService.Services.Mapping;

namespace DeliveryAttemptService.Services.Implementations;

public class AttemptService : IAttemptService
{
    private const string ActionType = "RecordAttempt";
    private const string Endpoint = "POST /api/attempts";
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() } };

    private readonly IDeliveryAttemptRepository _attempts;
    private readonly IAssignmentRepository _assignments;
    private readonly IIdempotencyService _idempotency;
    private readonly IShipmentOwnershipVerifier _ownershipVerifier;
    private readonly DeliveryAttemptDbContext _db;
    private readonly TicketClearanceClient _clearance;

    public AttemptService(
        IDeliveryAttemptRepository attempts,
        IAssignmentRepository assignments,
        IIdempotencyService idempotency,
        IShipmentOwnershipVerifier ownershipVerifier,
        DeliveryAttemptDbContext db, TicketClearanceClient clearance)
    {
        _attempts = attempts;
        _assignments = assignments;
        _idempotency = idempotency;
        _ownershipVerifier = ownershipVerifier;
        _db = db;
        _clearance = clearance;
    }

    public async Task<(AttemptResponse Response, bool AlreadyProcessed)> RecordAttemptAsync(
        Guid driverId,
        RecordAttemptRequest request,
        CancellationToken ct = default)
    {
        var requestHash = _idempotency.ComputeHash(request);
        var existingRecord = await _idempotency.GetAsync(request.IdempotencyKey.Trim(), driverId, ActionType, ct);
        if (existingRecord is not null)
        {
            if (!string.Equals(existingRecord.RequestHash, requestHash, StringComparison.Ordinal))
            {
                throw new ServiceException(
                    StatusCodes.Status409Conflict,
                    "IdempotencyKey has already been used with a different request payload.");
            }

            var cached = JsonSerializer.Deserialize<AttemptResponse>(existingRecord.ResponseBody, JsonOptions)
                ?? throw new InvalidOperationException("The stored idempotency response is invalid.");
            return (cached, true);
        }

        await using var transaction = request.PreparedAttemptId.HasValue ? await _db.Database.BeginTransactionAsync(ct) : null;
        if (request.PreparedAttemptId.HasValue)
            await _db.DriverAssignments.FromSqlInterpolated($"SELECT * FROM DriverAssignments WHERE Id = {request.AssignmentId} FOR UPDATE").ToListAsync(ct);

        if (request.Result == AttemptResult.Failed && !request.FailureReason.HasValue)
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "FailureReason is required when AttemptResult is Failed.");
        }

        if (request.Result == AttemptResult.Failed && string.IsNullOrWhiteSpace(request.AttemptNote))
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "AttemptNote is required when AttemptResult is Failed.");
        }

        var assignment = await _assignments.GetByShipmentAndDriverAsync(request.ShipmentId, driverId, ct);
        if (assignment is null || assignment.Status != AssignmentStatus.Active)
        {
            // Another copy may have committed between the first idempotency lookup and assignment lookup.
            var committed = await _idempotency.GetAsync(request.IdempotencyKey.Trim(), driverId, ActionType, ct);
            if (committed is not null)
            {
                if (committed.RequestHash != requestHash) throw new ServiceException(409, "Idempotency key payload mismatch.");
                return (JsonSerializer.Deserialize<AttemptResponse>(committed.ResponseBody, JsonOptions)!, true);
            }
            throw new ServiceException(
                StatusCodes.Status403Forbidden,
                "Shipment is not assigned to the authenticated driver.");
        }
        if (request.AssignmentId != assignment.Id)
            throw new ServiceException(409, "This attempt targets an old or missing assignment identity. Refresh your active assignments.");

        var heldDispatch = await _db.ShipmentDispatches.FindAsync([request.ShipmentId], ct);
        if (heldDispatch?.BlockingAttemptId is Guid blockingAttempt)
            await _clearance.EnsureRetryAllowedAsync(request.ShipmentId, blockingAttempt, ct);
        var now = DateTime.UtcNow;
        var capturedAtUtc = request.CapturedAt.Kind == DateTimeKind.Unspecified
            ? DateTime.SpecifyKind(request.CapturedAt, DateTimeKind.Utc)
            : request.CapturedAt.ToUniversalTime();

        var attempt = new DeliveryAttempt
        {
            AssignmentId = assignment.Id,
            ShipmentId = request.ShipmentId,
            DriverId = driverId,
            Result = request.Result,
            FailureReason = request.Result == AttemptResult.Failed ? request.FailureReason : null,
            AttemptNote = request.AttemptNote?.Trim(),
            Latitude = request.Latitude,
            Longitude = request.Longitude,
            CapturedAt = capturedAtUtc,
            ReceivedAt = now,
            IdempotencyKey = request.IdempotencyKey.Trim(),
            CreatedAt = now
        };

        if (request.PreparedAttemptId.HasValue)
        {
            var rows = await _db.DeliveryAttempts.FromSqlInterpolated($"SELECT * FROM DeliveryAttempts WHERE Id = {request.PreparedAttemptId.Value} FOR UPDATE").ToListAsync(ct);
            attempt = rows.SingleOrDefault() ?? throw new ServiceException(404, "Prepared evidence not found.");
            if (attempt.DriverId != driverId || attempt.AssignmentId != assignment.Id || attempt.SubmissionStatus != AttemptSubmissionStatus.Draft)
                throw new ServiceException(409, "This prepared attempt is not your current editable draft.");
            var original = AttemptPreparationService.ReadRequest(attempt); original.PreparedAttemptId = request.PreparedAttemptId; original.DraftVersion = null;
            if (_idempotency.ComputeHash(original) != requestHash) throw new ServiceException(409, "Prepared attempt metadata changed. Update the draft before submitting.");
            attempt.EvidenceItems = await _db.EvidenceItems.Where(e => e.AttemptId == attempt.Id).ToListAsync(ct);
        }
        var policy = DeliveryEvidencePolicy.Evaluate(assignment, request, attempt.EvidenceItems);
        if (policy.Errors.Length > 0) throw new ServiceException(400, string.Join(" ", policy.Errors));
        if (!request.PreparedAttemptId.HasValue)
        {
            DeliveryEvidencePolicy.ApplyMetadata(attempt, request);
            await _attempts.AddAttemptAsync(attempt, ct);
        }
        attempt.SubmissionStatus = AttemptSubmissionStatus.Submitted;
        attempt.SubmittedAt = now; attempt.Version++;


        // Update local assignment projection state
        assignment.DeliveryState = request.Result == AttemptResult.Delivered ? "Delivered" : "AttemptFailed";
        assignment.UpdatedAt = now;
        assignment.Status = AssignmentStatus.Closed;
        assignment.ClosedAt = now;
        assignment.ClosureReason = request.Result == AttemptResult.Delivered
            ? AssignmentClosureReason.Delivered : AssignmentClosureReason.DeliveryFailed;
        assignment.Version++;
        await DispatchLifecycle.StageAsync(_db, assignment,
            request.Result == AttemptResult.Delivered ? DispatchStage.Delivered : DispatchStage.AwaitingReturn,
            driverId, attempt.Id, ct);

        // Stage domain event in transactional outbox (for future RabbitMQ dispatch)
        if (request.Result == AttemptResult.Delivered)
        {
            var evt = new DeliveryAttemptCompleted
            {
                EventId = Guid.NewGuid(),
                OccurredAt = now,
                AttemptId = attempt.Id,
                ShipmentId = attempt.ShipmentId
            };
            await _attempts.AddOutboxMessageAsync(new OutboxMessage
            {
                EventType = nameof(DeliveryAttemptCompleted),
                Payload = JsonSerializer.Serialize(evt, JsonOptions),
                OccurredAt = now
            }, ct);
        }
        else
        {
            var evt = new DeliveryAttemptFailed
            {
                EventId = Guid.NewGuid(),
                OccurredAt = now,
                AttemptId = attempt.Id,
                ShipmentId = attempt.ShipmentId,
                FailedAttemptCount = await _db.DeliveryAttempts.CountAsync(a => a.ShipmentId == attempt.ShipmentId && a.Result == AttemptResult.Failed && a.SubmissionStatus == AttemptSubmissionStatus.Submitted && a.Id != attempt.Id, ct) + 1,
                FailureSubReason = attempt.FailureSubReason, CustomerId = assignment.CustomerId, DriverId = driverId,
                RequiresTicket = attempt.FailureReason != DeliveryAttemptService.Models.Enums.FailureReason.RecipientUnavailable,
                AttemptNote = attempt.AttemptNote,
                EvidenceIds = attempt.EvidenceItems.Where(e => e.IsConfirmed).Select(e => e.Id).ToArray(),
                Reason = attempt.FailureReason?.ToString() ?? "Other"
            };
            if (evt.RequiresTicket)
            {
                var dispatch = await _db.ShipmentDispatches.FindAsync([attempt.ShipmentId], ct);
                dispatch!.BlockingAttemptId = attempt.Id;
            }
            await _attempts.AddOutboxMessageAsync(new OutboxMessage
            {
                EventType = nameof(DeliveryAttemptFailed),
                Payload = JsonSerializer.Serialize(evt, JsonOptions),
                OccurredAt = now
            }, ct);
        }

        var response = AttemptMapper.ToResponse(attempt);
        _idempotency.StageRecord(
            attempt.IdempotencyKey,
            driverId,
            Endpoint,
            ActionType,
            attempt.Id,
            StatusCodes.Status201Created,
            response,
            requestHash);

        await _attempts.SaveChangesAsync(ct);
        if (transaction is not null) await transaction.CommitAsync(ct);

        return (response, false);
    }

    public async Task<AttemptResponse> GetAttemptByIdAsync(
        Guid attemptId,
        Guid callerId,
        string callerRole,
        CancellationToken ct = default)
    {
        var attempt = await _attempts.GetAttemptByIdAsync(attemptId, includeEvidence: true, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Delivery attempt not found.");

        if (string.Equals(callerRole, "Driver", StringComparison.OrdinalIgnoreCase) && attempt.DriverId != callerId)
        {
            throw new ServiceException(StatusCodes.Status403Forbidden, "You can only view your own delivery attempts.");
        }

        if (attempt.SubmissionStatus == AttemptSubmissionStatus.Draft && !string.Equals(callerRole, "Administrator", StringComparison.OrdinalIgnoreCase) && attempt.DriverId != callerId)
            throw new ServiceException(403, "Unsubmitted evidence is private to the recording driver.");
        if (string.Equals(callerRole, "Customer", StringComparison.OrdinalIgnoreCase))
            await _ownershipVerifier.EnsureCustomerOwnsShipmentAsync(attempt.ShipmentId, callerId, ct);

        return AttemptMapper.ToResponse(attempt);
    }

    public async Task<List<AttemptResponse>> GetAttemptsByShipmentAsync(
        Guid shipmentId,
        Guid callerId,
        string callerRole,
        CancellationToken ct = default)
    {
        var attempts = await _attempts.GetAttemptsByShipmentAsync(shipmentId, ct);
        if (string.Equals(callerRole, "Driver", StringComparison.OrdinalIgnoreCase))
        {
            var assignment = await _assignments.GetByShipmentAndDriverAsync(shipmentId, callerId, ct);
            if (assignment is null && !attempts.Any(a => a.DriverId == callerId))
            {
                throw new ServiceException(StatusCodes.Status403Forbidden, "You are not assigned to this shipment.");
            }
        }
        else if (string.Equals(callerRole, "Customer", StringComparison.OrdinalIgnoreCase))
        {
            await _ownershipVerifier.EnsureCustomerOwnsShipmentAsync(shipmentId, callerId, ct);
        }

        // Assignment grants access to current work, not another driver's historical records.
        return attempts
            .Where(a => a.SubmissionStatus == AttemptSubmissionStatus.Submitted)
            .Where(a => !string.Equals(callerRole, "Driver", StringComparison.OrdinalIgnoreCase) || a.DriverId == callerId)
            .Select(a => AttemptMapper.ToResponse(a)).ToList();
    }
}
