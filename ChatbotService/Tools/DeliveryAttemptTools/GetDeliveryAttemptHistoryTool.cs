using System.Text.Json;

namespace ChatbotService.Tools.DeliveryAttemptTools;

public sealed class GetDeliveryAttemptHistoryTool : DeliveryAttemptToolBase
{
    private static readonly JsonSerializerOptions ApiJsonOptions = new(JsonSerializerDefaults.Web);
    private readonly ILogger<GetDeliveryAttemptHistoryTool> _logger;

    public GetDeliveryAttemptHistoryTool(
        HttpClient httpClient,
        IConfiguration configuration,
        ILogger<GetDeliveryAttemptHistoryTool> logger)
        : base(httpClient, configuration, logger)
    {
        _logger = logger;
    }

    public override string Name => "get_delivery_attempt_history";

    public override string Description =>
        "Retrieve the chronological delivery attempt history (outcomes, failure reasons, timestamps, and sanitized driver notes) for a shipment belonging to the authenticated customer. Requires the internal shipmentId (UUID) from get_my_shipments, not the customer-facing tracking number.";

    public override async Task<string> ExecuteAsync(
        JsonElement arguments,
        Guid authenticatedUserId,
        string accessToken,
        CancellationToken cancellationToken = default)
    {
        if (!TryParseShipmentId(arguments, out var shipmentId, out var errorCode, out var errorMessage))
        {
            _logger.LogWarning(
                "Invalid arguments supplied to {ToolName} for customer {CustomerId}: {Message}",
                Name,
                authenticatedUserId,
                errorMessage);

            return CreateErrorResult(errorCode, errorMessage);
        }

        var apiResult = await GetApiResponseAsync(
            $"api/attempts/shipment/{shipmentId:D}",
            accessToken,
            cancellationToken);

        if (apiResult.ErrorCode is not null)
        {
            return CreateErrorResult(apiResult.ErrorCode, apiResult.ErrorMessage!);
        }

        List<AttemptApiResponse>? attempts;
        try
        {
            attempts = JsonSerializer.Deserialize<List<AttemptApiResponse>>(
                apiResult.Content!,
                ApiJsonOptions);
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(
                ex,
                "Failed to deserialize delivery attempt history for shipment {ShipmentId}",
                shipmentId);

            return CreateErrorResult(
                "invalid_response",
                "The delivery-attempt service returned data in an unsupported format.");
        }

        if (attempts is null || attempts.Any(attempt =>
                attempt is null
                || attempt.Result.ValueKind is not (JsonValueKind.String or JsonValueKind.Number)
                || attempt.FailureReason.ValueKind is not (
                    JsonValueKind.Undefined
                    or JsonValueKind.Null
                    or JsonValueKind.String
                    or JsonValueKind.Number)))
        {
            _logger.LogWarning(
                "Delivery attempt payload validation failed for shipment {ShipmentId}",
                shipmentId);

            return CreateErrorResult(
                "invalid_response",
                "The delivery-attempt service returned data in an unsupported format.");
        }

        if (attempts.Count == 0)
        {
            return JsonSerializer.Serialize(new
            {
                attemptCount = 0,
                attempts = Array.Empty<object>(),
                message = "No delivery attempts have been recorded for this shipment."
            });
        }

        var orderedAttempts = attempts
            .Select((attempt, originalIndex) => new
            {
                Attempt = attempt!,
                Timestamp = GetAttemptTimestamp(attempt!),
                OriginalIndex = originalIndex
            })
            .OrderBy(item => item.Timestamp is null)
            .ThenBy(item => item.Timestamp)
            .ThenBy(item => item.Attempt.CreatedAt)
            .ThenBy(item => item.OriginalIndex)
            .ToList();

        return JsonSerializer.Serialize(new
        {
            attemptCount = orderedAttempts.Count,
            attempts = orderedAttempts.Select((item, index) => new
            {
                attemptNumber = index + 1,
                result = GetEnumValue(item.Attempt.Result),
                failureReason = GetEnumValue(item.Attempt.FailureReason),
                timestamp = item.Timestamp,
                note = item.Attempt.AttemptNote
            })
        });
    }

    private static DateTime? GetAttemptTimestamp(AttemptApiResponse attempt)
    {
        if (attempt.CapturedAt is { } capturedAt && capturedAt != default)
        {
            return capturedAt;
        }

        if (attempt.ReceivedAt is { } receivedAt && receivedAt != default)
        {
            return receivedAt;
        }

        return attempt.CreatedAt is { } createdAt && createdAt != default
            ? createdAt
            : null;
    }

    private static string? GetEnumValue(JsonElement value)
    {
        return value.ValueKind switch
        {
            JsonValueKind.String => value.GetString(),
            JsonValueKind.Number => value.GetRawText(),
            _ => null
        };
    }

    private sealed class AttemptApiResponse
    {
        public JsonElement Result { get; set; }

        public JsonElement FailureReason { get; set; }

        public string? AttemptNote { get; set; }

        public DateTime? CapturedAt { get; set; }

        public DateTime? ReceivedAt { get; set; }

        public DateTime? CreatedAt { get; set; }
    }
}
