using Contracts;
using NotificationService.Clients.Interfaces;
using NotificationService.Models;
using NotificationService.Models.Enums;
using NotificationService.Repositories.Interfaces;
using NotificationService.Services.Interfaces;

namespace NotificationService.Services.Implementations;

public class NotificationEventHandler : INotificationEventHandler
{
    private readonly IShipmentServiceClient _shipmentServiceClient;
    private readonly IEmailTemplateService _emailTemplateService;
    private readonly NotificationIntentService _intents;
    public NotificationEventHandler(IShipmentServiceClient shipments, IEmailTemplateService templates, NotificationIntentService intents)
    { _shipmentServiceClient = shipments; _emailTemplateService = templates; _intents = intents; }

    public Task HandleShipmentOutForDeliveryAsync(ShipmentOutForDelivery evt, CancellationToken cancellationToken = default)
    {
        if (evt.ShipmentId == Guid.Empty) throw new InvalidDataException("ShipmentId is required.");
        const string subject = "Your shipment is out for delivery";
        var detail = string.IsNullOrWhiteSpace(evt.TrackingNumber) ? "Your shipment is out for delivery." : $"Shipment {evt.TrackingNumber} is out for delivery.";
        return _intents.PersistAsync(evt.EventId, nameof(ShipmentOutForDelivery), evt.CustomerId, NotificationType.ShipmentUpdate,
            evt.ShipmentId, "Shipment", new EmailTemplate { Subject = subject, PlainTextBody = detail,
                HtmlBody = EmailTemplateService.BuildMessage(subject, "Hello,", System.Net.WebUtility.HtmlEncode(detail)) }, cancellationToken);
    }

    public Task HandleShipmentInstructionUpdatedAsync(
        ShipmentInstructionUpdated evt,
        CancellationToken cancellationToken = default) =>
        ProcessEventAsync(
            evt.EventId,
            nameof(ShipmentInstructionUpdated),
            evt.ShipmentId,
            NotificationType.ShipmentUpdate,
            evt.ShipmentId,
            "Shipment",
            name => _emailTemplateService.BuildShipmentInstructionUpdated(evt, name),
            cancellationToken);

    public Task HandleDeliveryAttemptCompletedAsync(
        DeliveryAttemptCompleted evt,
        CancellationToken cancellationToken = default) =>
        ProcessEventAsync(
            evt.EventId,
            nameof(DeliveryAttemptCompleted),
            evt.ShipmentId,
            NotificationType.DeliveryCompleted,
            evt.ShipmentId,
            "Shipment",
            name => _emailTemplateService.BuildDeliveryAttemptCompleted(evt, name),
            cancellationToken);

    public Task HandleDeliveryAttemptFailedAsync(
        DeliveryAttemptFailed evt,
        CancellationToken cancellationToken = default) =>
        ProcessEventAsync(
            evt.EventId,
            nameof(DeliveryAttemptFailed),
            evt.ShipmentId,
            NotificationType.DeliveryFailed,
            evt.ShipmentId,
            "Shipment",
            name => _emailTemplateService.BuildDeliveryAttemptFailed(evt, name),
            cancellationToken);

    public Task HandleTicketCreatedAsync(
        TicketCreated evt,
        CancellationToken cancellationToken = default) =>
        ProcessEventAsync(
            evt.EventId,
            nameof(TicketCreated),
            evt.ShipmentId,
            NotificationType.TicketCreated,
            evt.TicketId,
            "Ticket",
            name => _emailTemplateService.BuildTicketCreated(evt, name),
            cancellationToken, evt.Severity.Equals("Critical", StringComparison.OrdinalIgnoreCase) ? "Critical shipment exception" : null);

    public Task HandleTicketStatusUpdatedAsync(
        TicketStatusUpdated evt,
        CancellationToken cancellationToken = default) =>
        ProcessEventAsync(
            evt.EventId,
            nameof(TicketStatusUpdated),
            evt.ShipmentId,
            NotificationType.TicketStatusUpdated,
            evt.TicketId,
            "Ticket",
            name => _emailTemplateService.BuildTicketStatusUpdated(evt, name),
            cancellationToken);

    private async Task ProcessEventAsync(
        Guid eventId,
        string eventType,
        Guid shipmentId,
        NotificationType notificationType,
        Guid relatedEntityId,
        string relatedEntityType,
        Func<string?, EmailTemplate> templateFactory,
        CancellationToken cancellationToken, string? adminSubject = null)
    {
        if (shipmentId == Guid.Empty) throw new InvalidDataException("ShipmentId is required.");
        var customerId = await _shipmentServiceClient.GetCustomerIdByShipmentAsync(shipmentId, cancellationToken)
            ?? throw new HttpRequestException("Shipment recipient unavailable.");
        await _intents.PersistAsync(eventId, eventType, customerId, notificationType, relatedEntityId,
            relatedEntityType, templateFactory(null), cancellationToken, adminSubject: adminSubject);
    }
}
