using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using ChatbotService.Tools.Interfaces;

namespace ChatbotService.Tools.DeliveryAttemptTools;

public abstract class DeliveryAttemptToolBase : IChatTool
{
    private const string DownstreamServiceName = "DeliveryAttemptService";

    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;
    private readonly ILogger _logger;

    protected DeliveryAttemptToolBase(
        HttpClient httpClient,
        IConfiguration configuration,
        ILogger logger)
    {
        _httpClient = httpClient;
        _configuration = configuration;
        _logger = logger;
    }

    public abstract string Name { get; }

    public abstract string Description { get; }

    public abstract Task<string> ExecuteAsync(
        JsonElement arguments,
        Guid authenticatedUserId,
        string accessToken,
        CancellationToken cancellationToken = default);

    public object Parameters => new Dictionary<string, object>
    {
        ["type"] = "object",
        ["properties"] = new Dictionary<string, object>
        {
            ["shipmentId"] = new Dictionary<string, object>
            {
                ["type"] = "string",
                ["format"] = "uuid",
                ["description"] = "The internal shipment UUID (GUID) obtained from get_my_shipments—not the customer-facing tracking number."
            }
        },
        ["required"] = new[] { "shipmentId" },
        ["additionalProperties"] = false
    };

    protected bool TryGetShipmentId(JsonElement arguments, out Guid shipmentId)
    {
        return TryParseShipmentId(arguments, out shipmentId, out _, out _);
    }

    protected bool TryParseShipmentId(
        JsonElement arguments,
        out Guid shipmentId,
        out string errorCode,
        out string errorMessage)
    {
        shipmentId = Guid.Empty;
        errorCode = "invalid_arguments";

        if (arguments.ValueKind != JsonValueKind.Object)
        {
            errorMessage = "Tool arguments must be a JSON object containing shipmentId (UUID).";
            return false;
        }

        JsonProperty? matchedProperty = null;

        foreach (var prop in arguments.EnumerateObject())
        {
            var isCanonical = string.Equals(prop.Name, "shipmentId", StringComparison.OrdinalIgnoreCase);
            var isAlias = string.Equals(prop.Name, "shipment_id", StringComparison.OrdinalIgnoreCase);

            if (!isCanonical && !isAlias)
            {
                errorMessage = $"Unsupported argument '{prop.Name}'. Only 'shipmentId' (GUID) is allowed.";
                return false;
            }

            if (matchedProperty.HasValue)
            {
                errorMessage = "Provide only a single 'shipmentId' GUID argument.";
                return false;
            }

            matchedProperty = prop;
        }

        if (!matchedProperty.HasValue)
        {
            errorMessage = "A valid shipmentId GUID is required. Call get_my_shipments first to obtain the shipment's Id.";
            return false;
        }

        var value = matchedProperty.Value.Value;
        if (value.ValueKind != JsonValueKind.String)
        {
            errorMessage = "shipmentId must be a GUID string (for example from get_my_shipments).";
            return false;
        }

        var rawValue = value.GetString()?.Trim();
        if (string.IsNullOrWhiteSpace(rawValue))
        {
            errorMessage = "A non-empty shipmentId GUID is required. Call get_my_shipments first to obtain the shipment's Id.";
            return false;
        }

        if (!Guid.TryParse(rawValue, out shipmentId) || shipmentId == Guid.Empty)
        {
            shipmentId = Guid.Empty;
            errorMessage =
                "shipmentId must be a valid non-empty UUID/GUID, not a tracking number. Call get_my_shipments first to resolve the tracking number to its internal Id.";
            return false;
        }

        errorCode = string.Empty;
        errorMessage = string.Empty;
        return true;
    }

