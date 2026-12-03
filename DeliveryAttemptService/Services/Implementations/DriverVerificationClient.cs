using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Services.Interfaces;

namespace DeliveryAttemptService.Services.Implementations;

/// <summary>
/// Verifies that an assigned driver exists, is active, has the Driver role, and is Verified in IdentityService.
/// </summary>
public sealed class DriverVerificationClient : IDriverVerificationClient
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly ILogger<DriverVerificationClient> _logger;

    public DriverVerificationClient(
        HttpClient httpClient,
        IConfiguration configuration,
        IHttpContextAccessor httpContextAccessor,
        ILogger<DriverVerificationClient> logger)
    {
        _httpClient = httpClient;
        _configuration = configuration;
        _httpContextAccessor = httpContextAccessor;
        _logger = logger;
    }

    public async Task EnsureDriverVerifiedAndActiveAsync(
        Guid driverId,
        CancellationToken ct = default)
    {
        var baseUrl = _configuration["IdentityService:BaseUrl"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl)
            || !Uri.TryCreate(baseUrl, UriKind.Absolute, out var baseUri)
            || baseUri.Scheme is not ("http" or "https"))
        {
            _logger.LogError(
                "IdentityService:BaseUrl is missing or invalid while verifying driver {DriverId}",
                driverId);
            throw new ServiceException(
                StatusCodes.Status503ServiceUnavailable,
                "Driver verification service is not configured.");
        }

        var accessToken = ExtractBearerToken();
        if (string.IsNullOrWhiteSpace(accessToken))
        {
            throw new ServiceException(
                StatusCodes.Status401Unauthorized,
                "Authorization token is required to verify driver status.");
        }

        var user = await GetJsonAsync<IdentityUserDto>(
            $"{baseUrl}/api/users/{driverId:D}",
            accessToken,
            notFoundStatusCode: StatusCodes.Status404NotFound,
            notFoundMessage: "Driver user not found.",
            ct);

        if (!string.Equals(user.Role, "Driver", StringComparison.OrdinalIgnoreCase))
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "Assigned user must have the Driver role.");
        }

        if (!user.IsActive)
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "Assigned driver account is deactivated.");
        }

        var profile = await GetJsonAsync<IdentityDriverProfileDto>(
            $"{baseUrl}/api/drivers/{driverId:D}",
            accessToken,
            notFoundStatusCode: StatusCodes.Status400BadRequest,
            notFoundMessage: "Driver profile has not been completed yet.",
            ct);

        if (!string.Equals(profile.VerificationStatus, "Verified", StringComparison.OrdinalIgnoreCase))
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "Driver must be verified before being assigned to a shipment.");
        }
    }

    private async Task<T> GetJsonAsync<T>(
        string url,
        string accessToken,
        int notFoundStatusCode,
        string notFoundMessage,
        CancellationToken ct)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

            using var response = await _httpClient.SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                ct);

            if (response.StatusCode == HttpStatusCode.NotFound)
                throw new ServiceException(notFoundStatusCode, notFoundMessage);

            if (response.StatusCode == HttpStatusCode.Unauthorized)
                throw new ServiceException(StatusCodes.Status401Unauthorized, "Unable to authorize driver verification request.");

            if (response.StatusCode == HttpStatusCode.Forbidden)
                throw new ServiceException(StatusCodes.Status403Forbidden, "You do not have permission to verify driver status.");

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "IdentityService returned HTTP {StatusCode} for {Url}",
                    (int)response.StatusCode,
                    url);
                throw new ServiceException(
                    StatusCodes.Status503ServiceUnavailable,
                    "Unable to verify driver status at this time.");
            }

            var content = await response.Content.ReadAsStringAsync(ct);
            return JsonSerializer.Deserialize<T>(content, JsonOptions)
                ?? throw new ServiceException(
                    StatusCodes.Status503ServiceUnavailable,
                    "Unable to verify driver status at this time.");
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or JsonException)
        {
            _logger.LogWarning(ex, "Error calling IdentityService at {Url}", url);
            throw new ServiceException(
                StatusCodes.Status503ServiceUnavailable,
                "Unable to verify driver status at this time.");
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

    private sealed class IdentityUserDto
    {
        public Guid Id { get; set; }
        public string Role { get; set; } = string.Empty;
        public bool IsActive { get; set; }
    }

    private sealed class IdentityDriverProfileDto
    {
        public Guid UserId { get; set; }
        public string VerificationStatus { get; set; } = string.Empty;
    }
}
