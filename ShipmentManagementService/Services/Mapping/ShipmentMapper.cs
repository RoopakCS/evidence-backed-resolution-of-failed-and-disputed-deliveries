using ShipmentManagementService.DTOs.Responses;
using ShipmentManagementService.Models;

namespace ShipmentManagementService.Services.Mapping;

internal static class ShipmentMapper
{
    public static ShipmentResponse ToResponse(
        Shipment s,
        bool includeInstructions = false,
        Guid? actorUserId = null,
        string? actorRole = null)
    {
        var callerRole = ResolveCallerRole(s, actorUserId, actorRole);
        var canViewShareToken = callerRole is "Sender" or "Staff";

        return new()
        {
            Id = s.Id,
            RequireRecipientSignature = s.RequireRecipientSignature,
            RequireRecipientIdVerification = s.RequireRecipientIdVerification,
            AllowAlternateRecipient = s.AllowAlternateRecipient,
            TrackingNumber = s.TrackingNumber,
            CustomerId = s.CustomerId,
            ReceiverId = s.ReceiverId,
            IsReceiverClaimed = s.ReceiverId.HasValue,
            ReceiverClaimedAt = s.ReceiverClaimedAt,
            ShareToken = canViewShareToken ? s.ShareToken : null,
            CallerRole = callerRole,
            RecipientName = s.RecipientName,
            RecipientPhone = s.RecipientPhone,
            AddressLine1 = s.AddressLine1,
            AddressLine2 = s.AddressLine2,
            City = s.City,
            State = s.State,
            PostalCode = s.PostalCode,
            Country = s.Country,
            Latitude = s.Latitude,
            Longitude = s.Longitude,
            Status = s.Status,
            ExpectedDeliveryDate = s.ExpectedDeliveryDate,
            CreatedAt = s.CreatedAt,
            UpdatedAt = s.UpdatedAt,
            Instructions = includeInstructions
                ? s.Instructions.Select(ToResponse).ToList()
                : new List<InstructionResponse>()
        };
    }

    public static ShipmentSummaryResponse ToSummaryResponse(
        Shipment s,
        Guid? actorUserId = null,
        string? actorRole = null) => new()
    {
        Id = s.Id,
        TrackingNumber = s.TrackingNumber,
        CustomerId = s.CustomerId,
        ReceiverId = s.ReceiverId,
        IsReceiverClaimed = s.ReceiverId.HasValue,
        CallerRole = ResolveCallerRole(s, actorUserId, actorRole),
        RecipientName = s.RecipientName,
        City = s.City,
        State = s.State,
        PostalCode = s.PostalCode,
        Country = s.Country,
        Status = s.Status,
        ExpectedDeliveryDate = s.ExpectedDeliveryDate,
        CreatedAt = s.CreatedAt
    };

    public static PublicSharePreviewResponse ToPublicSharePreviewResponse(Shipment s)
    {
        var history = s.StatusHistory
            .OrderByDescending(h => h.OccurredAt)
            .ToList();

        var statusUpdatedAt = history.FirstOrDefault()?.OccurredAt ?? s.UpdatedAt;
        var statusAge = DateTime.UtcNow - statusUpdatedAt;
        if (statusAge < TimeSpan.Zero)
            statusAge = TimeSpan.Zero;

        return new PublicSharePreviewResponse
        {
            TrackingNumber = s.TrackingNumber,
            Status = s.Status,
            StatusUpdatedAt = statusUpdatedAt,
            StatusAge = statusAge,
            ExpectedDeliveryDate = s.ExpectedDeliveryDate,
            City = s.City,
            State = s.State,
            Country = s.Country,
            IsClaimed = s.ReceiverId.HasValue,
            History = history.Select(ToResponse).ToList()
        };
    }

    public static ShareLinkResponse ToShareLinkResponse(Shipment s) => new()
    {
        ShipmentId = s.Id,
        ShareToken = s.ShareToken,
        ShareTokenCreatedAt = s.ShareTokenCreatedAt,
        IsReceiverClaimed = s.ReceiverId.HasValue
    };

    private static string ResolveCallerRole(Shipment s, Guid? actorUserId, string? actorRole)
    {
        if (string.Equals(actorRole, "SupportAgent", StringComparison.OrdinalIgnoreCase)
            || string.Equals(actorRole, "Administrator", StringComparison.OrdinalIgnoreCase))
            return "Staff";

        if (string.Equals(actorRole, "Driver", StringComparison.OrdinalIgnoreCase))
            return "Driver";

        if (actorUserId.HasValue)
        {
            if (s.CustomerId == actorUserId.Value)
                return "Sender";
            if (s.ReceiverId == actorUserId.Value)
                return "Receiver";
        }

        return "Customer";
    }

    public static PublicTrackingResponse ToPublicTrackingResponse(Shipment s)
    {
        var history = s.StatusHistory
            .OrderByDescending(h => h.OccurredAt)
            .ToList();

        var statusUpdatedAt = history.FirstOrDefault()?.OccurredAt ?? s.UpdatedAt;
        var statusAge = DateTime.UtcNow - statusUpdatedAt;
        if (statusAge < TimeSpan.Zero)
            statusAge = TimeSpan.Zero;

        return new PublicTrackingResponse
        {
            TrackingNumber = s.TrackingNumber,
            Status = s.Status,
            StatusUpdatedAt = statusUpdatedAt,
            StatusAge = statusAge,
            ExpectedDeliveryDate = s.ExpectedDeliveryDate,
            City = s.City,
            State = s.State,
            Country = s.Country,
            History = history.Select(ToResponse).ToList()
        };
    }

    public static ShipmentStatusHistoryResponse ToResponse(ShipmentStatusHistory h) => new()
    {
        Id = h.Id,
        Status = h.Status,
        Note = h.Note,
        Location = h.Location,
        OccurredAt = h.OccurredAt
    };

    public static InstructionResponse ToResponse(DeliveryInstruction i) => new()
    {
        Id = i.Id,
        ShipmentId = i.ShipmentId,
        Type = i.InstructionType,
        DropOffPlace = i.DropOffPlace,
        GateOrAccessCode = i.GateOrAccessCode,
        Floor = i.Floor,
        Door = i.Door,
        Text = i.InstructionText,
        PhotoUrl = i.PhotoUrl,
        AudioUrl = i.AudioUrl,
        VideoUrl = i.VideoUrl,
        Status = i.Status,
        CreatedAt = i.CreatedAt,
        UpdatedAt = i.UpdatedAt
    };

    public static RescheduleResponse ToResponse(RescheduleRequest r) => new()
    {
        RequestId = r.Id,
        ShipmentId = r.ShipmentId,
        RequestedDeliveryDate = r.RequestedDeliveryDate,
        Reason = r.Reason,
        Status = r.Status,
        RequestedAt = r.RequestedAt,
        ProcessedAt = r.ProcessedAt,
        ProcessedByUserId = r.ProcessedByUserId
    };

    public static ReturnResponse ToResponse(Return r) => new()
    {
        ReturnId = r.Id,
        ShipmentId = r.ShipmentId,
        ReturnReason = r.ReturnReason,
        ReturnStatus = r.Status,
        InitiatedAt = r.InitiatedAt,
        CompletedAt = r.CompletedAt,
        UpdatedAt = r.UpdatedAt
    };
}
