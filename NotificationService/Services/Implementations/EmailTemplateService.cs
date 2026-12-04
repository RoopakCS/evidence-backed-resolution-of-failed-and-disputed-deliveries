using System.Net;
using Contracts;
using NotificationService.Models;
using NotificationService.Services.Interfaces;

namespace NotificationService.Services.Implementations;

public class EmailTemplateService : IEmailTemplateService
{
    public EmailTemplate BuildShipmentInstructionUpdated(
        ShipmentInstructionUpdated evt,
        string? recipientName = null)
    {
        const string subject = "Your delivery instructions have been updated";
        var greeting = FormatGreeting(recipientName);
        var state = WebUtility.HtmlEncode(evt.State);

        var html = WrapHtml(
            subject,
            greeting,
            $"Your delivery instructions for shipment <strong>{evt.ShipmentId}</strong> have been updated.",
            $"<li><strong>Shipment Reference:</strong> {evt.ShipmentId}</li>" +
            $"<li><strong>Instruction Reference:</strong> {evt.InstructionId}</li>" +
            $"<li><strong>Current State:</strong> {state}</li>" +
            $"<li><strong>Updated At:</strong> {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC</li>",
            "Our delivery team will use these updated instructions for your upcoming delivery attempt. You can review or adjust them anytime in your Docket portal.");

        var text = WrapPlainText(
            greeting,
            $"Your delivery instructions for shipment {evt.ShipmentId} have been updated.",
            $"Shipment Reference: {evt.ShipmentId}\nInstruction Reference: {evt.InstructionId}\nCurrent State: {evt.State}\nUpdated At: {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC",
            "Our delivery team will use these updated instructions for your upcoming delivery attempt.");

        return new EmailTemplate { Subject = subject, HtmlBody = html, PlainTextBody = text };
    }

    public EmailTemplate BuildDeliveryAttemptCompleted(
        DeliveryAttemptCompleted evt,
        string? recipientName = null)
    {
        const string subject = "Your shipment has been delivered";
        var greeting = FormatGreeting(recipientName);

        var html = WrapHtml(
            subject,
            greeting,
            $"Great news! Your shipment <strong>{evt.ShipmentId}</strong> has been delivered.",
            $"<li><strong>Shipment Reference:</strong> {evt.ShipmentId}</li>" +
            $"<li><strong>Attempt Reference:</strong> {evt.AttemptId}</li>" +
            $"<li><strong>Status:</strong> Delivered</li>" +
            $"<li><strong>Delivered At:</strong> {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC</li>",
            "You can view the delivery proof and details in your Docket portal. If anything looks wrong, you can open a support ticket directly from your shipment page.");

        var text = WrapPlainText(
            greeting,
            $"Great news! Your shipment {evt.ShipmentId} has been delivered.",
            $"Shipment Reference: {evt.ShipmentId}\nAttempt Reference: {evt.AttemptId}\nStatus: Delivered\nDelivered At: {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC",
            "You can view the delivery proof and details in your Docket portal.");

        return new EmailTemplate { Subject = subject, HtmlBody = html, PlainTextBody = text };
    }

    public EmailTemplate BuildDeliveryAttemptFailed(
        DeliveryAttemptFailed evt,
        string? recipientName = null)
    {
        const string subject = "Delivery attempt unsuccessful";
        var greeting = FormatGreeting(recipientName);
        var reason = WebUtility.HtmlEncode(evt.Reason);

        var html = WrapHtml(
            subject,
            greeting,
            $"We were unable to complete the delivery attempt for shipment <strong>{evt.ShipmentId}</strong>.",
            $"<li><strong>Shipment Reference:</strong> {evt.ShipmentId}</li>" +
            $"<li><strong>Attempt Reference:</strong> {evt.AttemptId}</li>" +
            $"<li><strong>Status:</strong> Delivery Attempt Failed</li>" +
            $"<li><strong>Reason:</strong> {reason}</li>" +
            $"<li><strong>Attempted At:</strong> {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC</li>",
            "Please review your delivery instructions or request a reschedule in your Docket portal so we can complete your delivery.");

        var text = WrapPlainText(
            greeting,
            $"We were unable to complete the delivery attempt for shipment {evt.ShipmentId}.",
            $"Shipment Reference: {evt.ShipmentId}\nAttempt Reference: {evt.AttemptId}\nStatus: Delivery Attempt Failed\nReason: {evt.Reason}\nAttempted At: {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC",
            "Please review your delivery instructions or request a reschedule in your Docket portal.");

        return new EmailTemplate { Subject = subject, HtmlBody = html, PlainTextBody = text };
    }

