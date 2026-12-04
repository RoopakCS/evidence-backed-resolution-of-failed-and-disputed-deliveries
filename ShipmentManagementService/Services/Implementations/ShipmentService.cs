using System.Security.Cryptography;
using ShipmentManagementService.Data;
using ShipmentManagementService.DTOs.Requests;
using ShipmentManagementService.DTOs.Responses;
using ShipmentManagementService.Exceptions;
using ShipmentManagementService.Models;
using ShipmentManagementService.Models.Enums;
using ShipmentManagementService.Repositories.Interfaces;
using ShipmentManagementService.Services.Interfaces;
using ShipmentManagementService.Services.Mapping;

namespace ShipmentManagementService.Services.Implementations;

public class ShipmentService : IShipmentService
{
    private readonly IShipmentRepository _shipments;
    private readonly ShipmentDbContext _db;
    private readonly IIdempotencyService _idempotency;
    private readonly IIdentityClient _identity;
    private readonly IDriverAssignmentClient _driverAssignments;

    public ShipmentService(
        IShipmentRepository shipments,
        ShipmentDbContext db,
        IIdempotencyService idempotency,
        IIdentityClient identity,
        IDriverAssignmentClient driverAssignments)
    {
        _shipments = shipments;
        _db = db;
        _idempotency = idempotency;
        _identity = identity;
        _driverAssignments = driverAssignments;
    }

    public async Task<ShipmentResponse> CreateAsync(
        CreateShipmentRequest request,
        Guid actorUserId,
        string actorRole,
        string? idempotencyKey = null,
        CancellationToken ct = default)
    {
        const string endpoint = "POST:/api/shipments";
        if (!string.Equals(actorRole, "Customer", StringComparison.OrdinalIgnoreCase) &&
            (request.RequireRecipientSignature || request.RequireRecipientIdVerification || request.AllowAlternateRecipient))
            throw new ServiceException(403, "Only the authenticated customer can select recipient requirements at creation.");
        var cached = await _idempotency.GetCachedResponseAsync<CreateShipmentRequest, ShipmentResponse>(
            idempotencyKey, actorUserId, endpoint, request, ct);
        if (cached is not null)
            return cached;

        Guid customerId;
        if (IsStaff(actorRole))
        {
            if (!request.CustomerId.HasValue || request.CustomerId.Value == Guid.Empty)
            {
                throw new ServiceException(
                    StatusCodes.Status400BadRequest,
                    "CustomerId is required when creating a shipment on behalf of a customer.");
            }

            customerId = request.CustomerId.Value;
            if (string.Equals(actorRole, "Administrator", StringComparison.OrdinalIgnoreCase))
            {
                await _identity.EnsureCustomerExistsAndActiveAsync(customerId, ct);
            }
        }
        else
        {
            customerId = actorUserId;
        }

        var now = DateTime.UtcNow;
        var trackingNumber = await GenerateUniqueTrackingNumberAsync(ct);
        var shareToken = await GenerateUniqueShareTokenAsync(ct);

        var shipment = new Shipment
        {
            TrackingNumber = trackingNumber,
            CustomerId = customerId,
            ShareToken = shareToken,
            ShareTokenCreatedAt = now,
            RequireRecipientSignature = request.RequireRecipientSignature,
            RequireRecipientIdVerification = request.RequireRecipientIdVerification,
            AllowAlternateRecipient = request.AllowAlternateRecipient,
            RecipientName = request.RecipientName.Trim(),
            RecipientPhone = request.RecipientPhone.Trim(),
            AddressLine1 = request.AddressLine1.Trim(),
            AddressLine2 = request.AddressLine2?.Trim(),
            City = request.City.Trim(),
            State = request.State.Trim(),
            PostalCode = request.PostalCode.Trim(),
            Country = request.Country.Trim(),
            Latitude = request.Latitude,
            Longitude = request.Longitude,
            Status = ShipmentStatus.Created,
            ExpectedDeliveryDate = DateTime.SpecifyKind(request.ExpectedDeliveryDate, DateTimeKind.Utc),
            CreatedAt = now,
            UpdatedAt = now
        };

        shipment.StatusHistory.Add(new ShipmentStatusHistory
        {
            ShipmentId = shipment.Id,
            Status = ShipmentStatus.Created,
            Note = "Shipment created.",
            RecordedByUserId = actorUserId,
            OccurredAt = now
        });

        if (request.InitialInstructions is { Count: > 0 })
        {
            foreach (var instr in request.InitialInstructions)
            {
                shipment.Instructions.Add(new DeliveryInstruction
                {
                    ShipmentId = shipment.Id,
                    InstructionType = instr.InstructionType,
                    DropOffPlace = instr.DropOffPlace?.Trim(),
                    GateOrAccessCode = instr.GateOrAccessCode?.Trim(),
                    Floor = instr.Floor?.Trim(),
                    Door = instr.Door?.Trim(),
                    InstructionText = instr.InstructionText?.Trim(),
                    PhotoUrl = instr.PhotoUrl?.Trim(),
                    AudioUrl = instr.AudioUrl?.Trim(),
                    VideoUrl = instr.VideoUrl?.Trim(),
                    Status = InstructionStatus.Pending,
                    CreatedAt = now,
                    UpdatedAt = now
                });
            }
        }

        await _shipments.AddAsync(shipment, ct);

        var response = ShipmentMapper.ToResponse(shipment, includeInstructions: true, actorUserId, actorRole);
        if (!string.IsNullOrWhiteSpace(idempotencyKey))
        {
            _idempotency.StageRecord(
                idempotencyKey,
                actorUserId,
                endpoint,
                StatusCodes.Status201Created,
                response,
                _idempotency.ComputeHash(request));
        }

        await _shipments.SaveChangesAsync(ct);

        return response;
    }

