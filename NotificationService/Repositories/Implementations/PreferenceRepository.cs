using Microsoft.EntityFrameworkCore;
using NotificationService.Data;
using NotificationService.Models;
using NotificationService.Models.Enums;
using NotificationService.Repositories.Interfaces;

namespace NotificationService.Repositories.Implementations;

public class PreferenceRepository : IPreferenceRepository
{
    private readonly NotificationDbContext _dbContext;

    public PreferenceRepository(NotificationDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<IReadOnlyList<NotificationPreference>> GetByUserIdAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        return await _dbContext.NotificationPreferences
            .AsNoTracking()
            .Where(p => p.UserId == userId)
            .ToListAsync(cancellationToken);
    }

    public Task<NotificationPreference?> GetByUserAndChannelAsync(
        Guid userId,
        NotificationChannel channel,
        CancellationToken cancellationToken = default)
    {
        return _dbContext.NotificationPreferences
            .FirstOrDefaultAsync(p => p.UserId == userId && p.Channel == channel, cancellationToken);
    }

    public async Task AddAsync(NotificationPreference preference, CancellationToken cancellationToken = default)
    {
        await _dbContext.NotificationPreferences.AddAsync(preference, cancellationToken);
    }

    public Task SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        return _dbContext.SaveChangesAsync(cancellationToken);
    }
}
