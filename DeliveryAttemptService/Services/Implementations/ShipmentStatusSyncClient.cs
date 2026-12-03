using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using DeliveryAttemptService.Models.Enums;
using DeliveryAttemptService.Services.Interfaces;

namespace DeliveryAttemptService.Services.Implementations;

/// <summary>
/// Forwards attempt outcomes to ShipmentManagementService using the caller's bearer token.
/// Failures are logged and swallowed because the durable outbox event is already persisted.
/// </summary>
public sealed class ShipmentStatusSyncClient : IShipmentStatusSyncClient
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly ILogger<ShipmentStatusSyncClient> _logger;

    public ShipmentStatusSyncClient(
        HttpClient httpClient,
        IConfiguration configuration,
        IHttpContextAccessor httpContextAccessor,
        ILogger<ShipmentStatusSyncClient> logger)
    {
        _httpClient = httpClient;
        _configuration = configuration;
        _httpContextAccessor = httpContextAccessor;
        _logger = logger;
    }

    public async Task SyncAttemptOutcomeAsync(
        Guid shipmentId,
        Guid attemptId,
        AttemptResult result,
        FailureReason? failureReason,
        DateTime occurredAt,
        CancellationToken ct = default)
    {
        var baseUrl = _configuration["ShipmentService:BaseUrl"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl)
            || !Uri.TryCreate($"{baseUrl}/api/shipments/{shipmentId:D}/attempt-outcome", UriKind.Absolute, out var endpoint)
            || endpoint.Scheme is not ("http" or "https"))
        {
            return;
        }

        var accessToken = ExtractBearerToken();
        if (string.IsNullOrWhiteSpace(accessToken))
            return;

        try
        {
            var payload = JsonSerializer.Serialize(new
            {
                attemptId,
                result = result.ToString(),
                failureReason = failureReason?.ToString(),
                occurredAt
            }, JsonOptions);

            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint)
            {
                Content = new StringContent(payload, Encoding.UTF8, "application/json")
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

            using var response = await _httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "ShipmentManagementService returned HTTP {StatusCode} syncing attempt {AttemptId} for shipment {ShipmentId}",
                    (int)response.StatusCode,
                    attemptId,
                    shipmentId);
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException)
        {
            _logger.LogWarning(
                ex,
                "Failed to sync attempt {AttemptId} for shipment {ShipmentId} to ShipmentManagementService",
                attemptId,
                shipmentId);
        }
    }

    private string? ExtractBearerToken()
    {
        var rawHeader = _httpContextAccessor.HttpContext?.Request.Headers.Authorization.ToString();
        if (string.IsNullOrWhiteSpace(rawHeader))
            return null;

        return AuthenticationHeaderValue.TryParse(rawHeader, out var parsed)
            && string.Equals(parsed.Scheme, "Bearer", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(parsed.Parameter)
            ? parsed.Parameter
            : null;
    }
}