    public async Task<ShipmentResponse> GetByIdAsync(
        Guid id,
        Guid actorUserId,
        string actorRole,
        CancellationToken ct = default)
    {
        var shipment = await _shipments.GetByIdAsync(id, includeDetails: true, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        await EnsureReadAccessAsync(shipment, actorUserId, actorRole, _driverAssignments, ct);

        return ShipmentMapper.ToResponse(shipment, includeInstructions: true, actorUserId, actorRole);
    }

    public async Task<List<ShipmentSummaryResponse>> ListAsync(
        Guid actorUserId,
        string actorRole,
        int page,
        int pageSize,
        CancellationToken ct = default)
    {
        var normalizedPage = Math.Max(1, page);
        var normalizedSize = Math.Clamp(pageSize, 1, 100);

        List<Shipment> items;
        if (IsStaff(actorRole))
        {
            items = await _shipments.GetAllAsync(normalizedPage, normalizedSize, ct);
        }
        else if (IsDriver(actorRole))
        {
            var assignedIds = await _driverAssignments.GetAssignedShipmentIdsAsync(ct);
            items = await _shipments.GetByIdsAsync(assignedIds, normalizedPage, normalizedSize, ct);
        }
        else
        {
            items = await _shipments.GetByCustomerIdAsync(actorUserId, normalizedPage, normalizedSize, ct);
        }

        return items.Select(s => ShipmentMapper.ToSummaryResponse(s, actorUserId, actorRole)).ToList();
    }

    public async Task<PublicTrackingResponse> TrackByNumberAsync(string trackingNumber, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(trackingNumber))
            throw new ServiceException(StatusCodes.Status400BadRequest, "Tracking number is required.");

        var normalized = trackingNumber.Trim().ToUpperInvariant();
        var shipment = await _shipments.GetByTrackingNumberAsync(normalized, includeHistory: true, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        return ShipmentMapper.ToPublicTrackingResponse(shipment);
    }

    public async Task<PublicSharePreviewResponse> GetSharePreviewByTokenAsync(string shareToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(shareToken))
            throw new ServiceException(StatusCodes.Status400BadRequest, "Share token is required.");

        var normalized = shareToken.Trim();
        var shipment = await _shipments.GetByShareTokenAsync(normalized, includeDetails: true, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "This share link is invalid or has been revoked.");

        return ShipmentMapper.ToPublicSharePreviewResponse(shipment);
    }

