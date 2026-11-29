using System.Text.Json;

namespace ChatbotService.Tools.DeliveryAttemptTools;

public sealed class GetDeliveryInstructionsTool : DeliveryAttemptToolBase
{
    private static readonly JsonSerializerOptions ApiJsonOptions = new(JsonSerializerDefaults.Web);
    private readonly ILogger<GetDeliveryInstructionsTool> _logger;

    public GetDeliveryInstructionsTool(
        HttpClient httpClient,
        IConfiguration configuration,
        ILogger<GetDeliveryInstructionsTool> logger)
        : base(httpClient, configuration, logger)
    {
        _logger = logger;
    }

    public override string Name => "get_delivery_instructions";

    public override string Description =>
        "Retrieve recorded driver decisions (Accepted or Declined, decision timestamps, and reasons) for delivery instructions on a shipment belonging to the authenticated customer. Requires the internal shipmentId (UUID) from get_my_shipments, not the tracking number. An Accepted decision does not guarantee the instruction was carried out.";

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
            $"api/driver/instructions/shipment/{shipmentId:D}/decisions",
            accessToken,
            cancellationToken);

        if (apiResult.ErrorCode is not null)
        {
            return CreateErrorResult(apiResult.ErrorCode, apiResult.ErrorMessage!);
        }

        List<InstructionDecisionApiResponse>? decisions;
        try
        {
            decisions = JsonSerializer.Deserialize<List<InstructionDecisionApiResponse>>(
                apiResult.Content!,
                ApiJsonOptions);
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(
                ex,
                "Failed to deserialize instruction decisions for shipment {ShipmentId}",
                shipmentId);

            return CreateErrorResult(
                "invalid_response",
                "The delivery-attempt service returned data in an unsupported format.");
        }

        if (decisions is null || decisions.Any(decision =>
                decision is null
                || decision.Decision.ValueKind is not (JsonValueKind.String or JsonValueKind.Number)))
        {
            _logger.LogWarning(
                "Instruction decision payload validation failed for shipment {ShipmentId}",
                shipmentId);

            return CreateErrorResult(
                "invalid_response",
                "The delivery-attempt service returned data in an unsupported format.");
        }

        if (decisions.Count == 0)
        {
            return JsonSerializer.Serialize(new
            {
                instructionDecisionCount = 0,
                decisions = Array.Empty<object>(),
                message = "No instruction decisions have been recorded for this shipment."
            });
        }

        var orderedDecisions = decisions
            .Select((decision, originalIndex) => new
            {
                Decision = decision!,
                Timestamp = GetDecisionTimestamp(decision!),
                OriginalIndex = originalIndex
            })
            .OrderBy(item => item.Timestamp is null)
            .ThenBy(item => item.Timestamp)
            .ThenBy(item => item.Decision.CreatedAt)
            .ThenBy(item => item.OriginalIndex)
            .ToList();

        return JsonSerializer.Serialize(new
        {
            instructionDecisionCount = orderedDecisions.Count,
            decisions = orderedDecisions.Select(item => new
            {
                decision = GetEnumValue(item.Decision.Decision),
                reason = item.Decision.Reason,
                timestamp = item.Timestamp
            }),
            note = "Accepted means the driver accepted the instruction; it does not confirm that the instruction was carried out."
        });
    }

    private static DateTime? GetDecisionTimestamp(InstructionDecisionApiResponse decision)
    {
        if (decision.DecidedAt is { } decidedAt && decidedAt != default)
        {
            return decidedAt;
        }

        return decision.CreatedAt is { } createdAt && createdAt != default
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

    private sealed class InstructionDecisionApiResponse
    {
        public JsonElement Decision { get; set; }

        public string? Reason { get; set; }

        public DateTime? DecidedAt { get; set; }

        public DateTime? CreatedAt { get; set; }
    }
}
