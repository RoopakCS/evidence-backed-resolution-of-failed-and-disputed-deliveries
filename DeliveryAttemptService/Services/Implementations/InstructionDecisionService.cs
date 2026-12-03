using System.Text.Json;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.DTOs.Responses;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Models.Enums;
using DeliveryAttemptService.Repositories.Interfaces;
using DeliveryAttemptService.Services.Interfaces;
using DeliveryAttemptService.Services.Mapping;

namespace DeliveryAttemptService.Services.Implementations;

public class InstructionDecisionService : IInstructionDecisionService
{
    private const string ActionType = "InstructionDecision";
    private const string Endpoint = "POST /api/driver/instructions/decision";
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() } };

    private readonly IDeliveryAttemptRepository _attempts;
    private readonly IAssignmentRepository _assignments;
    private readonly IIdempotencyService _idempotency;
    private readonly IShipmentOwnershipVerifier _ownershipVerifier;

    public InstructionDecisionService(
        IDeliveryAttemptRepository attempts,
        IAssignmentRepository assignments,
        IIdempotencyService idempotency,
        IShipmentOwnershipVerifier ownershipVerifier)
    {
        _attempts = attempts;
        _assignments = assignments;
        _idempotency = idempotency;
        _ownershipVerifier = ownershipVerifier;
    }

    public async Task<(InstructionDecisionResponse Response, bool AlreadyProcessed)> RecordDecisionAsync(
        Guid driverId,
        InstructionDecisionRequest request,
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

            var cached = JsonSerializer.Deserialize<InstructionDecisionResponse>(existingRecord.ResponseBody, JsonOptions)
                ?? throw new InvalidOperationException("The stored idempotency response is invalid.");
            return (cached, true);
        }

        if (request.Decision is DriverInstructionDecision.Declined or DriverInstructionDecision.NotFollowed
            && string.IsNullOrWhiteSpace(request.Reason))
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "A reason is required when an instruction is declined or not followed.");
        }

        var assignment = await _assignments.GetByShipmentAndDriverAsync(request.ShipmentId, driverId, ct);
        // Evidence/decisions may arrive after the outcome atomically closed the assignment.
        // They must link to this driver's own recorded attempt, not a newly assigned task.
        if (assignment is null && !request.DeliveryAttemptId.HasValue)
        {
            throw new ServiceException(
                StatusCodes.Status403Forbidden,
                "Shipment is not assigned to the authenticated driver.");
        }

        if (request.DeliveryAttemptId.HasValue)
        {
            var attempt = await _attempts.GetAttemptByIdAsync(request.DeliveryAttemptId.Value, includeEvidence: false, ct)
                ?? throw new ServiceException(
                    StatusCodes.Status404NotFound,
                    "Referenced delivery attempt was not found.");

            if (attempt.DriverId != driverId)
            {
                throw new ServiceException(
                    StatusCodes.Status403Forbidden,
                    "You can only link instruction proof to your own delivery attempts.");
            }
            if (attempt.SubmissionStatus != AttemptSubmissionStatus.Submitted)
                throw new ServiceException(409, "Instruction decisions can link only to submitted delivery attempts.");

            if (attempt.ShipmentId != request.ShipmentId)
            {
                throw new ServiceException(
                    StatusCodes.Status400BadRequest,
                    "Referenced delivery attempt does not belong to the specified shipment.");
            }
        }

        var decidedAtUtc = request.DecidedAt.Kind == DateTimeKind.Unspecified
            ? DateTime.SpecifyKind(request.DecidedAt, DateTimeKind.Utc)
            : request.DecidedAt.ToUniversalTime();

        var decision = new InstructionDecision
        {
            InstructionId = request.InstructionId,
            ShipmentId = request.ShipmentId,
            DeliveryAttemptId = request.DeliveryAttemptId,
            DriverId = driverId,
            Decision = request.Decision,
            Reason = request.Reason?.Trim(),
            DecidedAt = decidedAtUtc,
            IdempotencyKey = request.IdempotencyKey.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        await _attempts.AddInstructionDecisionAsync(decision, ct);

        var response = AttemptMapper.ToResponse(decision);
        _idempotency.StageRecord(
            decision.IdempotencyKey,
            driverId,
            Endpoint,
            ActionType,
            decision.Id,
            StatusCodes.Status201Created,
            response,
            requestHash);

        await _attempts.SaveChangesAsync(ct);

        return (response, false);
    }

    public async Task<List<InstructionDecisionResponse>> GetDecisionsByShipmentAsync(
        Guid shipmentId,
        Guid callerId,
        string callerRole,
        CancellationToken ct = default)
    {
        var decisions = await _attempts.GetDecisionsByShipmentAsync(shipmentId, ct);
        if (string.Equals(callerRole, "Driver", StringComparison.OrdinalIgnoreCase))
        {
            var assignment = await _assignments.GetByShipmentAndDriverAsync(shipmentId, callerId, ct);
            if (assignment is null && !decisions.Any(d => d.DriverId == callerId))
            {
                throw new ServiceException(
                    StatusCodes.Status403Forbidden,
                    "You are not assigned to this shipment.");
            }
        }
        else if (string.Equals(callerRole, "Customer", StringComparison.OrdinalIgnoreCase))
        {
            await _ownershipVerifier.EnsureCustomerOwnsShipmentAsync(shipmentId, callerId, ct);
        }

        return decisions
            .Where(d => !string.Equals(callerRole, "Driver", StringComparison.OrdinalIgnoreCase) || d.DriverId == callerId)
            .Select(AttemptMapper.ToResponse).ToList();
    }
}
