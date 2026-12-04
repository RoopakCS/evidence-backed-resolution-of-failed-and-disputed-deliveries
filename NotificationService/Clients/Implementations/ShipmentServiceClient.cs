using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Options;
using NotificationService.Clients.Interfaces;
using NotificationService.Configuration;

namespace NotificationService.Clients.Implementations;

public class ShipmentServiceClient : IShipmentServiceClient
{
    private readonly HttpClient _httpClient;
    private readonly ServiceUrlsSettings _urls;
    private readonly ILogger<ShipmentServiceClient> _logger;

    public ShipmentServiceClient(
        HttpClient httpClient,
        IOptions<ServiceUrlsSettings> urls,
        ILogger<ShipmentServiceClient> logger)
    {
        _httpClient = httpClient;
        _urls = urls.Value;
        _logger = logger;
    }

    public async Task<Guid?> GetCustomerIdByShipmentAsync(
        Guid shipmentId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(_urls.ShipmentManagementService))
        {
            _logger.LogWarning(
                "ServiceUrls:ShipmentManagementService is not configured; cannot resolve CustomerId for shipment {ShipmentId}.",
                shipmentId);
            return null;
        }

        var requestUri = $"{_urls.ShipmentManagementService.TrimEnd('/')}/api/internal/notification-recipients/{shipmentId}";
        using var response = await _httpClient.GetAsync(requestUri, cancellationToken);

        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            _logger.LogWarning("Shipment {ShipmentId} was not found in ShipmentManagementService.", shipmentId);
            return null;
        }

        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning(
                "ShipmentManagementService returned {StatusCode} for shipment {ShipmentId}.",
                response.StatusCode, shipmentId);
            return null;
        }

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);

        if (doc.RootElement.TryGetProperty("customerId", out var prop) && prop.TryGetGuid(out var customerId))
        {
            return customerId;
        }

        return null;
    }
}