    public async Task<ShipmentResponse> ClaimByShareTokenAsync(
        string shareToken,
        Guid actorUserId,
        string actorRole,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(shareToken))
            throw new ServiceException(StatusCodes.Status400BadRequest, "Share token is required.");

        if (!string.Equals(actorRole, "Customer", StringComparison.OrdinalIgnoreCase))
            throw new ServiceException(StatusCodes.Status403Forbidden, "Only customer accounts can claim a shipment as receiver.");

        var normalized = shareToken.Trim();
        var shipment = await _shipments.GetByShareTokenAsync(normalized, includeDetails: true, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "This share link is invalid or has been revoked.");

        if (shipment.CustomerId == actorUserId)
            throw new ServiceException(StatusCodes.Status409Conflict, "You are the sender of this shipment and already have access.");

        if (shipment.ReceiverId.HasValue && shipment.ReceiverId.Value != actorUserId)
            throw new ServiceException(StatusCodes.Status409Conflict, "This shipment has already been claimed by a receiver.");

        if (!shipment.ReceiverId.HasValue)
        {
            var now = DateTime.UtcNow;
            shipment.ReceiverId = actorUserId;
            shipment.ReceiverClaimedAt = now;
            shipment.UpdatedAt = now;
            await _shipments.SaveChangesAsync(ct);
        }

