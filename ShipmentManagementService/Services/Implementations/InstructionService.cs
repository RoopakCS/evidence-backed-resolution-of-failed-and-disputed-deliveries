using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using ShipmentManagementService.Configuration;
using ShipmentManagementService.Data;
using ShipmentManagementService.DTOs.Requests;
using ShipmentManagementService.DTOs.Responses;
using ShipmentManagementService.Exceptions;
using ShipmentManagementService.Models;
using ShipmentManagementService.Models.Enums;
using ShipmentManagementService.Services.Interfaces;
using ShipmentManagementService.Services.Mapping;

namespace ShipmentManagementService.Services.Implementations;

public class InstructionService : IInstructionService
{
    private static readonly HashSet<string> AllowedImageMediaTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp",
        "image/heic",
        "image/heif"
    };

    private readonly ShipmentDbContext _db;
    private readonly IIdempotencyService _idempotency;
    private readonly IDriverAssignmentClient _driverAssignments;
    private readonly InstructionPhotoStorageSettings _photoStorage;

    public InstructionService(
        ShipmentDbContext db,
        IIdempotencyService idempotency,
        IDriverAssignmentClient driverAssignments,
        IOptions<InstructionPhotoStorageSettings> photoStorageOptions)
    {
        _db = db;
        _idempotency = idempotency;
        _driverAssignments = driverAssignments;
        _photoStorage = photoStorageOptions.Value;
    }

    public async Task<List<InstructionResponse>> ListByShipmentAsync(
        Guid shipmentId,
        Guid actorUserId,
        string actorRole,
        CancellationToken ct = default)
    {
        var shipment = await _db.Shipments
            .AsNoTracking()
            .Include(s => s.Instructions)
            .FirstOrDefaultAsync(s => s.Id == shipmentId, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        await ShipmentService.EnsureReadAccessAsync(shipment, actorUserId, actorRole, _driverAssignments, ct);

        return shipment.Instructions
            .OrderByDescending(i => i.CreatedAt)
            .Select(ShipmentMapper.ToResponse)
            .ToList();
    }

    public async Task<InstructionResponse> CreateAsync(
        Guid shipmentId,
        CreateInstructionRequest request,
        Guid actorUserId,
        string actorRole,
        string? idempotencyKey = null,
        CancellationToken ct = default)
    {
        var endpoint = $"POST:/api/shipments/{shipmentId}/instructions";
        var cached = await _idempotency.GetCachedResponseAsync<CreateInstructionRequest, InstructionResponse>(
            idempotencyKey, actorUserId, endpoint, request, ct);
        if (cached is not null)
            return cached;

        var shipment = await _db.Shipments.FirstOrDefaultAsync(s => s.Id == shipmentId, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        ShipmentService.EnsureParticipantWriteAccess(shipment, actorUserId, actorRole);

        if (ShipmentService.IsTerminalOrLocked(shipment.Status))
            throw new ServiceException(StatusCodes.Status409Conflict,
                $"Cannot add delivery instructions when shipment is '{shipment.Status}'.");

        var now = DateTime.UtcNow;
        var instruction = new DeliveryInstruction
        {
            ShipmentId = shipmentId,
            InstructionType = request.InstructionType,
            DropOffPlace = request.DropOffPlace?.Trim(),
            GateOrAccessCode = request.GateOrAccessCode?.Trim(),
            Floor = request.Floor?.Trim(),
            Door = request.Door?.Trim(),
            InstructionText = request.InstructionText?.Trim(),
            PhotoUrl = request.PhotoUrl?.Trim(),
            AudioUrl = request.AudioUrl?.Trim(),
            VideoUrl = request.VideoUrl?.Trim(),
            Status = InstructionStatus.Pending,
            CreatedAt = now,
            UpdatedAt = now
        };

        await _db.DeliveryInstructions.AddAsync(instruction, ct);
        StageOutboxEvent(instruction, now);

        var response = ShipmentMapper.ToResponse(instruction);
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

        await _db.SaveChangesAsync(ct);
        return response;
    }

    public async Task<InstructionResponse> UpdateAsync(
        Guid shipmentId,
        Guid instructionId,
        UpdateInstructionRequest request,
        Guid actorUserId,
        string actorRole,
        string? idempotencyKey = null,
        CancellationToken ct = default)
    {
        var endpoint = $"PUT:/api/shipments/{shipmentId}/instructions/{instructionId}";
        var cached = await _idempotency.GetCachedResponseAsync<UpdateInstructionRequest, InstructionResponse>(
            idempotencyKey, actorUserId, endpoint, request, ct);
        if (cached is not null)
            return cached;

        var shipment = await _db.Shipments.FirstOrDefaultAsync(s => s.Id == shipmentId, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        ShipmentService.EnsureParticipantWriteAccess(shipment, actorUserId, actorRole);

        if (ShipmentService.IsTerminalOrLocked(shipment.Status))
            throw new ServiceException(StatusCodes.Status409Conflict,
                $"Cannot update delivery instructions when shipment is '{shipment.Status}'.");

        var instruction = await _db.DeliveryInstructions
            .FirstOrDefaultAsync(i => i.Id == instructionId && i.ShipmentId == shipmentId, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Delivery instruction not found.");

        if (instruction.Status == InstructionStatus.Completed)
            throw new ServiceException(StatusCodes.Status409Conflict, "Completed instruction cannot be modified.");

        if (request.InstructionType.HasValue) instruction.InstructionType = request.InstructionType.Value;
        if (request.DropOffPlace is not null) instruction.DropOffPlace = request.DropOffPlace.Trim();
        if (request.GateOrAccessCode is not null) instruction.GateOrAccessCode = request.GateOrAccessCode.Trim();
        if (request.Floor is not null) instruction.Floor = request.Floor.Trim();
        if (request.Door is not null) instruction.Door = request.Door.Trim();
        if (request.InstructionText is not null) instruction.InstructionText = request.InstructionText.Trim();
        if (request.PhotoUrl is not null) instruction.PhotoUrl = request.PhotoUrl.Trim();
        if (request.AudioUrl is not null) instruction.AudioUrl = request.AudioUrl.Trim();
        if (request.VideoUrl is not null) instruction.VideoUrl = request.VideoUrl.Trim();

        var now = DateTime.UtcNow;
        instruction.Status = InstructionStatus.Pending;
        instruction.UpdatedAt = now;

        StageOutboxEvent(instruction, now);

        var response = ShipmentMapper.ToResponse(instruction);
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

    private void StageOutboxEvent(DeliveryInstruction instruction, DateTime occurredAt)
    {
        var evt = new ShipmentInstructionUpdated
        {
            EventId = Guid.NewGuid(),
            OccurredAt = occurredAt,
            ShipmentId = instruction.ShipmentId,
            InstructionId = instruction.Id,
            State = instruction.Status.ToString()
        };

        _db.OutboxMessages.Add(new OutboxMessage
        {
            EventType = nameof(ShipmentInstructionUpdated),
            Payload = JsonSerializer.Serialize(evt),
            OccurredAt = occurredAt
        });
    }

    public async Task<CreateInstructionPhotoUploadUrlResponse> CreatePhotoUploadUrlAsync(
        Guid shipmentId,
        CreateInstructionPhotoUploadUrlRequest request,
        Guid actorUserId,
        string actorRole,
        CancellationToken ct = default)
        => await CreateMediaUploadUrlAsync(shipmentId, request, actorUserId, actorRole, false, ct);

    public async Task<CreateInstructionAudioUploadUrlResponse> CreateAudioUploadUrlAsync(
        Guid shipmentId, CreateInstructionAudioUploadUrlRequest request, Guid actorUserId, string actorRole,
        CancellationToken ct = default)
    {
        var ticket = await CreateMediaUploadUrlAsync(shipmentId, request, actorUserId, actorRole, true, ct);
        return new CreateInstructionAudioUploadUrlResponse
        {
            UploadUrl = ticket.UploadUrl, HttpMethod = ticket.HttpMethod, FormFields = ticket.FormFields,
            ExpiresAt = ticket.ExpiresAt, AudioUrl = ticket.PhotoUrl
        };
    }

    private async Task<CreateInstructionPhotoUploadUrlResponse> CreateMediaUploadUrlAsync(
        Guid shipmentId, CreateInstructionPhotoUploadUrlRequest request, Guid actorUserId, string actorRole,
        bool audio, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(_photoStorage.CloudName)
            || string.IsNullOrWhiteSpace(_photoStorage.ApiKey)
            || string.IsNullOrWhiteSpace(_photoStorage.ApiSecret))
        {
            throw new ServiceException(
                StatusCodes.Status503ServiceUnavailable,
                "Instruction media storage is not configured.");
        }

        var shipment = await _db.Shipments.FirstOrDefaultAsync(s => s.Id == shipmentId, ct)
            ?? throw new ServiceException(StatusCodes.Status404NotFound, "Shipment not found.");

        ShipmentService.EnsureParticipantWriteAccess(shipment, actorUserId, actorRole);

        if (ShipmentService.IsTerminalOrLocked(shipment.Status))
            throw new ServiceException(StatusCodes.Status409Conflict,
                $"Cannot upload instruction media when shipment is '{shipment.Status}'.");

        var mediaType = request.MediaType.Split(';')[0].Trim().ToLowerInvariant();
        var audioFormat = mediaType switch
        {
            "audio/webm" => "webm", "audio/mp4" => "m4a", "audio/ogg" => "ogg", _ => null
        };
        if (audio ? audioFormat is null : !AllowedImageMediaTypes.Contains(mediaType))
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                audio ? "Record audio as WebM, MP4, or Ogg." : "Only image media types are permitted.");
        }

        var rawFileName = Path.GetFileName(request.FileName.Trim());
        var publicIdSegment = Path.GetFileNameWithoutExtension(rawFileName);
        if (string.IsNullOrWhiteSpace(publicIdSegment))
            publicIdSegment = "dropoff-spot";

        var folder = _photoStorage.Folder.Trim('/');
        var objectKey = string.IsNullOrEmpty(folder)
            ? $"shipments/{shipmentId:D}/{Guid.NewGuid():D}-{publicIdSegment}"
            : $"{folder}/shipments/{shipmentId:D}/{Guid.NewGuid():D}-{publicIdSegment}";

        var now = DateTime.UtcNow;
        var expiresAt = now.AddMinutes(_photoStorage.UploadUrlExpiryMinutes);
        var timestamp = new DateTimeOffset(now).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);

        var signedParams = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["overwrite"] = "false",
            ["public_id"] = objectKey,
            ["timestamp"] = timestamp
        };

        var allowedFormat = audio ? audioFormat! : Path.GetExtension(rawFileName).TrimStart('.').ToLowerInvariant();
        if (allowedFormat.Length > 0 && allowedFormat.All(char.IsAsciiLetterOrDigit))
            signedParams["allowed_formats"] = allowedFormat;

        var payloadToSign = string.Join("&", signedParams.Select(kvp => $"{kvp.Key}={kvp.Value}")) + _photoStorage.ApiSecret;
        var signature = Convert.ToHexStringLower(SHA1.HashData(Encoding.UTF8.GetBytes(payloadToSign)));

        var cloudName = Uri.EscapeDataString(_photoStorage.CloudName);
        // Cloudinary stores audio under its video resource type.
        var resourceType = audio ? "video" : "image";
        var uploadUrl = $"https://api.cloudinary.com/v1_1/{cloudName}/{resourceType}/upload";
        var formatSuffix = string.IsNullOrEmpty(allowedFormat) ? string.Empty : $".{allowedFormat}";
        var photoUrl = $"https://res.cloudinary.com/{cloudName}/{resourceType}/upload/{objectKey}{formatSuffix}";

        return new CreateInstructionPhotoUploadUrlResponse
        {
            UploadUrl = uploadUrl,
            HttpMethod = "POST",
            FormFields = new Dictionary<string, string>(signedParams)
            {
                ["api_key"] = _photoStorage.ApiKey,
                ["signature"] = signature
            },
            ExpiresAt = expiresAt,
            PhotoUrl = photoUrl
        };
    }
}
