using System.Net.Http.Headers;
using System.Net.Http.Json;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.DTOs.Common;
using DeliveryAttemptService.Exceptions;

namespace DeliveryAttemptService.Services.Implementations;

public class ShipmentAssignmentSource(HttpClient http, IConfiguration configuration, IHttpContextAccessor context)
{
    public async Task<List<DriverInstructionSummaryDto>> GetInstructionsAsync(Guid shipmentId, CancellationToken ct)
    {
        var baseUrl = configuration["ShipmentService:BaseUrl"]?.TrimEnd('/');
        if (!Uri.TryCreate($"{baseUrl}/api/shipments/{shipmentId:D}/instructions", UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            throw new ServiceException(503, "Shipment service is not configured.");
        using var message = new HttpRequestMessage(HttpMethod.Get, uri);
        if (!AuthenticationHeaderValue.TryParse(context.HttpContext?.Request.Headers.Authorization, out var bearer))
            throw new ServiceException(401, "Driver authorization is required.");
        message.Headers.Authorization = bearer;
        using var response = await SendAsync(message, ct);
        if (!response.IsSuccessStatusCode)
            throw new ServiceException(503, "Unable to refresh delivery instructions.");
        var instructions = await response.Content.ReadFromJsonAsync<List<SourceInstruction>>(ct)
            ?? throw new ServiceException(502, "Shipment service returned no instructions.");
        return instructions.Select(i => new DriverInstructionSummaryDto
        {
            Id = i.Id, InstructionType = i.Type, InstructionText = i.Text ?? i.DropOffPlace ?? string.Empty,
            Status = i.Status, PhotoUrl = i.PhotoUrl, AudioUrl = i.AudioUrl, VideoUrl = i.VideoUrl
        }).ToList();
    }

    public virtual async Task<ShipmentSnapshot> GetAsync(CreateDriverAssignmentRequest request, CancellationToken ct, bool reassignment = false)
    {
        var baseUrl = configuration["ShipmentService:BaseUrl"]?.TrimEnd('/');
        if (!Uri.TryCreate($"{baseUrl}/api/shipments/{request.ShipmentId:D}", UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            throw new ServiceException(503, "Shipment service is not configured.");
        using var message = new HttpRequestMessage(HttpMethod.Get, uri);
        if (!AuthenticationHeaderValue.TryParse(context.HttpContext?.Request.Headers.Authorization, out var bearer))
            throw new ServiceException(401, "Administrator authorization is required.");
        message.Headers.Authorization = bearer;
        using var response = await SendAsync(message, ct);
        if (!response.IsSuccessStatusCode)
            throw new ServiceException(response.StatusCode == System.Net.HttpStatusCode.NotFound ? 404 : 503, "Unable to load shipment for assignment.");
        var shipment = await response.Content.ReadFromJsonAsync<ShipmentSnapshot>(ct)
            ?? throw new ServiceException(502, "Shipment service returned no shipment.");
        var eligible = shipment.Status is "Created" or "Pending" or "InTransit" or "OutForDelivery" or "Rescheduled";
        if (reassignment) eligible |= shipment.Status is "DeliveryFailed" or "AwaitingHubReturn" or "ReturnedToHub" or "AwaitingReassignment";
        if (shipment.Id != request.ShipmentId || !eligible)
            throw new ServiceException(409, "Shipment is not eligible for assignment. Failed deliveries must complete hub processing first.");
        shipment.DriverId = request.DriverId;
        shipment.ShipmentId = request.ShipmentId;
        shipment.ScheduledDate = request.ScheduledDate;
        shipment.IdempotencyKey = request.IdempotencyKey;
        shipment.Instructions = shipment.SourceInstructions.Select(i => new DriverInstructionSummaryDto
        { Id = i.Id, InstructionType = i.Type, InstructionText = i.Text ?? i.DropOffPlace ?? string.Empty, Status = i.Status,
            PhotoUrl = i.PhotoUrl, AudioUrl = i.AudioUrl, VideoUrl = i.VideoUrl }).ToList();
        return shipment;
    }

    private async Task<HttpResponseMessage> SendAsync(HttpRequestMessage message, CancellationToken ct)
    {
        try { return await http.SendAsync(message, ct); }
        catch (HttpRequestException) { throw new ServiceException(503, "Shipment service is unavailable; assignment was not created."); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { throw new ServiceException(503, "Shipment service timed out; assignment was not created."); }
    }

    public class ShipmentSnapshot : CreateDriverAssignmentRequest
    {
        public bool RequireRecipientSignature { get; set; }
        public bool RequireRecipientIdVerification { get; set; }
        public bool AllowAlternateRecipient { get; set; }
        public Guid Id { get; set; }
        public string Status { get; set; } = string.Empty;
        [System.Text.Json.Serialization.JsonPropertyName("instructions")]
        public List<SourceInstruction> SourceInstructions { get; set; } = [];
        [System.Text.Json.Serialization.JsonIgnore]
        public new List<DriverInstructionSummaryDto> Instructions { get => base.Instructions; set => base.Instructions = value; }
    }
    public class SourceInstruction
    {
        public Guid Id { get; set; }
        public string Type { get; set; } = string.Empty;
        public string? Text { get; set; }
        public string? DropOffPlace { get; set; }
        public string? PhotoUrl { get; set; }
        public string? AudioUrl { get; set; }
        public string? VideoUrl { get; set; }
        public string Status { get; set; } = string.Empty;
    }
}
