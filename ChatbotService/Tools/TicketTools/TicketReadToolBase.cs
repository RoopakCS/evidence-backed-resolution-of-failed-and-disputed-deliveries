using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Serialization;
using ChatbotService.DTOs;
using ChatbotService.Tools.Interfaces;

namespace ChatbotService.Tools.TicketTools;

public interface ITicketCitationSource
{
    IReadOnlyList<AssistantCitationDto> Citations { get; }
    void ClearCitations();
}

public abstract class TicketReadToolBase(HttpClient http, IConfiguration config, ILogger logger) : IChatTool, ITicketCitationSource
{
    protected static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };
    private readonly List<AssistantCitationDto> citations = [];
    public IReadOnlyList<AssistantCitationDto> Citations => citations;
    public void ClearCitations() => citations.Clear();
    public abstract string Name { get; }
    public abstract string Description { get; }
    public abstract object Parameters { get; }
    public abstract Task<string> ExecuteAsync(JsonElement arguments, Guid authenticatedUserId, string accessToken, CancellationToken cancellationToken = default);

    protected async Task<JsonDocument> ReadAsync(string serviceKey, string path, string token, CancellationToken ct)
    {
        var baseUrl = config[serviceKey + ":BaseUrl"];
        if (!Uri.TryCreate($"{baseUrl?.TrimEnd('/')}/{path}", UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            throw new ToolReadException("service_not_configured");
        if (string.IsNullOrWhiteSpace(token)) throw new ToolReadException("unauthorized");
        using var request = new HttpRequestMessage(HttpMethod.Get, uri);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        try
        {
            using var response = await http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Ticket read {ToolName} received HTTP {StatusCode} from {Service}", Name, (int)response.StatusCode, serviceKey);
                throw new ToolReadException(response.StatusCode switch { HttpStatusCode.Unauthorized => "unauthorized",
                    HttpStatusCode.Forbidden or HttpStatusCode.NotFound => "not_found_or_not_accessible", _ => "service_unavailable" });
            }
            return JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        }
        catch (HttpRequestException) { throw new ToolReadException("service_unavailable"); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { throw new ToolReadException("timeout"); }
    }

    protected void CiteTicket(JsonElement item, DateTime retrievedAt)
    {
        if (item.TryGetProperty("ticketId", out var id) && id.TryGetGuid(out var ticketId)
            && item.TryGetProperty("ticketNumber", out var number) && number.ValueKind == JsonValueKind.String)
            citations.Add(new AssistantCitationDto { SourceType = "Ticket", SourceId = ticketId,
                DisplayText = number.GetString()!, RetrievedAt = retrievedAt });
    }
    protected void CiteShipment(Guid id, string label, DateTime time) => citations.Add(new AssistantCitationDto {
        SourceType = "DeliveryStatus", SourceId = id, DisplayText = label, RetrievedAt = time });
    protected static string Error(string code) => JsonSerializer.Serialize(new { error = code,
        message = "This lookup could not be completed. Do not infer that no ticket or delivery hold exists." });
    protected static object Schema(Dictionary<string, object> properties, string[]? required = null) => new {
        type = "object", properties, required = required ?? [], additionalProperties = false };
    protected sealed class ToolReadException(string code) : Exception { public string Code { get; } = code; }
}
