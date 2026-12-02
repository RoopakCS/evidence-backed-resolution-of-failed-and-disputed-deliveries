using TicketManagementService.DTOs.Requests;
using TicketManagementService.DTOs.Responses;

namespace TicketManagementService.Services.Interfaces;

public interface IExceptionRuleService
{
    Task<ExceptionRuleResponse> CreateRuleAsync(
        CreateExceptionRuleRequest request,
        Guid actorId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ExceptionRuleResponse>> GetRulesAsync(
        bool? activeOnly = null,
        CancellationToken cancellationToken = default);

    Task<ExceptionRuleResponse> GetRuleByIdAsync(
        Guid ruleId,
        CancellationToken cancellationToken = default);

    Task<ExceptionRuleResponse> UpdateRuleAsync(
        Guid ruleId,
        UpdateExceptionRuleRequest request,
        Guid actorId,
        CancellationToken cancellationToken = default);

    Task<ExceptionRuleResponse> DeactivateRuleAsync(
        Guid ruleId,
        Guid actorId,
        CancellationToken cancellationToken = default);
}
