using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using NotificationService.Clients.Interfaces;
using NotificationService.Configuration;
using NotificationService.Data;
using NotificationService.Models;
using NotificationService.Models.Enums;
using NotificationService.Services.Interfaces;

namespace NotificationService.BackgroundServices;

public sealed class EmailDeliveryWorker(IServiceScopeFactory scopes, IOptions<EmailSettings> options,
    ILogger<EmailDeliveryWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.DeliveryEnabled || options.Value.ConfigurationError is not null)
            logger.LogWarning("SMTP is unconfigured or delivery is disabled. Email intents remain pending until configured and enabled.");
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await DeliverBatchAsync(stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogWarning("Email worker deferred ({ErrorType}).", ex.GetType().Name); }
            await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);
        }
    }

    public async Task DeliverBatchAsync(CancellationToken ct)
    {
        var settings = options.Value;
        if (!settings.DeliveryEnabled || settings.ConfigurationError is not null) return;
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<NotificationDbContext>();
        var email = scope.ServiceProvider.GetRequiredService<IEmailService>();
        var contacts = scope.ServiceProvider.GetRequiredService<IIdentityServiceClient>();
        var now = DateTime.UtcNow;
        var deliveries = await db.NotificationDeliveries.AsNoTracking().Include(d => d.Notification)
            .Where(d => d.Status == DeliveryStatus.Pending && (d.NextAttemptAt == null || d.NextAttemptAt <= now)
                && (d.LockedUntil == null || d.LockedUntil < now)).OrderBy(d => d.CreatedAt).Take(25).ToListAsync(ct);
        foreach (var delivery in deliveries)
        {
            var owner = Guid.NewGuid().ToString();
            if (await db.NotificationDeliveries.Where(d => d.Id == delivery.Id && d.Status == DeliveryStatus.Pending &&
                (d.LockedUntil == null || d.LockedUntil < now)).ExecuteUpdateAsync(s => s.SetProperty(d => d.LockedBy, owner)
                    .SetProperty(d => d.LockedUntil, DateTime.UtcNow.AddMinutes(2)), ct) == 0) continue;
            EmailSendResult result;
            try
            {
                if (delivery.ExpiresAt <= DateTime.UtcNow)
                    result = EmailSendResult.Failed("Account link expired; request a new link.", false);
                else
                {
                    var address = delivery.ToEmail;
                    if (string.IsNullOrWhiteSpace(address) && delivery.Notification is not null)
                        address = (await contacts.GetUserContactAsync(delivery.Notification.UserId, ct))?.Email;
                    result = string.IsNullOrWhiteSpace(address) ? EmailSendResult.Failed("Recipient lookup unavailable.", true) :
                        await email.SendAsync(new EmailMessage { ToEmail = address, Subject = delivery.Subject,
                            HtmlBody = delivery.HtmlBody, PlainTextBody = delivery.PlainTextBody }, ct);
                }
            }
            catch (Exception) when (!ct.IsCancellationRequested) { result = EmailSendResult.Failed("Recipient or provider temporarily unavailable.", true); }
            var attempts = delivery.Attempts + 1;
            var status = result.Success ? DeliveryStatus.Sent : result.IsTransient && attempts < settings.MaxAttempts ? DeliveryStatus.Pending : DeliveryStatus.Failed;
            var next = DateTime.UtcNow.AddSeconds(Math.Min(3600, settings.RetryBaseSeconds * Math.Pow(2, Math.Min(attempts - 1, 10))));
            await db.NotificationDeliveries.Where(d => d.Id == delivery.Id && d.LockedBy == owner).ExecuteUpdateAsync(s => s
                .SetProperty(d => d.Status, status).SetProperty(d => d.Attempts, attempts).SetProperty(d => d.LastAttemptAt, DateTime.UtcNow)
                .SetProperty(d => d.NextAttemptAt, next).SetProperty(d => d.DeliveredAt, result.Success ? DateTime.UtcNow : (DateTime?)null)
                .SetProperty(d => d.ProviderMessageId, result.ProviderMessageId).SetProperty(d => d.LastError, result.ErrorMessage)
                .SetProperty(d => d.LockedBy, (string?)null).SetProperty(d => d.LockedUntil, (DateTime?)null), ct);
            logger.LogInformation("Email delivery {DeliveryId} status {Status}, attempt {Attempt}", delivery.Id, status, attempts);
        }
    }
}
