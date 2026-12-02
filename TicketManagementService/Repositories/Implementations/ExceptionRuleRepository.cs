using Microsoft.EntityFrameworkCore;
using TicketManagementService.Data;
using TicketManagementService.Models;
using TicketManagementService.Repositories.Interfaces;

namespace TicketManagementService.Repositories.Implementations;

public class ExceptionRuleRepository : IExceptionRuleRepository
{
    private readonly TicketDbContext _context;

    public ExceptionRuleRepository(TicketDbContext context)
    {
        _context = context;
    }

    public async Task<ExceptionRule?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return await _context.ExceptionRules
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken);
    }

    public async Task<ExceptionRule?> GetByNameAsync(string name, CancellationToken cancellationToken = default)
    {
        return await _context.ExceptionRules
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.Name == name, cancellationToken);
    }

    public async Task<IReadOnlyList<ExceptionRule>> GetAllAsync(bool? activeOnly = null, CancellationToken cancellationToken = default)
    {
        var query = _context.ExceptionRules.AsNoTracking().AsQueryable();

        if (activeOnly.HasValue)
            query = query.Where(r => r.Active == activeOnly.Value);

        return await query
            .OrderByDescending(r => r.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<ExceptionRule>> GetActiveRulesAsync(CancellationToken cancellationToken = default)
    {
        return await _context.ExceptionRules
            .AsNoTracking()
            .Where(r => r.Active)
            .OrderByDescending(r => r.Severity)
            .ToListAsync(cancellationToken);
    }

    public async Task AddAsync(ExceptionRule rule, CancellationToken cancellationToken = default)
    {
        await _context.ExceptionRules.AddAsync(rule, cancellationToken);
    }

    public async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        return await _context.SaveChangesAsync(cancellationToken);
    }
}
