using System.Net.Mail;
using System.Net.Sockets;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;
using NotificationService.Configuration;
using NotificationService.Models;
using NotificationService.Services.Interfaces;
using SmtpClient = MailKit.Net.Smtp.SmtpClient;

namespace NotificationService.Services.Implementations;

public class MailKitEmailService : IEmailService
{
    private readonly EmailSettings _settings;
    private readonly ILogger<MailKitEmailService> _logger;

    public MailKitEmailService(
        IOptions<EmailSettings> settings,
        ILogger<MailKitEmailService> logger)
    {
        _settings = settings.Value;
        _logger = logger;
    }

    public async Task<EmailSendResult> SendAsync(
        EmailMessage message,
        CancellationToken cancellationToken = default)
    {
        if (!_settings.DeliveryEnabled || _settings.ConfigurationError is not null)
            return EmailSendResult.Failed("Email delivery is disabled or SMTP is not configured.", isTransient: true);
        if (!IsValidEmail(message.ToEmail))
        {
            _logger.LogWarning("Invalid recipient email address: {ToEmail}", message.ToEmail);
            return EmailSendResult.Failed("Invalid recipient email address.", isTransient: false);
        }

        if (string.IsNullOrWhiteSpace(_settings.SmtpHost) || string.IsNullOrWhiteSpace(_settings.FromEmail))
        {
            _logger.LogError("SMTP configuration is incomplete (SmtpHost or FromEmail is missing).");
            return EmailSendResult.Failed("Email provider is not configured.", isTransient: false);
        }

        var mimeMessage = new MimeMessage();
        mimeMessage.From.Add(new MailboxAddress(_settings.FromName, _settings.FromEmail));
        mimeMessage.To.Add(new MailboxAddress(message.ToName ?? message.ToEmail, message.ToEmail));
        mimeMessage.Subject = message.Subject;

        var bodyBuilder = new BodyBuilder
        {
            HtmlBody = message.HtmlBody,
            TextBody = message.PlainTextBody
        };
        mimeMessage.Body = bodyBuilder.ToMessageBody();

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        var timeoutSeconds = _settings.TimeoutSeconds > 0 ? _settings.TimeoutSeconds : 15;
        timeoutCts.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));

        try
        {
            using var client = new SmtpClient();
            var secureSocket = _settings.EnableSsl
                ? (_settings.SmtpPort == 465 ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls)
                : SecureSocketOptions.None;

            await client.ConnectAsync(_settings.SmtpHost, _settings.SmtpPort, secureSocket, timeoutCts.Token);

            if (!string.IsNullOrWhiteSpace(_settings.Username))
            {
                await client.AuthenticateAsync(_settings.Username, _settings.Password, timeoutCts.Token);
            }

            var response = await client.SendAsync(mimeMessage, timeoutCts.Token);
            await client.DisconnectAsync(quit: true, timeoutCts.Token);

            var messageId = mimeMessage.MessageId ?? response;
            _logger.LogInformation("Email sent to {ToEmail} with MessageId {MessageId}", message.ToEmail, messageId);
            return EmailSendResult.Succeeded(messageId);
        }
        catch (AuthenticationException ex)
        {
            _logger.LogError(ex, "SMTP authentication failed for host {SmtpHost}.", _settings.SmtpHost);
            return EmailSendResult.Failed("SMTP authentication failed.", isTransient: false);
        }
        catch (SmtpCommandException ex)
        {
            var isTransient = (int)ex.StatusCode >= 400 && (int)ex.StatusCode < 500;
            _logger.LogError(ex, "SMTP command error ({StatusCode}) sending to {ToEmail}.", ex.StatusCode, message.ToEmail);
            return EmailSendResult.Failed($"SMTP error ({ex.StatusCode}): {ex.Message}", isTransient);
        }
        catch (Exception ex) when (ex is SocketException or IOException or SmtpProtocolException or TimeoutException)
        {
            _logger.LogWarning(ex, "Transient SMTP connection/protocol error sending to {ToEmail}.", message.ToEmail);
            return EmailSendResult.Failed($"Transient SMTP error: {ex.Message}", isTransient: true);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning("SMTP send timed out after {TimeoutSeconds}s for {ToEmail}.", timeoutSeconds, message.ToEmail);
            return EmailSendResult.Failed("SMTP request timed out.", isTransient: true);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error sending email to {ToEmail}.", message.ToEmail);
            return EmailSendResult.Failed($"Unexpected email error: {ex.Message}", isTransient: false);
        }
    }

    private static bool IsValidEmail(string email)
    {
        if (string.IsNullOrWhiteSpace(email))
            return false;

        try
        {
            var addr = new MailAddress(email);
            return string.Equals(addr.Address, email.Trim(), StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return false;
        }
    }
}
