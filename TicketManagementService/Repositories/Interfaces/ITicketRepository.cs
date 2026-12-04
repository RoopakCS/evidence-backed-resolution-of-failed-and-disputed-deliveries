using TicketManagementService.DTOs.Requests;
using TicketManagementService.Models;
using TicketManagementService.Models.Enums;

namespace TicketManagementService.Repositories.Interfaces;

public interface ITicketRepository
{
    Task<Ticket?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);

    Task<Ticket?> GetDetailByIdAsync(Guid id, CancellationToken cancellationToken = default);

    Task<Ticket?> GetByTicketNumberAsync(string ticketNumber, CancellationToken cancellationToken = default);

    Task<bool> ExistsBySourceAttemptRuleAsync(
        TicketSource source,
        Guid deliveryAttemptId,
        Guid matchingRuleId,
        CancellationToken cancellationToken = default);

    Task<bool> ExistsOpenDisputeForShipmentAsync(
        Guid shipmentId,
        Guid customerId,
        TicketType ticketType,
        CancellationToken cancellationToken = default);

    Task<(IReadOnlyList<Ticket> Items, int TotalCount)> GetPagedAsync(
        TicketQueryParameters query,
        Guid? restrictedCustomerId = null,
        IReadOnlyCollection<Guid>? accessibleShipmentIds = null,
        CancellationToken cancellationToken = default);

    Task<int> GetVersionAsync(Guid ticketId, CancellationToken cancellationToken = default);

    void IncrementVersion(Ticket ticket, int? expectedVersion = null);

    Task AddAsync(Ticket ticket, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TicketEvent>> GetEventsAsync(Guid ticketId, CancellationToken cancellationToken = default);

    Task AddEventAsync(TicketEvent ticketEvent, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TicketEvidenceReference>> GetEvidenceReferencesAsync(
        Guid ticketId,
        CancellationToken cancellationToken = default);

    Task<bool> EvidenceReferenceExistsAsync(
        Guid ticketId,
        Guid evidenceId,
        CancellationToken cancellationToken = default);

    Task AddEvidenceReferenceAsync(
        TicketEvidenceReference reference,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TicketAssignment>> GetAssignmentsAsync(
        Guid ticketId,
        CancellationToken cancellationToken = default);

    Task<TicketAssignment?> GetActiveAssignmentAsync(
        Guid ticketId,
        CancellationToken cancellationToken = default);

    Task AddAssignmentAsync(TicketAssignment assignment, CancellationToken cancellationToken = default);

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
