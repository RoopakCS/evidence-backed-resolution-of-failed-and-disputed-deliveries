namespace NotificationService.Repositories.Interfaces;

public interface IProcessedEventRepository
{
    Task<bool> ExistsAsync(Guid eventId, CancellationToken cancellationToken = default);

    Task MarkProcessedAsync(Guid eventId, string eventType, CancellationToken cancellationToken = default);
}
