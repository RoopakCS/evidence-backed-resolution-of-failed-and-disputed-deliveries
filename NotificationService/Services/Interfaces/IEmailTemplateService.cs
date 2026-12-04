using Contracts;
using NotificationService.Models;

namespace NotificationService.Services.Interfaces;

public interface IEmailTemplateService
{
    EmailTemplate BuildShipmentInstructionUpdated(ShipmentInstructionUpdated evt, string? recipientName = null);

    EmailTemplate BuildDeliveryAttemptCompleted(DeliveryAttemptCompleted evt, string? recipientName = null);

    EmailTemplate BuildDeliveryAttemptFailed(DeliveryAttemptFailed evt, string? recipientName = null);

    EmailTemplate BuildTicketCreated(TicketCreated evt, string? recipientName = null);

    EmailTemplate BuildTicketStatusUpdated(TicketStatusUpdated evt, string? recipientName = null);
}