    protected async Task<ApiResult> GetApiResponseAsync(
        string path,
        string accessToken,
        CancellationToken cancellationToken)
    {
        var baseUrl = _configuration["DeliveryAttemptService:BaseUrl"];
        if (string.IsNullOrWhiteSpace(baseUrl)
            || !Uri.TryCreate(
                $"{baseUrl.TrimEnd('/')}/{path.TrimStart('/')}",
                UriKind.Absolute,
                out var endpoint)
            || endpoint.Scheme is not ("http" or "https"))
        {
            _logger.LogError(
                "{ServiceName} BaseUrl is missing or invalid when calling tool {ToolName}",
                DownstreamServiceName,
                Name);

            return ApiResult.Failure(
                "service_not_configured",
                "The delivery-attempt service is not configured.");
        }

        if (string.IsNullOrWhiteSpace(accessToken))
        {
            _logger.LogWarning(
                "Missing access token when calling {ServiceName} in tool {ToolName}",
                DownstreamServiceName,
                Name);

            return ApiResult.Failure(
                "unauthorized",
                "Authentication is required to access delivery information.");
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
                    "Downstream {ServiceName} returned HTTP {StatusCode} for GET /{Path} in tool {ToolName} ({ElapsedMs}ms)",
                    DownstreamServiceName,
                    statusCode,
                    path.TrimStart('/'),
                    Name,
                    sw.ElapsedMilliseconds);

                return response.StatusCode switch
                {
                    HttpStatusCode.Unauthorized => ApiResult.Failure(
                        "unauthorized",
                        "The delivery-attempt service did not authorize this request. The session may need to be renewed."),
                    HttpStatusCode.Forbidden => ApiResult.Failure(
                        "shipment_not_accessible",
                        "You are not authorized to view delivery information for this shipment."),
                    HttpStatusCode.NotFound => ApiResult.Failure(
                        "not_found",
                        "The shipment or requested delivery records could not be found."),
                    HttpStatusCode.RequestTimeout or HttpStatusCode.TooManyRequests => ApiResult.Failure(
                        "service_unavailable",
                        "The delivery-attempt service is temporarily unavailable. Please try again later."),
                    _ when statusCode >= 500 => ApiResult.Failure(
                        "service_unavailable",
                        "The delivery-attempt service is temporarily unavailable. Please try again later."),
                    _ => ApiResult.Failure(
                        "request_failed",
                        "The delivery-attempt service could not complete the request.")
                };
            }

            var responseContent = await response.Content.ReadAsStringAsync(cancellationToken);

            _logger.LogInformation(
                "Downstream {ServiceName} returned HTTP {StatusCode} for GET /{Path} in tool {ToolName} ({ElapsedMs}ms)",
                DownstreamServiceName,
                statusCode,
                path.TrimStart('/'),
                Name,
                sw.ElapsedMilliseconds);

            return string.IsNullOrWhiteSpace(responseContent)
                ? ApiResult.Failure(
                    "invalid_response",
                    "The delivery-attempt service returned an empty response.")
                : ApiResult.Success(responseContent);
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
                "Timeout calling {ServiceName} for GET /{Path} in tool {ToolName} after {ElapsedMs}ms",
                DownstreamServiceName,
                path.TrimStart('/'),
                Name,
                sw.ElapsedMilliseconds);

            return ApiResult.Failure(
                "timeout",
                "The delivery-attempt service took too long to respond. Please try again later.");
        }
        catch (HttpRequestException ex)
        {
            sw.Stop();
            _logger.LogWarning(
                ex,
                "Network error calling {ServiceName} for GET /{Path} in tool {ToolName} after {ElapsedMs}ms",
                DownstreamServiceName,
                path.TrimStart('/'),
                Name,
                sw.ElapsedMilliseconds);

            return ApiResult.Failure(
                "service_unavailable",
                "The delivery-attempt service could not be reached. Please try again later.");
        }
        catch (Exception ex)
        {
            sw.Stop();
            _logger.LogError(
                ex,
                "Unexpected error calling {ServiceName} for GET /{Path} in tool {ToolName} after {ElapsedMs}ms",
                DownstreamServiceName,
                path.TrimStart('/'),
                Name,
                sw.ElapsedMilliseconds);

            return ApiResult.Failure(
                "request_failed",
                "The delivery-attempt service could not complete the request.");
        }
    }

    protected static string CreateErrorResult(string code, string message)
    {
        return JsonSerializer.Serialize(new
        {
            error = code,
            message
        });
    }

    protected sealed record ApiResult(string? Content, string? ErrorCode, string? ErrorMessage)
    {
        public static ApiResult Success(string content) => new(content, null, null);

        public static ApiResult Failure(string code, string message) => new(null, code, message);
    }
}
