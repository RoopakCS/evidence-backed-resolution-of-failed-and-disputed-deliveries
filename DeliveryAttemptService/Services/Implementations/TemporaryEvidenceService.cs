using Docket.Security.Storage;
using System.Globalization;
using System.Text.Json;
using DeliveryAttemptService.Configuration;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace DeliveryAttemptService.Services.Implementations;

public class TemporaryEvidenceService(DeliveryAttemptDbContext db, AttemptPreparationService preparation,
    HttpClient http, IOptions<EvidenceStorageSettings> options)
{
    public async Task<T> Write<T>(Guid driverId, Guid attemptId, Func<Task<T>> operation, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var attempt = await preparation.Lock(attemptId, driverId, ct);
        var result = await operation();
        attempt.Version++;
        attempt.LastDraftActivityAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct); await transaction.CommitAsync(ct);
        return result;
    }

    public async Task<T> WriteEvidence<T>(Guid driverId, Guid evidenceId, Func<Task<T>> operation, CancellationToken ct)
    {
        var item = await db.EvidenceItems.AsNoTracking().SingleOrDefaultAsync(e => e.Id == evidenceId, ct)
            ?? throw new ServiceException(404, "Evidence not found.");
        if (item.CreatedByDriverId != driverId) throw new ServiceException(403, "This evidence does not belong to you.");
        return await Write(driverId, item.AttemptId, operation, ct);
    }

    public async Task<bool> Delete(Guid driverId, Guid evidenceId, CancellationToken ct, bool cleanup = false)
    {
        // Commit a tombstone before touching remote storage. A failed DB commit after remote
        // deletion must never leave 'confirmed' evidence eligible for finalization.
        var item = await db.EvidenceItems.AsNoTracking().SingleOrDefaultAsync(e => e.Id == evidenceId, ct)
            ?? throw new ServiceException(404, "Evidence not found.");
        if (item.CreatedByDriverId != driverId) throw new ServiceException(403, "This evidence does not belong to you.");
        await using (var mark = await db.Database.BeginTransactionAsync(ct))
        {
            var attempt = await preparation.Lock(item.AttemptId, driverId, ct);
            if (cleanup && (attempt.LastDraftActivityAt ?? attempt.CreatedAt) >= DateTime.UtcNow.AddDays(-7))
                throw new ServiceException(409, "Draft is in use; cleanup deferred.");
            var stored = await db.EvidenceItems.SingleAsync(e => e.Id == evidenceId, ct);
            stored.DeletionRequested = true; attempt.Version++;
            if (!cleanup) attempt.LastDraftActivityAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct); await mark.CommitAsync(ct);
        }
        await using (var remove = await db.Database.BeginTransactionAsync(ct))
        {
            var attempt = await preparation.Lock(item.AttemptId, driverId, ct);
            var stored = await db.EvidenceItems.SingleAsync(e => e.Id == evidenceId, ct);
            await Destroy(stored, ct);
            db.EvidenceItems.Remove(stored); attempt.Version++;
            await db.SaveChangesAsync(ct); await remove.CommitAsync(ct);
        }
        return true;
    }

    public async Task Destroy(Evidence item, CancellationToken ct)
    {
        var storage = options.Value;
        if (string.IsNullOrWhiteSpace(storage.CloudName) || string.IsNullOrWhiteSpace(storage.ApiSecret) || string.IsNullOrWhiteSpace(storage.ApiKey))
            throw new ServiceException(503, "Evidence storage is not configured.");
        var parameters = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["public_id"] = item.ObjectKey, ["type"] = "authenticated", ["invalidate"] = "true",
            ["timestamp"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture)
        };
        var signature = EvidenceService.SignCloudinaryParams(parameters, storage.ApiSecret);
        var fields = new Dictionary<string, string>(parameters) { ["api_key"] = storage.ApiKey, ["signature"] = signature };
        var resource = EvidenceService.ResolveResourceType(item.MediaType);
        using var response = await http.PostAsync($"https://api.cloudinary.com/v1_1/{Uri.EscapeDataString(storage.CloudName)}/{resource}/destroy", new FormUrlEncodedContent(fields), ct);
        if (!response.IsSuccessStatusCode) throw new ServiceException(502, "Temporary evidence could not be removed. Retry; the draft has been retained.");
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        var result = body.RootElement.TryGetProperty("result", out var value) ? value.GetString() : null;
        if (result is not ("ok" or "not found")) throw new ServiceException(502, "Storage did not confirm temporary evidence deletion.");
    }
}

/// <summary>Draft-only retention. Submitted evidence is never removed by this worker.</summary>
public class TemporaryEvidenceCleanup(IServiceScopeFactory scopes, ILogger<TemporaryEvidenceCleanup> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<DeliveryAttemptDbContext>();
                var service = scope.ServiceProvider.GetRequiredService<TemporaryEvidenceService>();
                var preparation = scope.ServiceProvider.GetRequiredService<AttemptPreparationService>();
                var cutoff = DateTime.UtcNow.AddDays(-7);
                var abandoned = await db.DeliveryAttempts.AsNoTracking().Where(a => a.SubmissionStatus == AttemptSubmissionStatus.Draft && (a.LastDraftActivityAt ?? a.CreatedAt) < cutoff).Take(20).ToListAsync(ct);
                foreach (var draft in abandoned)
                {
                    var items = await db.EvidenceItems.AsNoTracking().Where(e => e.AttemptId == draft.Id).ToListAsync(ct);
                    foreach (var item in items) await service.Delete(draft.DriverId, item.Id, ct, cleanup: true);
                    await using var transaction = await db.Database.BeginTransactionAsync(ct);
                    var locked = await preparation.Lock(draft.Id, draft.DriverId, ct);
                    if ((locked.LastDraftActivityAt ?? locked.CreatedAt) >= cutoff) { await transaction.RollbackAsync(ct); continue; }
                    if (await db.EvidenceItems.AnyAsync(e => e.AttemptId == draft.Id, ct)) { await transaction.RollbackAsync(ct); continue; }
                    db.DeliveryAttempts.Remove(locked);
                    await db.SaveChangesAsync(ct); await transaction.CommitAsync(ct);
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogWarning(ex, "Temporary evidence cleanup deferred; submitted evidence is unaffected."); }
        } while (await timer.WaitForNextTickAsync(ct));
    }
}
