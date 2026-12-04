using Contracts;
using NotificationService.Clients.Interfaces;
using NotificationService.Models;
using NotificationService.Models.Enums;
using NotificationService.Repositories.Interfaces;
using NotificationService.Services.Interfaces;

namespace NotificationService.Services.Implementations;

public class NotificationEventHandler : INotificationEventHandler
{
    private readonly IProcessedEventRepository _processedEventRepository;
    private readonly IShipmentServiceClient _shipmentServiceClient;
    private readonly IIdentityServiceClient _identityServiceClient;
    private readonly IPreferenceRepository _preferenceRepository;
    private readonly INotificationRepository _notificationRepository;
    private readonly IEmailTemplateService _emailTemplateService;
    private readonly IEmailService _emailService;
    private readonly ILogger<NotificationEventHandler> _logger;

    public NotificationEventHandler(
        IProcessedEventRepository processedEventRepository,
        IShipmentServiceClient shipmentServiceClient,
        IIdentityServiceClient identityServiceClient,
        IPreferenceRepository preferenceRepository,
        INotificationRepository notificationRepository,
        IEmailTemplateService emailTemplateService,
        IEmailService emailService,
        ILogger<NotificationEventHandler> logger)
    {
        _processedEventRepository = processedEventRepository;
        _shipmentServiceClient = shipmentServiceClient;
        _identityServiceClient = identityServiceClient;
        _preferenceRepository = preferenceRepository;
        _notificationRepository = notificationRepository;
        _emailTemplateService = emailTemplateService;
        _emailService = emailService;
        _logger = logger;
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
            cancellationToken);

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
        CancellationToken cancellationToken)
    {
        if (eventId != Guid.Empty && await _processedEventRepository.ExistsAsync(eventId, cancellationToken))
        {
            _logger.LogInformation("Skipping duplicate event {EventType} ({EventId}).", eventType, eventId);
            return;
        }

        var customerId = await _shipmentServiceClient.GetCustomerIdByShipmentAsync(shipmentId, cancellationToken);
        if (customerId is null)
        {
            _logger.LogWarning(
                "Could not resolve CustomerId for shipment {ShipmentId} while handling {EventType} ({EventId}).",
                shipmentId, eventType, eventId);
            return;
        }

        var emailPref = await _preferenceRepository.GetByUserAndChannelAsync(
            customerId.Value, NotificationChannel.Email, cancellationToken);

        if (emailPref is not null && !emailPref.Enabled)
        {
            _logger.LogInformation(
                "Email notifications are disabled for user {UserId}; skipping {EventType} ({EventId}).",
                customerId.Value, eventType, eventId);

            if (eventId != Guid.Empty)
            {
                await _processedEventRepository.MarkProcessedAsync(eventId, eventType, cancellationToken);
            }
            return;
        }

        var contact = await _identityServiceClient.GetUserContactAsync(customerId.Value, cancellationToken);
        var template = templateFactory(contact?.FullName);

        var now = DateTime.UtcNow;
        var notification = new Notification
        {
            Id = Guid.NewGuid(),
            UserId = customerId.Value,
            Title = template.Subject,
            Body = template.PlainTextBody,
            NotificationType = notificationType,
            RelatedEntityId = relatedEntityId,
            RelatedEntityType = relatedEntityType,
            CreatedAt = now
        };

        await _notificationRepository.AddAsync(notification, cancellationToken);

        var delivery = new NotificationDelivery
        {
            Id = Guid.NewGuid(),
            NotificationId = notification.Id,
            Channel = NotificationChannel.Email,
            Status = DeliveryStatus.Pending,
            Attempts = 0,
            CreatedAt = now
        };

        if (contact is null || string.IsNullOrWhiteSpace(contact.Email))
        {
            delivery.Status = DeliveryStatus.Failed;
            delivery.LastError = "Recipient email address could not be resolved.";
            delivery.LastAttemptAt = now;

            _logger.LogWarning(
                "Recipient email missing for user {UserId} while handling {EventType} ({EventId}).",
                customerId.Value, eventType, eventId);
        }
        else
        {
            delivery.Attempts = 1;
            delivery.LastAttemptAt = DateTime.UtcNow;

            var sendResult = await _emailService.SendAsync(new EmailMessage
            {
                ToEmail = contact.Email,
                ToName = contact.FullName,
                Subject = template.Subject,
                HtmlBody = template.HtmlBody,
                PlainTextBody = template.PlainTextBody
            }, cancellationToken);

            if (sendResult.Success)
            {
                delivery.Status = DeliveryStatus.Sent;
                delivery.ProviderMessageId = sendResult.ProviderMessageId;
                delivery.DeliveredAt = DateTime.UtcNow;
            }
            else
            {
                delivery.Status = DeliveryStatus.Failed;
                delivery.LastError = sendResult.ErrorMessage;
            }
        }

        await _notificationRepository.AddDeliveryAsync(delivery, cancellationToken);
        await _notificationRepository.SaveChangesAsync(cancellationToken);

        if (eventId != Guid.Empty)
        {
            await _processedEventRepository.MarkProcessedAsync(eventId, eventType, cancellationToken);
        }
    }
}
