using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using ShipmentManagementService.Exceptions;
using ShipmentManagementService.Services.Interfaces;

namespace ShipmentManagementService.Services.Implementations;

/// <summary>
/// Calls IdentityService to verify that a target customer account exists, is active, and has the Customer role.
/// </summary>
public sealed class IdentityClient : IIdentityClient
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly ILogger<IdentityClient> _logger;

    public IdentityClient(
        HttpClient httpClient,
        IConfiguration configuration,
        IHttpContextAccessor httpContextAccessor,
        ILogger<IdentityClient> logger)
    {
        _httpClient = httpClient;
        _configuration = configuration;
        _httpContextAccessor = httpContextAccessor;
        _logger = logger;
    }

    public async Task EnsureCustomerExistsAndActiveAsync(Guid customerId, CancellationToken ct = default)
    {
        var baseUrl = _configuration["IdentityService:BaseUrl"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl)
            || !Uri.TryCreate(baseUrl, UriKind.Absolute, out var baseUri)
            || baseUri.Scheme is not ("http" or "https"))
        {
            _logger.LogDebug(
                "IdentityService:BaseUrl is not configured; skipping remote customer validation for {CustomerId}.",
                customerId);
            return;
        }

        var accessToken = ExtractBearerToken();
        if (string.IsNullOrWhiteSpace(accessToken))
        {
            throw new ServiceException(
                StatusCodes.Status401Unauthorized,
                "Authorization token is required to verify customer identity.");
        }

        var url = $"{baseUrl}/api/users/{customerId:D}";
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

            using var response = await _httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);

            if (response.StatusCode == HttpStatusCode.NotFound)
                throw new ServiceException(StatusCodes.Status404NotFound, "Customer user not found.");

            if (response.StatusCode == HttpStatusCode.Unauthorized)
                throw new ServiceException(StatusCodes.Status401Unauthorized, "Unable to authorize customer verification request.");

            if (response.StatusCode == HttpStatusCode.Forbidden)
            {
                _logger.LogDebug(
                    "Caller does not have permission to query IdentityService /api/users/{CustomerId}; skipping remote check.",
                    customerId);
                return;
            }

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("IdentityService returned HTTP {StatusCode} for {Url}", (int)response.StatusCode, url);
                throw new ServiceException(
                    StatusCodes.Status503ServiceUnavailable,
                    "Unable to verify customer status at this time.");
            }

            var content = await response.Content.ReadAsStringAsync(ct);
            var user = JsonSerializer.Deserialize<IdentityUserDto>(content, JsonOptions)
                ?? throw new ServiceException(
                    StatusCodes.Status503ServiceUnavailable,
                    "Unable to verify customer status at this time.");

            if (!string.Equals(user.Role, "Customer", StringComparison.OrdinalIgnoreCase))
            {
                throw new ServiceException(
                    StatusCodes.Status400BadRequest,
                    "Target user must have the Customer role.");
            }

            if (!user.IsActive)
            {
                throw new ServiceException(
                    StatusCodes.Status400BadRequest,
                    "Customer account is deactivated.");
            }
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
                "Unable to verify customer status at this time.");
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
}