        return ShipmentMapper.ToResponse(shipment, includeInstructions: true, actorUserId, actorRole);
    }

    public async Task<ShareLinkResponse> RegenerateShareTokenAsync(
        Guid id,
        Guid actorUserId,
        string actorRole,
        CancellationToken ct = default)
    {
        var shipment = await _shipments.GetByIdAsync(id, includeDetails: false, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        EnsureWriteAccess(shipment, actorUserId, actorRole);

        var now = DateTime.UtcNow;
        shipment.ShareToken = await GenerateUniqueShareTokenAsync(ct);
        shipment.ShareTokenCreatedAt = now;
        shipment.UpdatedAt = now;

        await _shipments.SaveChangesAsync(ct);

        return ShipmentMapper.ToShareLinkResponse(shipment);
    }

    public async Task<ShareLinkResponse> RevokeShareTokenAsync(
        Guid id,
        Guid actorUserId,
        string actorRole,
        CancellationToken ct = default)
    {
        var shipment = await _shipments.GetByIdAsync(id, includeDetails: false, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        EnsureWriteAccess(shipment, actorUserId, actorRole);

        shipment.ShareToken = null;
        shipment.ShareTokenCreatedAt = null;
        shipment.UpdatedAt = DateTime.UtcNow;

        await _shipments.SaveChangesAsync(ct);

        return ShipmentMapper.ToShareLinkResponse(shipment);
    }

    public async Task<ShipmentResponse> UpdateAsync(
        Guid id,
        UpdateShipmentRequest request,
        Guid actorUserId,
        string actorRole,
        CancellationToken ct = default)
    {
        var shipment = await _shipments.GetByIdAsync(id, includeDetails: true, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        EnsureWriteAccess(shipment, actorUserId, actorRole);

        if (IsTerminalOrLocked(shipment.Status))
            throw new ServiceException(StatusCodes.Status409Conflict,
                $"Shipment cannot be modified in status '{shipment.Status}'.");

        if (request.RecipientName is not null) shipment.RecipientName = request.RecipientName.Trim();
        if (request.RecipientPhone is not null) shipment.RecipientPhone = request.RecipientPhone.Trim();
        if (request.AddressLine1 is not null) shipment.AddressLine1 = request.AddressLine1.Trim();
        if (request.AddressLine2 is not null) shipment.AddressLine2 = request.AddressLine2.Trim();
        if (request.City is not null) shipment.City = request.City.Trim();
        if (request.State is not null) shipment.State = request.State.Trim();
        if (request.PostalCode is not null) shipment.PostalCode = request.PostalCode.Trim();
        if (request.Country is not null) shipment.Country = request.Country.Trim();
        if (request.Latitude.HasValue) shipment.Latitude = request.Latitude;
        if (request.Longitude.HasValue) shipment.Longitude = request.Longitude;
        if (request.ExpectedDeliveryDate.HasValue)
            shipment.ExpectedDeliveryDate = DateTime.SpecifyKind(request.ExpectedDeliveryDate.Value, DateTimeKind.Utc);

        shipment.UpdatedAt = DateTime.UtcNow;

        await _shipments.SaveChangesAsync(ct);

        return ShipmentMapper.ToResponse(shipment, includeInstructions: true, actorUserId, actorRole);
    }

    public async Task<ShipmentStatusHistoryResponse> RecordTrackingUpdateAsync(
        Guid id,
        RecordTrackingUpdateRequest request,
        Guid actorUserId,
        string? idempotencyKey = null,
        CancellationToken ct = default)
    {
        var endpoint = $"POST:/api/shipments/{id}/tracking";
        var cached = await _idempotency.GetCachedResponseAsync<RecordTrackingUpdateRequest, ShipmentStatusHistoryResponse>(
            idempotencyKey, actorUserId, endpoint, request, ct);
        if (cached is not null)
            return cached;

        var shipment = await _shipments.GetByIdAsync(id, includeDetails: false, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        var occurredAt = request.OccurredAt.HasValue
            ? DateTime.SpecifyKind(request.OccurredAt.Value, DateTimeKind.Utc)
            : DateTime.UtcNow;

        shipment.Status = request.Status;
        shipment.UpdatedAt = DateTime.UtcNow;

        var entry = new ShipmentStatusHistory
        {
            ShipmentId = shipment.Id,
            Status = request.Status,
            Note = request.Note?.Trim(),
            Location = request.Location?.Trim(),
            RecordedByUserId = actorUserId,
            OccurredAt = occurredAt
        };

        await _db.ShipmentStatusHistories.AddAsync(entry, ct);

        var response = ShipmentMapper.ToResponse(entry);
        if (!string.IsNullOrWhiteSpace(idempotencyKey))
        {
            _idempotency.StageRecord(
                idempotencyKey,
                actorUserId,
                endpoint,
                StatusCodes.Status200OK,
                response,
                _idempotency.ComputeHash(request));
        }

        await _db.SaveChangesAsync(ct);

        return response;
    }

    public async Task<ShipmentStatusHistoryResponse> RecordAttemptOutcomeAsync(
        Guid id,
        RecordAttemptOutcomeRequest request,
        Guid actorUserId,
        string actorRole,
        CancellationToken ct = default)
    {
        var endpoint = $"POST:/api/shipments/{id}/attempt-outcome";
        var idempotencyKey = $"attempt-outcome:{request.AttemptId:D}";
        var cached = await _idempotency.GetCachedResponseAsync<RecordAttemptOutcomeRequest, ShipmentStatusHistoryResponse>(
            idempotencyKey, actorUserId, endpoint, request, ct);
        if (cached is not null)
            return cached;

        var shipment = await _shipments.GetByIdAsync(id, includeDetails: false, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        if (IsDriver(actorRole))
        {
            var assigned = await _driverAssignments.IsAssignedToShipmentAsync(shipment.Id, ct);
            if (!assigned)
                throw new ServiceException(StatusCodes.Status403Forbidden, "You are not assigned to this shipment.");
        }

        ShipmentStatus newStatus;
        string note;
        if (string.Equals(request.Result, "Delivered", StringComparison.OrdinalIgnoreCase))
        {
            newStatus = ShipmentStatus.Delivered;
            note = $"Delivery attempt {request.AttemptId:D} completed.";
        }
        else if (string.Equals(request.Result, "Failed", StringComparison.OrdinalIgnoreCase))
        {
            newStatus = ShipmentStatus.DeliveryFailed;
            note = string.IsNullOrWhiteSpace(request.FailureReason)
                ? $"Delivery attempt {request.AttemptId:D} failed."
                : $"Delivery attempt {request.AttemptId:D} failed ({request.FailureReason.Trim()}).";
        }
        else
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "Result must be 'Delivered' or 'Failed'.");
        }

        var occurredAt = request.OccurredAt.HasValue
            ? DateTime.SpecifyKind(request.OccurredAt.Value, DateTimeKind.Utc)
            : DateTime.UtcNow;

        shipment.Status = newStatus;
        shipment.UpdatedAt = DateTime.UtcNow;

        var entry = new ShipmentStatusHistory
        {
            ShipmentId = shipment.Id,
            Status = newStatus,
            Note = note,
            RecordedByUserId = actorUserId,
            OccurredAt = occurredAt
        };

        await _db.ShipmentStatusHistories.AddAsync(entry, ct);

        var response = ShipmentMapper.ToResponse(entry);
        _idempotency.StageRecord(
            idempotencyKey,
            actorUserId,
            endpoint,
            StatusCodes.Status200OK,
            response,
            _idempotency.ComputeHash(request));

        await _db.SaveChangesAsync(ct);

        return response;
    }

    public async Task<List<ShipmentStatusHistoryResponse>> GetStatusHistoryAsync(
        Guid id,
        Guid actorUserId,
        string actorRole,
        CancellationToken ct = default)
    {
        var shipment = await _shipments.GetByIdAsync(id, includeDetails: true, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        await EnsureReadAccessAsync(shipment, actorUserId, actorRole, _driverAssignments, ct);

        return shipment.StatusHistory
            .OrderByDescending(h => h.OccurredAt)
            .Select(ShipmentMapper.ToResponse)
            .ToList();
    }

    internal static async Task EnsureReadAccessAsync(
        Shipment shipment,
        Guid actorUserId,
        string actorRole,
        IDriverAssignmentClient driverAssignments,
        CancellationToken ct = default)
    {
        if (IsStaff(actorRole))
            return;

        if (IsDriver(actorRole))
        {
            var assigned = await driverAssignments.IsAssignedToShipmentAsync(shipment.Id, ct);
            if (!assigned)
                throw new ServiceException(StatusCodes.Status403Forbidden, "You are not assigned to this shipment.");
            return;
        }

        if (shipment.CustomerId != actorUserId && shipment.ReceiverId != actorUserId)
            throw new ServiceException(StatusCodes.Status403Forbidden, "You do not have access to this shipment.");
    }

    internal static void EnsureWriteAccess(Shipment shipment, Guid actorUserId, string actorRole)
    {
        if (IsStaff(actorRole))
            return;

        if (shipment.CustomerId != actorUserId)
            throw new ServiceException(StatusCodes.Status403Forbidden, "You do not have permission to modify this shipment.");
    }

    internal static void EnsureParticipantWriteAccess(Shipment shipment, Guid actorUserId, string actorRole)
    {
        if (IsStaff(actorRole))
            return;

        if (shipment.CustomerId != actorUserId && shipment.ReceiverId != actorUserId)
            throw new ServiceException(StatusCodes.Status403Forbidden, "You do not have permission to modify instructions for this shipment.");
    }

    internal static bool IsTerminalOrLocked(ShipmentStatus status) =>
        status is ShipmentStatus.Delivered
            or ShipmentStatus.ReturnInitiated
            or ShipmentStatus.Returned
            or ShipmentStatus.Cancelled;

    private static bool IsStaff(string role) =>
        string.Equals(role, "SupportAgent", StringComparison.OrdinalIgnoreCase)
        || string.Equals(role, "Administrator", StringComparison.OrdinalIgnoreCase);

    private static bool IsDriver(string role) =>
        string.Equals(role, "Driver", StringComparison.OrdinalIgnoreCase);

    private async Task<string> GenerateUniqueTrackingNumberAsync(CancellationToken ct)
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

        for (var attempt = 0; attempt < 5; attempt++)
        {
            var suffix = RandomNumberGenerator.GetString(chars, 10);
            var candidate = $"DKT-{suffix}";
            if (!await _shipments.TrackingNumberExistsAsync(candidate, ct))
                return candidate;
        }

        return $"DKT-{Guid.NewGuid():N}"[..16].ToUpperInvariant();
    }

    private async Task<string> GenerateUniqueShareTokenAsync(CancellationToken ct)
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_";

        for (var attempt = 0; attempt < 5; attempt++)
        {
            var candidate = RandomNumberGenerator.GetString(chars, 22);
            if (!await _shipments.ShareTokenExistsAsync(candidate, ct))
                return candidate;
        }

        return Guid.NewGuid().ToString("N");
    }
}
