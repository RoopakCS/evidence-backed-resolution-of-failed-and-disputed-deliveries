using System.Text.Json;
using Contracts;
using Microsoft.EntityFrameworkCore;
using NotificationService.Data;
using NotificationService.Handlers.Driver;
using NotificationService.Services.Interfaces;

namespace NotificationService.Messaging.Serialization;

public sealed class NotificationEventDispatcher(INotificationEventHandler customer, DriverAccountHandler driver, NotificationDbContext db)
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);
    public async Task DispatchAsync(string type, byte[] body, string? messageId, CancellationToken ct)
    {
        using var doc = JsonDocument.Parse(body);
        if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new InvalidDataException("Event must be a JSON object.");
        var id = doc.RootElement.EnumerateObject().FirstOrDefault(p => p.Name.Equals("eventId", StringComparison.OrdinalIgnoreCase)).Value;
        if (id.ValueKind != JsonValueKind.String || !id.TryGetGuid(out var eventId) || eventId == Guid.Empty || messageId != eventId.ToString())
            throw new InvalidDataException("Invalid event identity.");
        if (await db.ProcessedEvents.AnyAsync(e => e.EventId == eventId, ct)) return;
        T Read<T>() => JsonSerializer.Deserialize<T>(body, Options) ?? throw new InvalidDataException("Empty event.");
        await (type switch
        {
            nameof(ShipmentInstructionUpdated) => customer.HandleShipmentInstructionUpdatedAsync(Read<ShipmentInstructionUpdated>(), ct),
            nameof(DeliveryAttemptCompleted) => customer.HandleDeliveryAttemptCompletedAsync(Read<DeliveryAttemptCompleted>(), ct),
            nameof(DeliveryAttemptFailed) => customer.HandleDeliveryAttemptFailedAsync(Read<DeliveryAttemptFailed>(), ct),
            nameof(ShipmentOutForDelivery) => customer.HandleShipmentOutForDeliveryAsync(Read<ShipmentOutForDelivery>(), ct),
            nameof(TicketCreated) => customer.HandleTicketCreatedAsync(Read<TicketCreated>(), ct),
            nameof(TicketStatusUpdated) => customer.HandleTicketStatusUpdatedAsync(Read<TicketStatusUpdated>(), ct),
            nameof(DriverCreated) => driver.HandleAsync(Read<DriverCreated>(), ct),
            nameof(DriverActivated) => driver.HandleAsync(Read<DriverActivated>(), ct),
            nameof(DriverPasswordReset) => driver.HandleAsync(Read<DriverPasswordReset>(), ct),
            _ => throw new InvalidDataException("Unsupported event type.")
        });
    }
}
