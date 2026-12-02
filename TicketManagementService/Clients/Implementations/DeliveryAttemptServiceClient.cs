using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Options;
using TicketManagementService.Clients.Interfaces;
using TicketManagementService.Configuration;

namespace TicketManagementService.Clients.Implementations;

public class DeliveryAttemptServiceClient : IDeliveryAttemptServiceClient
{
    private readonly HttpClient _httpClient;
    private readonly ServiceUrlsSettings _urls;
    private readonly ILogger<DeliveryAttemptServiceClient> _logger;

    public DeliveryAttemptServiceClient(
        HttpClient httpClient,
        IOptions<ServiceUrlsSettings> urls,
        ILogger<DeliveryAttemptServiceClient> logger)
    {
        _httpClient = httpClient;
        _urls = urls.Value;
        _logger = logger;
    }

    public async Task<AttemptContextDto?> GetAttemptContextAsync(
        Guid attemptId,
        Guid shipmentId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(_urls.DeliveryAttemptService))
        {
            _logger.LogDebug("ServiceUrls:DeliveryAttemptService is not configured; returning default attempt context.");
            return null;
        }

        var baseUrl = _urls.DeliveryAttemptService.TrimEnd('/');
        var requestUri = $"{baseUrl}/api/v1/delivery-attempts/{attemptId}";

        using var response = await _httpClient.GetAsync(requestUri, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }

        response.EnsureSuccessStatusCode();

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        var root = doc.RootElement;

        Guid? driverId = root.TryGetProperty("driverId", out var driverProp) && driverProp.TryGetGuid(out var parsedDriver)
            ? parsedDriver
            : null;

        var attemptCount = root.TryGetProperty("attemptCount", out var countProp) && countProp.TryGetInt32(out var parsedCount)
            ? Math.Max(1, parsedCount)
            : 1;

        var evidenceIds = new List<Guid>();
        if (root.TryGetProperty("evidence", out var evidenceProp) && evidenceProp.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in evidenceProp.EnumerateArray())
            {
                if (item.TryGetProperty("evidenceId", out var idProp) && idProp.TryGetGuid(out var eid))
                {
                    evidenceIds.Add(eid);
                }
                else if (item.TryGetProperty("id", out var altIdProp) && altIdProp.TryGetGuid(out var altEid))
                {
                    evidenceIds.Add(altEid);
                }
            }
        }

        return new AttemptContextDto(driverId, attemptCount, evidenceIds);
    }

    public async Task<bool> ValidateEvidenceOwnershipAsync(
        Guid evidenceId,
        Guid shipmentId,
        Guid? deliveryAttemptId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(_urls.DeliveryAttemptService))
        {
            _logger.LogDebug("ServiceUrls:DeliveryAttemptService is not configured; skipping remote evidence validation for {EvidenceId}.", evidenceId);
            return true;
        }

        var baseUrl = _urls.DeliveryAttemptService.TrimEnd('/');
        var requestUri = $"{baseUrl}/api/v1/evidence/{evidenceId}";

        using var response = await _httpClient.GetAsync(requestUri, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            return false;
        }

        response.EnsureSuccessStatusCode();

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        var root = doc.RootElement;

        if (root.TryGetProperty("shipmentId", out var shipProp) &&
            shipProp.TryGetGuid(out var evShipmentId) &&
            evShipmentId != shipmentId)
        {
            return false;
        }

        if (deliveryAttemptId.HasValue &&
            root.TryGetProperty("attemptId", out var attemptProp) &&
            attemptProp.TryGetGuid(out var evAttemptId) &&
            evAttemptId != deliveryAttemptId.Value)
        {
            return false;
        }

        return true;
    }
}
