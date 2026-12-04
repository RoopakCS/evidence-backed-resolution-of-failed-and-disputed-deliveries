using NotificationService.Models;
using NotificationService.Models.Enums;

namespace NotificationService.Repositories.Interfaces;

public interface IPreferenceRepository
{
    Task<IReadOnlyList<NotificationPreference>> GetByUserIdAsync(
        Guid userId,
        CancellationToken cancellationToken = default);

    Task<NotificationPreference?> GetByUserAndChannelAsync(
        Guid userId,
        NotificationChannel channel,
        CancellationToken cancellationToken = default);

    Task AddAsync(NotificationPreference preference, CancellationToken cancellationToken = default);

    Task SaveChangesAsync(CancellationToken cancellationToken = default);
}
