using System.Text.Json;
using ChatbotService.DTOs;

namespace ChatbotService.Tools.DeliveryAttemptTools;

public sealed class GetDeliveryEvidenceTool(
    HttpClient httpClient,
    IConfiguration configuration,
    ILogger<GetDeliveryEvidenceTool> logger)
    : DeliveryAttemptToolBase(httpClient, configuration, logger)
{
    // Request-local transport data: never include signed URLs in model messages or persistence.
    private readonly Dictionary<Guid, EvidenceAttachmentDto> _attachments = new();
    public IReadOnlyCollection<EvidenceAttachmentDto> Attachments => _attachments.Values;
    public void ClearAttachments() => _attachments.Clear();

    public override string Name => "get_delivery_evidence";
    public override string Description =>
        "Retrieve confirmed delivery evidence images for a shipment. Requires the internal shipmentId UUID from get_my_shipments. Image attachments are delivered separately; never invent image links.";

    public override async Task<string> ExecuteAsync(JsonElement arguments, Guid authenticatedUserId,
        string accessToken, CancellationToken cancellationToken = default)
    {
        if (!TryParseShipmentId(arguments, out var shipmentId, out var code, out var message))
            return CreateErrorResult(code, message);

        var attempts = await GetApiResponseAsync($"api/attempts/shipment/{shipmentId:D}", accessToken, cancellationToken);
        if (attempts.ErrorCode is not null)
            return CreateErrorResult(attempts.ErrorCode, attempts.ErrorMessage!);

        var attemptIds = new HashSet<Guid>();
        try
        {
            using var history = JsonDocument.Parse(attempts.Content!);
            if (history.RootElement.ValueKind != JsonValueKind.Array)
                return CreateErrorResult("invalid_response", "Delivery attempt history has an unsupported format.");

            foreach (var attempt in history.RootElement.EnumerateArray())
            {
                if (attempt.ValueKind != JsonValueKind.Object ||
                    !(attempt.TryGetProperty("id", out var id) || attempt.TryGetProperty("attemptId", out id)) ||
                    id.ValueKind != JsonValueKind.String || !id.TryGetGuid(out var attemptId) || attemptId == Guid.Empty)
                    return CreateErrorResult("invalid_response", "Delivery attempt history must include each attempt's UUID.");
                attemptIds.Add(attemptId);
            }

        }
        catch (JsonException)
        {
            return CreateErrorResult("invalid_response", "Delivery attempt history returned invalid JSON.");
        }
        return await FetchAttemptsAsync(attemptIds, accessToken, cancellationToken);
    }

    public async Task<IReadOnlyCollection<EvidenceAttachmentDto>> RefreshAttachmentsAsync(
        IEnumerable<EvidenceReference> references, string accessToken, CancellationToken cancellationToken)
    {
        var saved = references.Where(r => r.EvidenceId != Guid.Empty && r.AttemptId != Guid.Empty).ToHashSet();
        ClearAttachments();
        await FetchAttemptsAsync(saved.Select(r => r.AttemptId).Distinct(), accessToken, cancellationToken);
        return Attachments.Where(a => saved.Contains(new EvidenceReference(a.EvidenceId, a.AttemptId))).ToArray();
    }

    private async Task<string> FetchAttemptsAsync(IEnumerable<Guid> attemptIds, string accessToken, CancellationToken cancellationToken)
    {
        var images = new Dictionary<Guid, EvidenceAttachmentDto>();
        var unavailableAttempts = 0;
        try
        {
            foreach (var attemptId in attemptIds)
            {
                var result = await GetApiResponseAsync($"api/evidence/attempt/{attemptId:D}", accessToken, cancellationToken);
                if (result.ErrorCode is not null)
                {
                    unavailableAttempts++;
                    continue;
                }

                using var evidence = JsonDocument.Parse(result.Content!);
                if (evidence.RootElement.ValueKind != JsonValueKind.Array)
                    return CreateErrorResult("invalid_response", "Delivery evidence has an unsupported format.");

                // Contract: this endpoint returns confirmed evidence only. Explicit contradictory
                // confirmation fields are rejected, as are legacy records without a usable URL.
                foreach (var item in evidence.RootElement.EnumerateArray())
                {
                    if (item.ValueKind != JsonValueKind.Object ||
                        (item.TryGetProperty("isConfirmed", out var confirmed) && confirmed.ValueKind != JsonValueKind.True) ||
                        (item.TryGetProperty("status", out var status) &&
                            (status.ValueKind != JsonValueKind.String || !string.Equals(status.GetString(), "confirmed", StringComparison.OrdinalIgnoreCase))))
                        continue;
                    if (!TryGuid(item, "evidenceId", out var evidenceId) ||
                        !TryGuid(item, "attemptId", out var returnedAttemptId) || returnedAttemptId != attemptId ||
                        !item.TryGetProperty("mediaType", out var media) || media.ValueKind != JsonValueKind.String ||
                        media.GetString() is not { } mediaType ||
                        mediaType is not ("image/jpeg" or "image/png" or "image/webp" or "image/gif") ||
                        !item.TryGetProperty("downloadUrl", out var download) || download.ValueKind != JsonValueKind.String ||
                        !Uri.TryCreate(download.GetString(), UriKind.Absolute, out var url) ||
                        url.Scheme != Uri.UriSchemeHttps || !string.IsNullOrEmpty(url.UserInfo) ||
                        url.Host is not ("api.cloudinary.com" or "res.cloudinary.com"))
                        continue;

                    images[evidenceId] = new EvidenceAttachmentDto
                    {
                        EvidenceId = evidenceId, AttemptId = attemptId, MediaType = mediaType, Url = url.AbsoluteUri
                    };
                }
            }
        }
        catch (JsonException)
        {
            return CreateErrorResult("invalid_response", "Delivery evidence returned invalid JSON.");
        }

        foreach (var image in images.Values) _attachments[image.EvidenceId] = image;
        return JsonSerializer.Serialize(new
        {
            evidenceCount = images.Count,
            unavailableAttempts,
            evidence = images.Values.Select(image => new { image.EvidenceId, image.AttemptId, image.MediaType }),
            message = unavailableAttempts > 0 ? "Some delivery evidence could not be retrieved." : null
        });
    }

    private static bool TryGuid(JsonElement item, string name, out Guid value)
    {
        value = Guid.Empty;
        return item.TryGetProperty(name, out var property) && property.ValueKind == JsonValueKind.String &&
            property.TryGetGuid(out value) && value != Guid.Empty;
    }
}
