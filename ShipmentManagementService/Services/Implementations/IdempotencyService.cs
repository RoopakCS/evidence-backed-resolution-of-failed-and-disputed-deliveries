using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShipmentManagementService.Data;
using ShipmentManagementService.Exceptions;
using ShipmentManagementService.Models;
using ShipmentManagementService.Services.Interfaces;

namespace ShipmentManagementService.Services.Implementations;

public class IdempotencyService : IIdempotencyService
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly ShipmentDbContext _db;

    public IdempotencyService(ShipmentDbContext db)
    {
        _db = db;
    }

    public Task<IdempotencyRecord?> GetAsync(string key, Guid userId, string endpoint, CancellationToken ct = default)
    {
        return _db.IdempotencyRecords
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.Key == key && r.UserId == userId && r.Endpoint == endpoint, ct);
    }

    public async Task<TResponse?> GetCachedResponseAsync<TRequest, TResponse>(
        string? idempotencyKey,
        Guid userId,
        string endpoint,
        TRequest request,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKey))
            return default;

        var existing = await GetAsync(idempotencyKey, userId, endpoint, ct);
        if (existing is null)
            return default;

        var requestHash = ComputeHash(request);
        if (!string.IsNullOrEmpty(existing.RequestHash)
            && !string.Equals(existing.RequestHash, requestHash, StringComparison.Ordinal))
        {
            throw new ServiceException(
                StatusCodes.Status409Conflict,
                "Idempotency-Key has already been used with a different request payload.");
        }

        return JsonSerializer.Deserialize<TResponse>(existing.ResponseBody, JsonOptions);
    }

    public void StageRecord<T>(string key, Guid userId, string endpoint, int statusCode, T response, string? requestHash = null)
    {
        _db.IdempotencyRecords.Add(new IdempotencyRecord
        {
            Key = key,
            UserId = userId,
            Endpoint = endpoint,
            StatusCode = statusCode,
            ResponseBody = JsonSerializer.Serialize(response, JsonOptions),
            RequestHash = requestHash ?? string.Empty,
            CreatedAt = DateTime.UtcNow
        });
    }

    public string ComputeHash<T>(T payload)
    {
        var json = payload is string s ? s : JsonSerializer.Serialize(payload, JsonOptions);
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(json));
        return Convert.ToHexStringLower(bytes);
    }
}
