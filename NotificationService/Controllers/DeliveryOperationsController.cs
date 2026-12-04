using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NotificationService.Data;
using NotificationService.Models.Enums;

namespace NotificationService.Controllers;

[ApiController, Route("api/notification-deliveries"), Authorize(Roles = "Administrator")]
public sealed class DeliveryOperationsController(NotificationDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct) => Ok(await db.NotificationDeliveries.AsNoTracking()
        .Where(d => d.Status == DeliveryStatus.Failed || d.Status == DeliveryStatus.Pending).OrderBy(d => d.CreatedAt).Take(100)
        .Select(d => new { d.Id, d.NotificationId, d.Status, d.Attempts, d.LastAttemptAt, d.NextAttemptAt, d.LastError }).ToListAsync(ct));

    [HttpPost("{id:guid}/retry")]
    public async Task<IActionResult> Retry(Guid id, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var count = await db.NotificationDeliveries.Where(d => d.Id == id && d.Status == DeliveryStatus.Failed &&
            (d.ExpiresAt == null || d.ExpiresAt > now) && (d.LockedUntil == null || d.LockedUntil < now))
            .ExecuteUpdateAsync(s => s.SetProperty(d => d.Status, DeliveryStatus.Pending).SetProperty(d => d.Attempts, 0)
                .SetProperty(d => d.NextAttemptAt, now).SetProperty(d => d.LastError, (string?)null), ct);
        return count == 1 ? Accepted() : Conflict(new { error = "Only failed deliveries with unexpired content can be retried." });
    }
}