    public EmailTemplate BuildTicketCreated(
        TicketCreated evt,
        string? recipientName = null)
    {
        const string subject = "Your support ticket has been created";
        var greeting = FormatGreeting(recipientName);
        var source = WebUtility.HtmlEncode(evt.Source);
        var severity = WebUtility.HtmlEncode(evt.Severity);

        var html = WrapHtml(
            subject,
            greeting,
            $"A support ticket has been created for your shipment <strong>{evt.ShipmentId}</strong>.",
            $"<li><strong>Ticket Reference:</strong> {evt.TicketId}</li>" +
            $"<li><strong>Shipment Reference:</strong> {evt.ShipmentId}</li>" +
            $"<li><strong>Source:</strong> {source}</li>" +
            $"<li><strong>Severity:</strong> {severity}</li>" +
            $"<li><strong>Created At:</strong> {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC</li>",
            "Our support team is reviewing the case evidence and will update you as soon as there is progress.");

        var text = WrapPlainText(
            greeting,
            $"A support ticket has been created for your shipment {evt.ShipmentId}.",
            $"Ticket Reference: {evt.TicketId}\nShipment Reference: {evt.ShipmentId}\nSource: {evt.Source}\nSeverity: {evt.Severity}\nCreated At: {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC",
            "Our support team is reviewing the case evidence and will update you as soon as there is progress.");

        return new EmailTemplate { Subject = subject, HtmlBody = html, PlainTextBody = text };
    }

    public EmailTemplate BuildTicketStatusUpdated(
        TicketStatusUpdated evt,
        string? recipientName = null)
    {
        const string subject = "Your support ticket status has changed";
        var greeting = FormatGreeting(recipientName);
        var newStatus = WebUtility.HtmlEncode(evt.NewStatus);

        var html = WrapHtml(
            subject,
            greeting,
            $"The status of your support ticket <strong>{evt.TicketId}</strong> has been updated.",
            $"<li><strong>Ticket Reference:</strong> {evt.TicketId}</li>" +
            $"<li><strong>Shipment Reference:</strong> {evt.ShipmentId}</li>" +
            $"<li><strong>New Status:</strong> {newStatus}</li>" +
            $"<li><strong>Updated At:</strong> {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC</li>",
            "You can view the latest updates and case timeline in your Docket portal.");

        var text = WrapPlainText(
            greeting,
            $"The status of your support ticket {evt.TicketId} has been updated.",
            $"Ticket Reference: {evt.TicketId}\nShipment Reference: {evt.ShipmentId}\nNew Status: {evt.NewStatus}\nUpdated At: {evt.OccurredAt:yyyy-MM-dd HH:mm} UTC",
            "You can view the latest updates and case timeline in your Docket portal.");

        return new EmailTemplate { Subject = subject, HtmlBody = html, PlainTextBody = text };
    }

    private static string FormatGreeting(string? recipientName) =>
        string.IsNullOrWhiteSpace(recipientName)
            ? "Hello,"
            : $"Hello {WebUtility.HtmlEncode(recipientName.Trim())},";

    private static string WrapHtml(
        string heading,
        string greeting,
        string summaryHtml,
        string detailsListHtml,
        string nextSteps)
    {
        return $$"""
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>{{WebUtility.HtmlEncode(heading)}}</title>
        </head>
        <body style="margin:0;padding:0;background-color:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
            <tr>
              <td align="center">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;">
                  <tr>
                    <td style="background:#111827;color:#ffffff;padding:20px 24px;font-size:18px;font-weight:bold;">
                      Docket Delivery Notifications
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:24px;font-size:15px;line-height:1.6;">
                      <p style="margin-top:0;">{{greeting}}</p>
                      <p>{{summaryHtml}}</p>
                      <ul style="padding-left:20px;background:#f9fafb;border-radius:6px;padding:14px 20px;list-style-position:inside;">
                        {{detailsListHtml}}
                      </ul>
                      <p>{{WebUtility.HtmlEncode(nextSteps)}}</p>
                      <p style="margin-bottom:0;color:#6b7280;font-size:13px;">
                        Thank you,<br/>
                        The Docket Team
                      </p>
                    </td>
                  </tr>
                  <tr>
                    <td style="background:#f9fafb;color:#6b7280;padding:14px 24px;font-size:12px;border-top:1px solid #e5e7eb;">
                      This is an automated notification from Docket. Please do not reply directly to this email.
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
        """;
    }

    private static string WrapPlainText(
        string greeting,
        string summary,
        string details,
        string nextSteps)
    {
        return $"""
        {greeting}

        {summary}

        {details}

        {nextSteps}

        Thank you,
        The Docket Team
        """;
    }
}
