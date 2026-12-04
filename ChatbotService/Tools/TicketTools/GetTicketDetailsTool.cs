using System.Text.Json;
namespace ChatbotService.Tools.TicketTools;

public sealed class GetTicketDetailsTool(HttpClient http, IConfiguration config, ILogger<GetTicketDetailsTool> logger)
    : TicketReadToolBase(http, config, logger)
{
    public override string Name => "get_ticket_details";
    public override string Description => "Read a customer's ticket by its exact ticket number, including summary, safe status history and recorded resolution/next action. No support comments or internal audit notes are returned. If historyTruncated is true, do not claim the timeline is complete. A resolved ticket does not by itself prove the parcel is cleared or dispatched.";
    public override object Parameters => Schema(new() { ["ticketNumber"] = new { type = "string", minLength = 1, maxLength = 100 } }, ["ticketNumber"]);
    private sealed record Arguments(string TicketNumber);
    public override async Task<string> ExecuteAsync(JsonElement arguments, Guid authenticatedUserId, string accessToken, CancellationToken cancellationToken = default)
    {
        try
        {
            var a = arguments.Deserialize<Arguments>(Json) ?? throw new JsonException();
            if (string.IsNullOrWhiteSpace(a.TicketNumber) || a.TicketNumber.Length > 100) return Error("invalid_arguments");
            using var result = await ReadAsync("TicketService", "api/v1/my-tickets/" + Uri.EscapeDataString(a.TicketNumber.Trim()), accessToken, cancellationToken);
            if (!result.RootElement.TryGetProperty("ticket", out var ticket) || !result.RootElement.TryGetProperty("retrievedAt", out var time)) return Error("invalid_response");
            CiteTicket(ticket, time.GetDateTime());
            return result.RootElement.GetRawText();
        }
        catch (ToolReadException ex) { return Error(ex.Code); }
        catch (Exception ex) when (ex is JsonException or FormatException or InvalidOperationException) { return Error("invalid_arguments_or_response"); }
    }
}
