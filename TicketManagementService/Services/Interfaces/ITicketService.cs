using TicketManagementService.DTOs.Common;
using TicketManagementService.DTOs.Requests;
using TicketManagementService.DTOs.Responses;

namespace TicketManagementService.Services.Interfaces;

public interface ITicketService
{
    Task<TicketResponse> CreateTicketAsync(
        CreateTicketRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<TicketResponse> CreateFromAssistantAsync(
        CreateTicketFromAssistantRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<PagedResponse<TicketListItemResponse>> GetTicketsAsync(
        TicketQueryParameters query,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<TicketDetailResponse> GetTicketByIdAsync(
        Guid ticketId,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TicketEventResponse>> GetTicketEventsAsync(
        Guid ticketId,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<TicketResponse> UpdateStatusAsync(
        Guid ticketId,
        UpdateTicketStatusRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<TicketResponse> ReopenTicketAsync(
        Guid ticketId,
        ReopenTicketRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<TicketResponse> AssignTicketAsync(
        Guid ticketId,
        AssignTicketRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<TicketResponse> UnassignTicketAsync(
        Guid ticketId,
        string? reason,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TicketAssignmentResponse>> GetAssignmentHistoryAsync(
        Guid ticketId,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<TicketEventResponse> AddCommentAsync(
        Guid ticketId,
        AddTicketCommentRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<TicketEventResponse> LinkEvidenceAsync(
        Guid ticketId,
        LinkEvidenceRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default);

    Task<int> GetTicketVersionAsync(
        Guid ticketId,
        CancellationToken cancellationToken = default);
}
