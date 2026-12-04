using Microsoft.Extensions.Options;
using NotificationService.Configuration;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;
using NotificationService.Data;
using NotificationService.Models;
using NotificationService.Models.Enums;

namespace NotificationService.Services.Implementations;

public sealed class NotificationIntentService(NotificationDbContext db, IOptions<AdminNotificationSettings> adminOptions)
{
    public async Task PersistAsync(Guid eventId, string type, Guid userId, NotificationType notificationType,
        Guid relatedId, string relatedType, EmailTemplate template, CancellationToken ct,
        string? email = null, DateTime? expiresAt = null, bool essential = false, string? adminSubject = null)
    {
        if (eventId == Guid.Empty || userId == Guid.Empty) throw new InvalidDataException("EventId and recipient are required.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (await db.ProcessedEvents.AnyAsync(e => e.EventId == eventId, ct)) return;
        db.ProcessedEvents.Add(new ProcessedEvent { EventId = eventId, EventType = type });
        var notification = new Notification { UserId = userId, Title = template.Subject,
            Body = essential ? "Check your email for account instructions." : template.PlainTextBody,
            NotificationType = notificationType, RelatedEntityId = relatedId, RelatedEntityType = relatedType };
        db.Notifications.Add(notification);
        var enabled = essential || !await db.NotificationPreferences.AnyAsync(p => p.UserId == userId && p.Channel == NotificationChannel.Email && !p.Enabled, ct);
        if (enabled)
            db.NotificationDeliveries.Add(new NotificationDelivery { NotificationId = notification.Id, Channel = NotificationChannel.Email,
                Subject = template.Subject, HtmlBody = template.HtmlBody, PlainTextBody = template.PlainTextBody,
                ToEmail = email, ExpiresAt = expiresAt, Essential = essential });
        if (notificationType == NotificationType.TicketCreated)
            adminSubject ??= "New support ticket";
        if (notificationType == NotificationType.DeliveryFailed &&
            await db.Notifications.CountAsync(n => n.RelatedEntityId == relatedId && n.NotificationType == NotificationType.DeliveryFailed, ct) + 1 >= Math.Max(2, adminOptions.Value.RepeatedFailureThreshold))
            adminSubject = "Repeated delivery failures";
        if (adminSubject is not null)
        {
            foreach (var admin in adminOptions.Value.Recipients.Where(a => a.UserId != Guid.Empty && !string.IsNullOrWhiteSpace(a.Email)).DistinctBy(a => a.UserId))
            {
                var alert = new Notification { UserId = admin.UserId, Title = adminSubject,
                    Body = "Review the case evidence in the support workspace.", NotificationType = NotificationType.EscalationAlert,
                    RelatedEntityId = relatedId, RelatedEntityType = relatedType };
                db.Notifications.Add(alert);
                db.NotificationDeliveries.Add(new NotificationDelivery { NotificationId = alert.Id, Channel = NotificationChannel.Email,
                    ToEmail = admin.Email, Subject = adminSubject, PlainTextBody = alert.Body,
                    HtmlBody = EmailTemplateService.BuildMessage(adminSubject, "Hello,", alert.Body) });
            }
        }
        try
        {
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is MySqlException { Number: 1062 })
        {
            await transaction.RollbackAsync(ct);
            db.ChangeTracker.Clear();
            if (!await db.ProcessedEvents.AnyAsync(e => e.EventId == eventId, ct)) throw;
        }
    }
}
