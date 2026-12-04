using System.Net;
using Contracts;
using NotificationService.Models;
using NotificationService.Services.Interfaces;

namespace NotificationService.Services.Implementations;

public sealed class EmailTemplateService : IEmailTemplateService
{
    public EmailTemplate BuildShipmentInstructionUpdated(ShipmentInstructionUpdated evt, string? recipientName = null) =>
        Render("Your delivery instructions have been updated", "Your delivery instructions have been saved. Open Docket to review them.", recipientName);
    public EmailTemplate BuildDeliveryAttemptCompleted(DeliveryAttemptCompleted evt, string? recipientName = null) =>
        Render("Your shipment has been delivered", $"Your shipment was delivered at {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC. You can review the recorded delivery proof in Docket.", recipientName);
    public EmailTemplate BuildDeliveryAttemptFailed(DeliveryAttemptFailed evt, string? recipientName = null) =>
        Render("Delivery attempt unsuccessful", $"The delivery attempt at {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC was unsuccessful. Reason: {evt.Reason}. Open Docket to review evidence and delivery options.", recipientName);
    public EmailTemplate BuildTicketCreated(TicketCreated evt, string? recipientName = null) =>
        Render("Your support ticket has been created", evt.BlocksDelivery ? "A support ticket has been opened for your delivery issue. Further delivery attempts are on hold until support resolves it. Open Docket for updates." : "Your support ticket has been created. Open Docket for updates and the case timeline.", recipientName);
    public EmailTemplate BuildTicketStatusUpdated(TicketStatusUpdated evt, string? recipientName = null) =>
        Render("Your support ticket status has changed", $"Your support ticket status is now {evt.NewStatus}. Next action: {evt.NextAction ?? "See case details"}. Open Docket to review the case timeline.", recipientName);
    private static EmailTemplate Render(string subject, string text, string? name) => new() {
        Subject = subject, PlainTextBody = text,
        HtmlBody = BuildMessage(subject, string.IsNullOrWhiteSpace(name) ? "Hello," : $"Hello {WebUtility.HtmlEncode(name)},", WebUtility.HtmlEncode(text))
    };
    public static string BuildMessage(string subject, string greeting, string content) => $$"""
        <!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{WebUtility.HtmlEncode(subject)}}</title></head>
        <body style="margin:0;font-family:Arial,sans-serif;background:#f7f8fb;color:#101114"><table role="presentation" width="100%"><tr><td align="center" style="padding:24px 12px">
        <table role="presentation" width="100%" style="max-width:600px;background:white;border:1px solid #dedee5;border-radius:12px"><tr><td style="padding:24px">
        <h1 style="font-size:22px">Docket</h1><h2 style="font-size:18px">{{WebUtility.HtmlEncode(subject)}}</h2><p>{{greeting}}</p><div style="line-height:1.6">{{content}}</div>
        <p>Open the Docket app for details.</p></td></tr></table></td></tr></table></body></html>
        """;
}
