using System.Text.Json;
namespace ChatbotService.Tools.TicketTools;

public sealed class GetMyTicketsTool(HttpClient http, IConfiguration config, ILogger<GetMyTicketsTool> logger)
    : TicketReadToolBase(http, config, logger)
{
    public override string Name => "get_my_tickets";
    public override string Description => "Read the authenticated customer's tickets. Optionally filter by shipment UUID from get_my_shipments or an exact customer-facing ticket number. Results are paginated: follow hasMore/page before claiming a complete list or no matching ticket. Never use a ticket's BlocksDelivery field alone to determine the current parcel hold.";
    public override object Parameters => Schema(new() {
        ["shipmentId"] = new { type = "string", format = "uuid" }, ["ticketNumber"] = new { type = "string", maxLength = 100 },
        ["page"] = new { type = "integer", minimum = 1, maximum = 10000 } });
    private sealed record Arguments(Guid? ShipmentId = null, string? TicketNumber = null, int Page = 1);
    public override async Task<string> ExecuteAsync(JsonElement arguments, Guid authenticatedUserId, string accessToken, CancellationToken cancellationToken = default)
    {
        try
        {
            var a = arguments.Deserialize<Arguments>(Json) ?? throw new JsonException();
            if (a.Page is < 1 or > 10000 || a.ShipmentId == Guid.Empty || a.TicketNumber?.Length > 100) return Error("invalid_arguments");
            var path = $"api/v1/my-tickets?page={a.Page}&pageSize=20";
            if (a.ShipmentId.HasValue) path += $"&shipmentId={a.ShipmentId}";
            if (!string.IsNullOrWhiteSpace(a.TicketNumber)) path += "&ticketNumber=" + Uri.EscapeDataString(a.TicketNumber.Trim());
            using var result = await ReadAsync("TicketService", path, accessToken, cancellationToken);
            var root = result.RootElement;
            if (!root.TryGetProperty("items", out var items) || items.ValueKind != JsonValueKind.Array ||
                !root.TryGetProperty("hasMore", out _) || !root.TryGetProperty("retrievedAt", out var time)) return Error("invalid_response");
            foreach (var item in items.EnumerateArray()) CiteTicket(item, time.GetDateTime());
            return root.GetRawText();
        }
        catch (ToolReadException ex) { return Error(ex.Code); }
        catch (Exception ex) when (ex is JsonException or FormatException or InvalidOperationException) { return Error("invalid_arguments_or_response"); }
    }
}
