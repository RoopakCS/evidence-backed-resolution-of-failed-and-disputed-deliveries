using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Contracts;
using IdentityService.Data;
using IdentityService.Exceptions;
using IdentityService.Models;
using IdentityService.Models.Enums;
using Microsoft.EntityFrameworkCore;

namespace IdentityService.Services.Implementations;

public sealed class DriverAccountService(IdentityDbContext db, IConfiguration config)
{
    public async Task EnsureCanEnableAsync(User user)
    {
        if (user.Role == Role.Driver && await db.AccountTokens.AnyAsync(t => t.UserId == user.Id && t.Purpose == "activate" && t.UsedAt == null))
            throw new ServiceException(409, "The driver must complete account activation before this account can be enabled.");
    }
    public void StageActivation(User user) => StageLink(user, "activate");

    private void StageLink(User user, string purpose)
    {
        var baseUrl = config["DRIVER_ACCOUNT_URL"] ?? config["DriverAccounts:ActionUrl"];
        var allowedHttpOrigin = config["DriverAccounts:AllowedHttpActionOrigin"];
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) ||
            (uri.Scheme != "https" && !(uri.Scheme == "http" && (uri.IsLoopback ||
                string.Equals(uri.GetLeftPart(UriPartial.Authority), allowedHttpOrigin, StringComparison.OrdinalIgnoreCase)))))
            throw new ServiceException(503, "Driver account URL must use HTTPS, localhost HTTP, or the explicitly configured HTTP origin.");
        var raw = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        var expiry = DateTime.UtcNow.AddHours(purpose == "activate" ? 24 : 1);
        db.AccountTokens.Add(new AccountToken { UserId = user.Id, Purpose = purpose, TokenHash = Hash(raw), ExpiresAt = expiry });
        var url = $"{baseUrl!.Split('#')[0]}#purpose={purpose}&token={raw}";
        DriverAccountEvent evt = purpose == "activate"
            ? new DriverCreated { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, UserId = user.Id, Email = user.Email,
                FullName = user.FirstName, ActionUrl = url, ExpiresAt = expiry }
            : new DriverPasswordReset { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, UserId = user.Id, Email = user.Email,
                FullName = user.FirstName, ActionUrl = url, ExpiresAt = expiry };
        Stage(evt, purpose == "activate" ? nameof(DriverCreated) : nameof(DriverPasswordReset));
    }

    public async Task RequestLinkAsync(string email, string purpose, CancellationToken ct)
    {
        var normalized = email.Trim().ToLowerInvariant();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == normalized && u.Role == Role.Driver, ct);
        if (user is null) return;
        // A pending invitation can be reissued, but reset cannot activate disabled accounts.
        if (purpose == "activate" && (user.IsActive || !await db.AccountTokens.AnyAsync(t => t.UserId == user.Id && t.Purpose == "activate" && t.UsedAt == null, ct))) return;
        if (purpose == "reset" && !user.IsActive) return;
        if (await db.AccountTokens.AnyAsync(t => t.UserId == user.Id && t.Purpose == purpose && t.ExpiresAt > DateTime.UtcNow.AddMinutes(purpose == "activate" ? 1435 : 55), ct)) return;
        StageLink(user, purpose);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    public async Task CompleteAsync(string raw, string purpose, string password, CancellationToken ct)
    {
        var hash = Hash(raw);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var now = DateTime.UtcNow;
        var claimed = await db.AccountTokens.Where(t => t.TokenHash == hash && t.Purpose == purpose && t.UsedAt == null && t.ExpiresAt > now)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, now), ct);
        if (claimed != 1)
            throw new ServiceException(400, "This link is invalid, expired, or already used. Request a new link.");
        var token = await db.AccountTokens.SingleAsync(t => t.TokenHash == hash, ct);
        var user = await db.Users.SingleAsync(u => u.Id == token.UserId, ct);
        if (user.Role != Role.Driver || (purpose == "reset" && !user.IsActive)) throw new ServiceException(400, "This link is unavailable.");
        token.UsedAt = DateTime.UtcNow;
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(password);
        user.UpdatedAt = DateTime.UtcNow;
        if (purpose == "activate")
        {
            user.IsActive = true;
            Stage(new DriverActivated { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow, UserId = user.Id,
                Email = user.Email, FullName = user.FirstName }, nameof(DriverActivated));
        }
        await db.AccountTokens.Where(t => t.UserId == user.Id && t.Id != token.Id && t.UsedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, DateTime.UtcNow), ct);
        await db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTime.UtcNow), ct);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    private void Stage(DriverAccountEvent evt, string type) => db.OutboxMessages.Add(new OutboxMessage
    { EventId = evt.EventId, EventType = type, Payload = JsonSerializer.Serialize(evt, evt.GetType()) });
    private static string Hash(string raw) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(raw)));
}
