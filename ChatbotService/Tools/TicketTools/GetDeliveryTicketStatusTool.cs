using System.Text.Json;
namespace ChatbotService.Tools.TicketTools;

public sealed class GetDeliveryTicketStatusTool(HttpClient http, IConfiguration config, ILogger<GetDeliveryTicketStatusTool> logger)
    : TicketReadToolBase(http, config, logger)
{
    public override string Name => "get_delivery_ticket_status";
    public override string Description => "Check current ticket-related hold and physical shipment state for the authenticated customer's shipment UUID from get_my_shipments. Distinguishes ticket_pending, blocked_by_ticket, retry_permitted, return_selected, no_recorded_hold and unavailable. Retry permission does not schedule delivery; no_recorded_hold is not a guarantee of dispatch eligibility. Cite this observation and never infer clearance from an empty ticket list.";
    public override object Parameters => Schema(new() { ["shipmentId"] = new { type = "string", format = "uuid" } }, ["shipmentId"]);
    private sealed record Arguments(Guid ShipmentId);
    public override async Task<string> ExecuteAsync(JsonElement arguments, Guid authenticatedUserId, string accessToken, CancellationToken cancellationToken = default)
    {
        try
        {
            var a = arguments.Deserialize<Arguments>(Json) ?? throw new JsonException();
            if (a.ShipmentId == Guid.Empty) return Error("invalid_arguments");
            using var shipment = await ReadAsync("ShipmentService", $"api/shipments/{a.ShipmentId}", accessToken, cancellationToken);
            var s = shipment.RootElement;
            string? Text(string key) => s.TryGetProperty(key, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;
            var isOwner = s.TryGetProperty("customerId", out var owner) && owner.TryGetGuid(out var ownerId) && ownerId == authenticatedUserId;
            var isReceiver = s.TryGetProperty("receiverId", out var receiver) && receiver.TryGetGuid(out var receiverId) && receiverId == authenticatedUserId;
            if (!isOwner && !isReceiver)
                return Error("not_found_or_not_accessible");
            var now = DateTime.UtcNow;
            using var hold = await ReadAsync("DeliveryAttemptService", $"api/attempts/shipment/{a.ShipmentId}/delivery-status", accessToken, cancellationToken);
            CiteShipment(a.ShipmentId, "Delivery status · " + (Text("trackingNumber") ?? "your parcel"), now);
            if (hold.RootElement.TryGetProperty("ticketReferences", out var references) && references.ValueKind == JsonValueKind.Array)
                foreach (var reference in references.EnumerateArray()) CiteTicket(reference, now);
            return JsonSerializer.Serialize(new { shipmentId = a.ShipmentId, trackingNumber = Text("trackingNumber"),
                shipmentStatus = Text("status"), shipmentUpdatedAt = Text("updatedAt"),
                deliveryStatus = hold.RootElement.Clone(), retrievedAt = now });
        }
        catch (ToolReadException ex) { return Error(ex.Code); }
        catch (Exception ex) when (ex is JsonException or FormatException or InvalidOperationException) { return Error("invalid_arguments_or_response"); }
    }
}
