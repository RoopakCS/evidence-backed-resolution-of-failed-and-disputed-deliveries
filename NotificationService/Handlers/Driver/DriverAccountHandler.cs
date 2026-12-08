using System.Net;
using Microsoft.Extensions.Configuration;
using Contracts;
using NotificationService.Models;
using NotificationService.Models.Enums;
using NotificationService.Services.Implementations;

namespace NotificationService.Handlers.Driver;

public sealed class DriverAccountHandler(NotificationIntentService intents, IConfiguration? config = null)
{
    public Task HandleAsync(DriverAccountEvent evt, CancellationToken ct)
    {
        var subject = evt switch { DriverCreated => "Activate your Docket driver account", DriverPasswordReset => "Reset your Docket password", _ => "Your Docket driver account is activated" };
        if (string.IsNullOrWhiteSpace(evt.Email)) throw new InvalidDataException("Driver recipient missing.");
        var allowedHttpOrigin = config?["DriverAccounts:AllowedHttpActionOrigin"];
        if (evt is DriverCreated or DriverPasswordReset &&
            (!Uri.TryCreate(evt.ActionUrl, UriKind.Absolute, out var uri) || (uri.Scheme != "https" && !(uri.Scheme == "http" && (uri.IsLoopback ||
                string.Equals(uri.GetLeftPart(UriPartial.Authority), allowedHttpOrigin, StringComparison.OrdinalIgnoreCase)))) || evt.ExpiresAt is null))
            throw new InvalidDataException("Invalid account action link.");
        var text = evt.ActionUrl is null ? "Your account is ready. Sign in to the Docket Driver app." : $"Choose your own password using this single-use link: {evt.ActionUrl}\nExpires at {evt.ExpiresAt:u}. If expired, request a new link from the Driver app.";
        var html = EmailTemplateService.BuildMessage(subject, $"Hello {WebUtility.HtmlEncode(evt.FullName)},",
            evt.ActionUrl is null ? "Your account is ready. Sign in to the Docket Driver app." :
            $"<a href=\"{WebUtility.HtmlEncode(evt.ActionUrl)}\">{WebUtility.HtmlEncode(subject)}</a><p>This single-use link expires at {evt.ExpiresAt:u}. If expired, request a new link from the Driver app.</p>");
        return intents.PersistAsync(evt.EventId, evt.GetType().Name, evt.UserId, NotificationType.General, evt.UserId,
            "Account", new EmailTemplate { Subject = subject, HtmlBody = html, PlainTextBody = text }, ct, evt.Email, evt.ExpiresAt, true);
    }
}
