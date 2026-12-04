using Microsoft.EntityFrameworkCore;
using TicketManagementService.Data;
using TicketManagementService.DTOs.Requests;
using TicketManagementService.Models;
using TicketManagementService.Models.Enums;
using TicketManagementService.Repositories.Interfaces;

namespace TicketManagementService.Repositories.Implementations;

public class TicketRepository : ITicketRepository
{
    private readonly TicketDbContext _context;

    public TicketRepository(TicketDbContext context)
    {
        _context = context;
    }

    public async Task<Ticket?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return await _context.Tickets
            .FirstOrDefaultAsync(t => t.Id == id, cancellationToken);
    }

    public async Task<Ticket?> GetDetailByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        return await _context.Tickets
            .AsNoTracking()
            .Include(t => t.Events.OrderBy(e => e.CreatedAt))
            .FirstOrDefaultAsync(t => t.Id == id, cancellationToken);
    }

    public async Task<Ticket?> GetByTicketNumberAsync(string ticketNumber, CancellationToken cancellationToken = default)
    {
        return await _context.Tickets
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.TicketNumber == ticketNumber, cancellationToken);
    }

    public async Task<bool> ExistsBySourceAttemptRuleAsync(
        TicketSource source,
        Guid deliveryAttemptId,
        Guid matchingRuleId,
        CancellationToken cancellationToken = default)
    {
        return await _context.Tickets
            .AsNoTracking()
            .AnyAsync(
                t => t.Source == source
                     && t.DeliveryAttemptId == deliveryAttemptId
                     && t.MatchingRuleId == matchingRuleId,
                cancellationToken);
    }

    public async Task<bool> ExistsOpenDisputeForShipmentAsync(
        Guid shipmentId,
        Guid customerId,
        TicketType ticketType,
        CancellationToken cancellationToken = default)
    {
        return await _context.Tickets
            .AsNoTracking()
            .AnyAsync(
                t => t.ShipmentId == shipmentId
                     && t.CustomerId == customerId
                     && t.TicketType == ticketType
                     && t.Status != TicketStatus.Closed
                     && t.Status != TicketStatus.Resolved,
                cancellationToken);
    }

    public async Task<(IReadOnlyList<Ticket> Items, int TotalCount)> GetPagedAsync(
        TicketQueryParameters query,
        Guid? restrictedCustomerId = null,
        IReadOnlyCollection<Guid>? accessibleShipmentIds = null,
        CancellationToken cancellationToken = default)
    {
        var ticketsQuery = _context.Tickets.AsNoTracking().AsQueryable();

        if (restrictedCustomerId.HasValue)
        {
            if (accessibleShipmentIds is { Count: > 0 })
            {
                ticketsQuery = ticketsQuery.Where(t =>
                    t.CustomerId == restrictedCustomerId.Value || accessibleShipmentIds.Contains(t.ShipmentId));
            }
            else
            {
                ticketsQuery = ticketsQuery.Where(t => t.CustomerId == restrictedCustomerId.Value);
            }
        }

        if (query.Status.HasValue)
            ticketsQuery = ticketsQuery.Where(t => t.Status == query.Status.Value);

        if (query.Severity.HasValue)
            ticketsQuery = ticketsQuery.Where(t => t.Severity == query.Severity.Value);

        if (query.TicketType.HasValue)
            ticketsQuery = ticketsQuery.Where(t => t.TicketType == query.TicketType.Value);

        if (query.Source.HasValue)
            ticketsQuery = ticketsQuery.Where(t => t.Source == query.Source.Value);

        if (query.ShipmentId.HasValue)
            ticketsQuery = ticketsQuery.Where(t => t.ShipmentId == query.ShipmentId.Value);

        if (query.AssignedAgentId.HasValue)
            ticketsQuery = ticketsQuery.Where(t => t.AssignedAgentId == query.AssignedAgentId.Value);

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim();
            ticketsQuery = ticketsQuery.Where(t =>
                t.TicketNumber.Contains(term) ||
                t.Title.Contains(term) ||
                t.Description.Contains(term));
        }

        var totalCount = await ticketsQuery.CountAsync(cancellationToken);

        var items = await ticketsQuery
            .OrderByDescending(t => t.CreatedAt)
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .ToListAsync(cancellationToken);

        return (items, totalCount);
    }

    public async Task<int> GetVersionAsync(Guid ticketId, CancellationToken cancellationToken = default)
    {
        return await _context.Tickets
            .Where(t => t.Id == ticketId)
            .Select(t => EF.Property<int>(t, TicketDbContext.TicketVersionShadowProperty))
            .FirstOrDefaultAsync(cancellationToken);
    }

    public void IncrementVersion(Ticket ticket, int? expectedVersion = null)
    {
        var entry = _context.Entry(ticket);
        var versionProp = entry.Property<int>(TicketDbContext.TicketVersionShadowProperty);

        if (expectedVersion.HasValue)
        {
            versionProp.OriginalValue = expectedVersion.Value;
            versionProp.CurrentValue = expectedVersion.Value + 1;
        }
        else
        {
            versionProp.CurrentValue = versionProp.OriginalValue + 1;
        }
    }

    public async Task AddAsync(Ticket ticket, CancellationToken cancellationToken = default)
    {
        await _context.Tickets.AddAsync(ticket, cancellationToken);
    }

    public async Task<IReadOnlyList<TicketEvent>> GetEventsAsync(Guid ticketId, CancellationToken cancellationToken = default)
    {
        return await _context.TicketEvents
            .AsNoTracking()
            .Where(e => e.TicketId == ticketId)
            .OrderBy(e => e.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task AddEventAsync(TicketEvent ticketEvent, CancellationToken cancellationToken = default)
    {
        await _context.TicketEvents.AddAsync(ticketEvent, cancellationToken);
    }

    public async Task<IReadOnlyList<TicketEvidenceReference>> GetEvidenceReferencesAsync(
        Guid ticketId,
        CancellationToken cancellationToken = default)
    {
        return await _context.TicketEvidenceReferences
            .AsNoTracking()
            .Where(er => er.TicketId == ticketId)
            .OrderBy(er => er.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<bool> EvidenceReferenceExistsAsync(
        Guid ticketId,
        Guid evidenceId,
        CancellationToken cancellationToken = default)
    {
        return await _context.TicketEvidenceReferences
            .AsNoTracking()
            .AnyAsync(er => er.TicketId == ticketId && er.EvidenceId == evidenceId, cancellationToken);
    }

    public async Task AddEvidenceReferenceAsync(
        TicketEvidenceReference reference,
        CancellationToken cancellationToken = default)
    {
        await _context.TicketEvidenceReferences.AddAsync(reference, cancellationToken);
    }

    public async Task<IReadOnlyList<TicketAssignment>> GetAssignmentsAsync(
        Guid ticketId,
        CancellationToken cancellationToken = default)
    {
        return await _context.TicketAssignments
            .AsNoTracking()
            .Where(a => a.TicketId == ticketId)
            .OrderByDescending(a => a.AssignedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<TicketAssignment?> GetActiveAssignmentAsync(
        Guid ticketId,
        CancellationToken cancellationToken = default)
    {
        return await _context.TicketAssignments
            .Where(a => a.TicketId == ticketId && a.UnassignedAt == null)
            .OrderByDescending(a => a.AssignedAt)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task AddAssignmentAsync(TicketAssignment assignment, CancellationToken cancellationToken = default)
    {
        await _context.TicketAssignments.AddAsync(assignment, cancellationToken);
    }

    public async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        return await _context.SaveChangesAsync(cancellationToken);
    }
}
