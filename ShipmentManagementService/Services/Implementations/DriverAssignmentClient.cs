using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using ShipmentManagementService.Exceptions;
using ShipmentManagementService.Services.Interfaces;

namespace ShipmentManagementService.Services.Implementations;

/// <summary>
/// Calls DeliveryAttemptService to verify which shipments are assigned to the authenticated driver.
/// </summary>
public sealed class DriverAssignmentClient : IDriverAssignmentClient
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly ILogger<DriverAssignmentClient> _logger;

    public DriverAssignmentClient(
        HttpClient httpClient,
        IConfiguration configuration,
        IHttpContextAccessor httpContextAccessor,
        ILogger<DriverAssignmentClient> logger)
    {
        _httpClient = httpClient;
        _configuration = configuration;
        _httpContextAccessor = httpContextAccessor;
        _logger = logger;
    }

    public async Task<IReadOnlySet<Guid>> GetAssignedShipmentIdsAsync(CancellationToken ct = default)
    {
        var baseUrl = _configuration["DeliveryAttemptService:BaseUrl"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl)
            || !Uri.TryCreate(baseUrl, UriKind.Absolute, out var baseUri)
            || baseUri.Scheme is not ("http" or "https"))
        {
            _logger.LogError("DeliveryAttemptService:BaseUrl is missing or invalid while scoping driver shipments.");
            throw new ServiceException(
                StatusCodes.Status503ServiceUnavailable,
                "Driver assignment verification service is not configured.");
        }

        var accessToken = ExtractBearerToken();
        if (string.IsNullOrWhiteSpace(accessToken))
        {
            throw new ServiceException(
                StatusCodes.Status401Unauthorized,
                "Authorization token is required to verify driver assignments.");
        }

        var url = $"{baseUrl}/api/driver/assignments?includeAllDates=true";
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

            using var response = await _httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);

            if (response.StatusCode == HttpStatusCode.Unauthorized)
                throw new ServiceException(StatusCodes.Status401Unauthorized, "Unable to authorize driver assignment lookup.");

            if (response.StatusCode == HttpStatusCode.Forbidden)
                throw new ServiceException(StatusCodes.Status403Forbidden, "You do not have permission to view driver assignments.");

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("DeliveryAttemptService returned HTTP {StatusCode} for {Url}", (int)response.StatusCode, url);
                throw new ServiceException(
                    StatusCodes.Status503ServiceUnavailable,
                    "Unable to verify driver assignments at this time.");
            }

            var content = await response.Content.ReadAsStringAsync(ct);
            var assignments = JsonSerializer.Deserialize<List<DriverAssignmentDto>>(content, JsonOptions)
                ?? new List<DriverAssignmentDto>();

            return assignments.Select(a => a.ShipmentId).ToHashSet();
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or JsonException)
        {
            _logger.LogWarning(ex, "Error calling DeliveryAttemptService at {Url}", url);
            throw new ServiceException(
                StatusCodes.Status503ServiceUnavailable,
                "Unable to verify driver assignments at this time.");
        }
    }

    public async Task<bool> IsAssignedToShipmentAsync(Guid shipmentId, CancellationToken ct = default)
    {
        var assigned = await GetAssignedShipmentIdsAsync(ct);
        return assigned.Contains(shipmentId);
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

    private sealed class DriverAssignmentDto
    {
        public Guid ShipmentId { get; set; }
    }
}
