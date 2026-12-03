using System.Text.Json;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Services.Interfaces;
using DeliveryAttemptService.Services.Mapping;
using Microsoft.EntityFrameworkCore;

namespace DeliveryAttemptService.Services.Implementations;

public class AttemptPreparationService(DeliveryAttemptDbContext db, IIdempotencyService idempotency)
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() } };

    public async Task<DriverAssignment> ActiveAssignment(Guid driverId, Guid assignmentId, CancellationToken ct) =>
        await db.DriverAssignments.SingleOrDefaultAsync(a => a.Id == assignmentId && a.DriverId == driverId && a.Status == AssignmentStatus.Active, ct)
            ?? throw new ServiceException(403, "This is not your active assignment.");

    public async Task<object> Prepare(Guid driverId, RecordAttemptRequest request, CancellationToken ct)
    {
        request.PreparedAttemptId = null; request.DraftVersion = null;
        request.IdempotencyKey = request.IdempotencyKey.Trim();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.DriverAssignments.FromSqlInterpolated($"SELECT * FROM DriverAssignments WHERE Id = {request.AssignmentId} FOR UPDATE").ToListAsync(ct);
        var assignment = await ActiveAssignment(driverId, request.AssignmentId, ct);
        if (assignment.ShipmentId != request.ShipmentId) throw new ServiceException(400, "Assignment and shipment do not match.");
        var policy = DeliveryEvidencePolicy.Evaluate(assignment, request, requireArtifacts: false);
        if (policy.Errors.Length > 0) throw new ServiceException(400, string.Join(" ", policy.Errors));
        var existing = await db.DeliveryAttempts.SingleOrDefaultAsync(a => a.AssignmentId == assignment.Id, ct);
        if (existing is not null)
        {
            if (existing.DriverId != driverId || existing.IdempotencyKey != request.IdempotencyKey)
                throw new ServiceException(409, "An evidence draft already exists for this assignment. Resume it instead.");
            if (idempotency.ComputeHash(ReadRequest(existing)) != idempotency.ComputeHash(request))
                throw new ServiceException(409, "Draft metadata changed. Use the versioned draft update operation.");
            await transaction.CommitAsync(ct);
            return await Readiness(driverId, existing.Id, ct);
        }
        var attempt = new DeliveryAttempt
        {
            AssignmentId = assignment.Id, ShipmentId = assignment.ShipmentId, DriverId = driverId,
            SubmissionStatus = AttemptSubmissionStatus.Draft, IdempotencyKey = request.IdempotencyKey.Trim()
        };
        Apply(attempt, request);
        db.DeliveryAttempts.Add(attempt);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return await Readiness(driverId, attempt.Id, ct);
    }

    public async Task<object> Update(Guid driverId, Guid attemptId, RecordAttemptRequest request, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var attempt = await Lock(attemptId, driverId, ct);
        var assignment = await ActiveAssignment(driverId, request.AssignmentId, ct);
        if (attempt.AssignmentId != assignment.Id || request.ShipmentId != assignment.ShipmentId || request.DraftVersion != attempt.Version)
            throw new ServiceException(409, "The draft changed. Reload its current version before editing.");
        var policy = DeliveryEvidencePolicy.Evaluate(assignment, request, requireArtifacts: false);
        if (policy.Errors.Length > 0) throw new ServiceException(400, string.Join(" ", policy.Errors));
        request.PreparedAttemptId = null; request.DraftVersion = null; request.IdempotencyKey = attempt.IdempotencyKey;
        Apply(attempt, request); attempt.Version++;
        await db.SaveChangesAsync(ct); await transaction.CommitAsync(ct);
        return await Readiness(driverId, attemptId, ct);
    }

    public async Task<DeliveryAttempt> Lock(Guid attemptId, Guid driverId, CancellationToken ct)
    {
        var rows = await db.DeliveryAttempts.FromSqlInterpolated($"SELECT * FROM DeliveryAttempts WHERE Id = {attemptId} FOR UPDATE").ToListAsync(ct);
        var attempt = rows.SingleOrDefault() ?? throw new ServiceException(404, "Evidence draft not found.");
        // A scoped cleanup service may have tracked this row during an earlier transaction.
        await db.Entry(attempt).ReloadAsync(ct);
        if (attempt.DriverId != driverId) throw new ServiceException(403, "This evidence does not belong to you.");
        if (attempt.SubmissionStatus != AttemptSubmissionStatus.Draft) throw new ServiceException(409, "Submitted evidence is immutable.");
        return attempt;
    }

    public async Task<object> Readiness(Guid driverId, Guid attemptId, CancellationToken ct)
    {
        var attempt = await db.DeliveryAttempts.AsNoTracking().Include(a => a.EvidenceItems).SingleOrDefaultAsync(a => a.Id == attemptId && a.DriverId == driverId, ct)
            ?? throw new ServiceException(404, "Evidence draft not found.");
        var assignment = await db.DriverAssignments.AsNoTracking().SingleAsync(a => a.Id == attempt.AssignmentId, ct);
        var request = ReadRequest(attempt);
        var policy = DeliveryEvidencePolicy.Evaluate(assignment, request, attempt.EvidenceItems);
        return new { attemptId = attempt.Id, version = attempt.Version, submitted = attempt.SubmissionStatus == AttemptSubmissionStatus.Submitted,
            ready = policy.Errors.Length == 0, policy, evidence = attempt.EvidenceItems.Select(item => new { item.Id, item.CaptureId, item.EvidenceType, item.IsConfirmed, item.DeletionRequested }) };
    }

    public static RecordAttemptRequest ReadRequest(DeliveryAttempt attempt) =>
        JsonSerializer.Deserialize<RecordAttemptRequest>(attempt.DraftRequestJson ?? throw new ServiceException(409, "This is a historical attempt, not an editable evidence draft."), Json)!;

    private static void Apply(DeliveryAttempt attempt, RecordAttemptRequest request)
    {
        attempt.Result = request.Result; attempt.FailureReason = request.Result == Models.Enums.AttemptResult.Failed ? request.FailureReason : null; attempt.AttemptNote = request.AttemptNote?.Trim();
        attempt.Latitude = request.Latitude; attempt.Longitude = request.Longitude;
        attempt.CapturedAt = DateTime.SpecifyKind(request.CapturedAt.ToUniversalTime(), DateTimeKind.Utc);
        attempt.DraftRequestJson = JsonSerializer.Serialize(request, Json);
        attempt.LastDraftActivityAt = DateTime.UtcNow;
        DeliveryEvidencePolicy.ApplyMetadata(attempt, request);
    }
}
