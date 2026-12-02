using TicketManagementService.Models;

namespace TicketManagementService.Repositories.Interfaces;

public interface IExceptionRuleRepository
{
    Task<ExceptionRule?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);

    Task<ExceptionRule?> GetByNameAsync(string name, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ExceptionRule>> GetAllAsync(bool? activeOnly = null, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ExceptionRule>> GetActiveRulesAsync(CancellationToken cancellationToken = default);

    Task AddAsync(ExceptionRule rule, CancellationToken cancellationToken = default);

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
