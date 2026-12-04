using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Services.Interfaces;

namespace DeliveryAttemptService.Services.Implementations;

/// <summary>
/// Verifies shipment ownership for customers by forwarding the caller's JWT to ShipmentManagementService.
/// </summary>
public sealed class ShipmentOwnershipVerifier : IShipmentOwnershipVerifier
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly ILogger<ShipmentOwnershipVerifier> _logger;

    public ShipmentOwnershipVerifier(
        HttpClient httpClient,
        IConfiguration configuration,
        IHttpContextAccessor httpContextAccessor,
        ILogger<ShipmentOwnershipVerifier> logger)
    {
        _httpClient = httpClient;
        _configuration = configuration;
        _httpContextAccessor = httpContextAccessor;
        _logger = logger;
    }

    public async Task EnsureCustomerOwnsShipmentAsync(
        Guid shipmentId,
        Guid customerId,
        CancellationToken ct = default)
    {
        var baseUrl = _configuration["ShipmentService:BaseUrl"];
        if (string.IsNullOrWhiteSpace(baseUrl)
            || !Uri.TryCreate(
                $"{baseUrl.TrimEnd('/')}/api/shipments/{shipmentId:D}",
                UriKind.Absolute,
                out var endpoint)
            || endpoint.Scheme is not ("http" or "https"))
        {
            _logger.LogError(
                "ShipmentManagementService BaseUrl is missing or invalid while verifying ownership for shipment {ShipmentId}",
                shipmentId);
            throw new ServiceException(
                StatusCodes.Status503ServiceUnavailable,
                "Shipment ownership verification service is not configured.");
        }

        var accessToken = ExtractBearerToken();
        if (string.IsNullOrWhiteSpace(accessToken))
        {
            _logger.LogWarning(
                "Missing bearer token when verifying shipment {ShipmentId} ownership for customer {CustomerId}",
                shipmentId,
                customerId);
            throw new ServiceException(
                StatusCodes.Status401Unauthorized,
                "Authorization token is required to verify shipment ownership.");
        }

        var sw = Stopwatch.StartNew();
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

            using var response = await _httpClient.SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                ct);

            sw.Stop();

            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                _logger.LogInformation(
                    "Downstream {ServiceName} returned 404 NotFound for shipment {ShipmentId} in {ElapsedMs}ms",
                    "ShipmentManagementService",
                    shipmentId,
                    sw.ElapsedMilliseconds);
                throw new ServiceException(
                    StatusCodes.Status404NotFound,
                    "Shipment not found.");
            }

            if (response.StatusCode == HttpStatusCode.Forbidden)
            {
                _logger.LogWarning(
                    "Downstream {ServiceName} denied access (403 Forbidden) for shipment {ShipmentId}, customer {CustomerId} in {ElapsedMs}ms",
                    "ShipmentManagementService",
                    shipmentId,
                    customerId,
                    sw.ElapsedMilliseconds);
                throw new ServiceException(
                    StatusCodes.Status403Forbidden,
                    "You do not have access to this shipment.");
            }

            if (response.StatusCode == HttpStatusCode.Unauthorized)
            {
                _logger.LogWarning(
                    "Downstream {ServiceName} returned 401 Unauthorized for shipment {ShipmentId} in {ElapsedMs}ms",
                    "ShipmentManagementService",
                    shipmentId,
                    sw.ElapsedMilliseconds);
                throw new ServiceException(
                    StatusCodes.Status401Unauthorized,
                    "Unable to authorize shipment ownership request.");
            }

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "Downstream {ServiceName} returned HTTP {StatusCode} while verifying shipment {ShipmentId} in {ElapsedMs}ms",
                    "ShipmentManagementService",
                    (int)response.StatusCode,
                    shipmentId,
                    sw.ElapsedMilliseconds);
                throw new ServiceException(
                    StatusCodes.Status503ServiceUnavailable,
                    "Unable to verify shipment ownership at this time.");
            }

            var content = await response.Content.ReadAsStringAsync(ct);
            ShipmentOwnershipDto? shipment;
            try
            {
                shipment = JsonSerializer.Deserialize<ShipmentOwnershipDto>(content, JsonOptions);
            }
            catch (JsonException ex)
            {
                _logger.LogWarning(
                    ex,
                    "Invalid JSON received from {ServiceName} for shipment {ShipmentId}",
                    "ShipmentManagementService",
                    shipmentId);
                throw new ServiceException(
                    StatusCodes.Status503ServiceUnavailable,
                    "Unable to verify shipment ownership at this time.");
            }

            if (shipment is null || shipment.Id != shipmentId || (shipment.CustomerId != customerId && shipment.ReceiverId != customerId))
            {
                _logger.LogWarning(
                    "Ownership mismatch from {ServiceName}: requested shipment {ShipmentId} for customer {CustomerId}",
                    "ShipmentManagementService",
                    shipmentId,
                    customerId);
                throw new ServiceException(
                    StatusCodes.Status403Forbidden,
                    "You do not have access to this shipment.");
            }

            _logger.LogDebug(
                "Verified customer {CustomerId} owns shipment {ShipmentId} via {ServiceName} in {ElapsedMs}ms",
                customerId,
                shipmentId,
                "ShipmentManagementService",
                sw.ElapsedMilliseconds);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (OperationCanceledException ex)
        {
            sw.Stop();
            _logger.LogWarning(
                ex,
                "Timeout calling {ServiceName} to verify shipment {ShipmentId} after {ElapsedMs}ms",
                "ShipmentManagementService",
                shipmentId,
                sw.ElapsedMilliseconds);
            throw new ServiceException(
                StatusCodes.Status503ServiceUnavailable,
                "Unable to verify shipment ownership at this time.");
        }
        catch (HttpRequestException ex)
        {
            sw.Stop();
            _logger.LogWarning(
                ex,
                "Network error calling {ServiceName} to verify shipment {ShipmentId} after {ElapsedMs}ms",
                "ShipmentManagementService",
                shipmentId,
                sw.ElapsedMilliseconds);
            throw new ServiceException(
                StatusCodes.Status503ServiceUnavailable,
                "Unable to verify shipment ownership at this time.");
        }
    }

    private string? ExtractBearerToken()
    {
        var rawHeader = _httpContextAccessor.HttpContext?.Request.Headers.Authorization.ToString();
        if (string.IsNullOrWhiteSpace(rawHeader))
        {
            return null;
        }

        return AuthenticationHeaderValue.TryParse(rawHeader, out var parsed)
            && string.Equals(parsed.Scheme, "Bearer", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(parsed.Parameter)
            ? parsed.Parameter
            : null;
    }

    private sealed class ShipmentOwnershipDto
    {
        public Guid Id { get; set; }
        public Guid CustomerId { get; set; }
        public Guid? ReceiverId { get; set; }
    }
}
