using NotificationService.Models;

namespace NotificationService.Services.Interfaces;

public interface IEmailService
{
    Task<EmailSendResult> SendAsync(
        EmailMessage message,
        CancellationToken cancellationToken = default);
}
