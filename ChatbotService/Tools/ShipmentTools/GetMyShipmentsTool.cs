using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using ChatbotService.Tools.Interfaces;

namespace ChatbotService.Tools.ShipmentTools;

public class GetMyShipmentsTool : IChatTool
{
    private const string DownstreamServiceName = "ShipmentManagementService";

    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;
    private readonly ILogger<GetMyShipmentsTool> _logger;

    public GetMyShipmentsTool(
        HttpClient httpClient,
        IConfiguration configuration,
        ILogger<GetMyShipmentsTool> logger)
    {
        _httpClient = httpClient;
        _configuration = configuration;
        _logger = logger;
    }

    public string Name => "get_my_shipments";

    public string Description =>
        "Retrieves the authenticated user's shipments with their tracking numbers and internal UUIDs. Use this tool to: (1) Get a list of all the customer's shipments, (2) Find a specific shipment by matching the customer's human-readable TrackingNumber (e.g., DKT-INT-001, DCKT100001) to the Id field, (3) Obtain the internal shipment UUID (Id) needed for other delivery tools. Each shipment has a TrackingNumber (customer-facing reference) and an Id (internal UUID). Results contain items and pagination. If mayHaveMore is true, request the next page before claiming no matching tracking number exists. Always use this tool first when the customer asks about a shipment by reference number or contextual follow-up.";

    public object Parameters => new Dictionary<string, object>
    {
        ["type"] = "object",
        ["properties"] = new Dictionary<string, object> { ["page"] = new { type = "integer", minimum = 1, maximum = 10000 } },
        ["required"] = Array.Empty<string>(),
        ["additionalProperties"] = false
    };

    public async Task<string> ExecuteAsync(
        JsonElement arguments,
        Guid authenticatedUserId,
        string accessToken,
        CancellationToken cancellationToken = default)
    {
        var page = 1;
        if (arguments.ValueKind != JsonValueKind.Object) return CreateErrorResult("invalid_arguments", "Provide an object with an optional page number.");
        foreach (var arg in arguments.EnumerateObject())
        {
            if (arg.Name != "page" || arg.Value.ValueKind != JsonValueKind.Number || !arg.Value.TryGetInt32(out page) || page is < 1 or > 10000)
                return CreateErrorResult("invalid_arguments", "Only a page number between 1 and 10000 is supported.");
        }
        var baseUrl = _configuration["ShipmentService:BaseUrl"];

        if (string.IsNullOrWhiteSpace(baseUrl)
            || !Uri.TryCreate(
                $"{baseUrl.TrimEnd('/')}/api/shipments?page={page}&pageSize=20",
                UriKind.Absolute,
                out var endpoint)
            || endpoint.Scheme is not ("http" or "https"))
        {
            _logger.LogError(
                "{ServiceName} BaseUrl is missing or invalid while fetching shipments for customer {CustomerId}",
                DownstreamServiceName,
                authenticatedUserId);

            return CreateErrorResult(
                "service_not_configured",
                "The shipment service is not configured.");
        }

        if (string.IsNullOrWhiteSpace(accessToken))
        {
            _logger.LogWarning(
                "Missing access token when calling {ServiceName} for customer {CustomerId}",
                DownstreamServiceName,
                authenticatedUserId);

            return CreateErrorResult(
                "unauthorized",
                "Authentication is required to retrieve your shipments.");
        }

        var sw = Stopwatch.StartNew();
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

            using var response = await _httpClient.SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);

            sw.Stop();
            var statusCode = (int)response.StatusCode;

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "Downstream {ServiceName} returned HTTP {StatusCode} for GET /api/shipments (customer {CustomerId}) in {ElapsedMs}ms",
                    DownstreamServiceName,
                    statusCode,
                    authenticatedUserId,
                    sw.ElapsedMilliseconds);

                return response.StatusCode switch
                {
                    HttpStatusCode.Unauthorized => CreateErrorResult(
                        "unauthorized",
                        "The shipment service did not authorize this request. Your session may need to be renewed."),
                    HttpStatusCode.Forbidden => CreateErrorResult(
                        "forbidden",
                        "You are not authorized to view these shipments."),
                    HttpStatusCode.RequestTimeout or HttpStatusCode.TooManyRequests => CreateErrorResult(
                        "service_unavailable",
                        "The shipment service is temporarily unavailable. Please try again later."),
                    _ when statusCode >= 500 => CreateErrorResult(
                        "service_unavailable",
                        "The shipment service is temporarily unavailable. Please try again later."),
                    _ => CreateErrorResult(
                        "request_failed",
                        "The shipment service could not complete the request.")
                };
            }

            var responseContent = await response.Content.ReadAsStringAsync(cancellationToken);

            _logger.LogInformation(
                "Downstream {ServiceName} returned HTTP {StatusCode} for GET /api/shipments (customer {CustomerId}) in {ElapsedMs}ms",
                DownstreamServiceName,
                statusCode,
                authenticatedUserId,
                sw.ElapsedMilliseconds);

            try
            {
                using var document = JsonDocument.Parse(responseContent);
                if (document.RootElement.ValueKind != JsonValueKind.Array) return CreateErrorResult("invalid_response", "Shipment results could not be read.");
                return JsonSerializer.Serialize(new { items = document.RootElement.Clone(), page, pageSize = 20,
                    mayHaveMore = document.RootElement.GetArrayLength() == 20, retrievedAt = DateTime.UtcNow });
            }
            catch (JsonException) { return CreateErrorResult("invalid_response", "Shipment results could not be read."); }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (OperationCanceledException ex)
        {
            sw.Stop();
            _logger.LogWarning(
                ex,
                "Timeout calling {ServiceName} for customer {CustomerId} after {ElapsedMs}ms",
                DownstreamServiceName,
                authenticatedUserId,
                sw.ElapsedMilliseconds);

            return CreateErrorResult(
                "timeout",
                "The shipment service took too long to respond. Please try again later.");
        }
        catch (HttpRequestException ex)
        {
            sw.Stop();
            _logger.LogWarning(
                ex,
                "Network error calling {ServiceName} for customer {CustomerId} after {ElapsedMs}ms",
                DownstreamServiceName,
                authenticatedUserId,
                sw.ElapsedMilliseconds);

            return CreateErrorResult(
                "service_unavailable",
                "The shipment service could not be reached. Please try again later.");
        }
    }

    private static string CreateErrorResult(string code, string message)
    {
        return JsonSerializer.Serialize(new
        {
            error = code,
            message
        });
    }
}
