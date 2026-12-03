using ShipmentManagementService.Models;

namespace ShipmentManagementService.Services.Interfaces;

public interface IIdempotencyService
{
    Task<IdempotencyRecord?> GetAsync(string key, Guid userId, string endpoint, CancellationToken ct = default);

    Task<TResponse?> GetCachedResponseAsync<TRequest, TResponse>(
        string? idempotencyKey,
        Guid userId,
        string endpoint,
        TRequest request,
        CancellationToken ct = default);

    void StageRecord<T>(string key, Guid userId, string endpoint, int statusCode, T response, string? requestHash = null);

    string ComputeHash<T>(T payload);
}
