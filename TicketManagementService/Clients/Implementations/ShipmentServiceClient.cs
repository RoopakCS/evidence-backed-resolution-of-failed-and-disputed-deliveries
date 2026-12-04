using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Options;
using TicketManagementService.Clients.Interfaces;
using TicketManagementService.Configuration;

namespace TicketManagementService.Clients.Implementations;

public class ShipmentServiceClient : IShipmentServiceClient
{
    private readonly IConfiguration _config;
    private readonly HttpClient _httpClient;
    private readonly ServiceUrlsSettings _urls;
    private readonly ILogger<ShipmentServiceClient> _logger;

    public ShipmentServiceClient(
        IConfiguration config, HttpClient httpClient,
        IOptions<ServiceUrlsSettings> urls,
        ILogger<ShipmentServiceClient> logger)
    {
        _config = config;
        _httpClient = httpClient;
        _urls = urls.Value;
        _logger = logger;
    }

    public async Task<Guid?> GetCustomerIdByShipmentAsync(Guid shipmentId, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(_urls.ShipmentManagementService))
        {
            _logger.LogWarning("ServiceUrls:ShipmentManagementService is not configured; cannot resolve CustomerId for shipment {ShipmentId}.", shipmentId);
            return null;
        }

        var requestUri = $"{_urls.ShipmentManagementService.TrimEnd('/')}/api/internal/notification-recipients/{shipmentId}";
        using var request = new HttpRequestMessage(HttpMethod.Get, requestUri);
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", Docket.Security.ServiceJwt.Create(_config, "ticket-management-service", "TicketService"));
        using var response = await _httpClient.SendAsync(request, cancellationToken);

        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            _logger.LogWarning("Shipment {ShipmentId} was not found in ShipmentManagementService.", shipmentId);
            return null;
        }

        response.EnsureSuccessStatusCode();

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);

        if (doc.RootElement.TryGetProperty("customerId", out var prop) && prop.TryGetGuid(out var customerId))
        {
            return customerId;
        }

        return null;
    }
}
