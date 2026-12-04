using Microsoft.EntityFrameworkCore;
using NotificationService.Data;
using NotificationService.Models;
using NotificationService.Repositories.Interfaces;

namespace NotificationService.Repositories.Implementations;

public class ProcessedEventRepository : IProcessedEventRepository
{
    private readonly NotificationDbContext _dbContext;

    public ProcessedEventRepository(NotificationDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public Task<bool> ExistsAsync(Guid eventId, CancellationToken cancellationToken = default)
    {
        return _dbContext.ProcessedEvents
            .AsNoTracking()
            .AnyAsync(e => e.EventId == eventId, cancellationToken);
    }

    public async Task MarkProcessedAsync(
        Guid eventId,
        string eventType,
        CancellationToken cancellationToken = default)
    {
        await _dbContext.ProcessedEvents.AddAsync(new ProcessedEvent
        {
            EventId = eventId,
            EventType = eventType,
            ProcessedAt = DateTime.UtcNow
        }, cancellationToken);

        await _dbContext.SaveChangesAsync(cancellationToken);
    }
}
