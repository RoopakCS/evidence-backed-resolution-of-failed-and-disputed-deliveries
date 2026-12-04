using System.Security.Cryptography;
using System.Text;
using IdentityService.Data;
using IdentityService.Exceptions;
using IdentityService.Models;
using IdentityService.Models.Enums;
using IdentityService.Services.Implementations;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace NotificationService.Tests;

public sealed class DriverAccountTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ExpiredOrUsedTokenCannotChangePassword(bool used)
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        await using var db = new IdentityDbContext(new DbContextOptionsBuilder<IdentityDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var raw = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        var user = new User { Role = Role.Driver, PasswordHash = "original", Email = "driver@example.com", PhoneNumber = "123" };
        db.Users.Add(user); db.AccountTokens.Add(new AccountToken { UserId = user.Id, TokenHash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(raw))),
            Purpose = "activate", ExpiresAt = used ? DateTime.UtcNow.AddHours(1) : DateTime.UtcNow.AddSeconds(-1), UsedAt = used ? DateTime.UtcNow : null });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ServiceException>(() => new DriverAccountService(db, new ConfigurationBuilder().Build()).CompleteAsync(raw, "activate", "new-password", default));
        db.ChangeTracker.Clear(); Assert.Equal("original", (await db.Users.SingleAsync()).PasswordHash);
    }

    [Fact]
    public async Task ActivationIsSingleUseAndStagesConfirmationInSameCommit()
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        await using var db = new IdentityDbContext(new DbContextOptionsBuilder<IdentityDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var service = new DriverAccountService(db, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["DRIVER_ACCOUNT_URL"] = "https://driver.example/account" }).Build());
        var user = new User { Role = Role.Driver, PasswordHash = "not-a-password", IsActive = false, Email = "driver@example.com", PhoneNumber = "123" };
        db.Users.Add(user); service.StageActivation(user); await db.SaveChangesAsync();
        var created = System.Text.Json.JsonSerializer.Deserialize<Contracts.DriverCreated>((await db.OutboxMessages.SingleAsync()).Payload)!;
        var raw = created.ActionUrl!.Split("token=")[1];
        await service.CompleteAsync(raw, "activate", "new-password", default);
        Assert.True(user.IsActive); Assert.True(BCrypt.Net.BCrypt.Verify("new-password", user.PasswordHash));
        Assert.Equal(2, await db.OutboxMessages.CountAsync());
        await Assert.ThrowsAsync<ServiceException>(() => service.CompleteAsync(raw, "activate", "different-password", default));
    }
}
