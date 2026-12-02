using Contracts;
using TicketManagementService.Models;
using TicketManagementService.Models.Enums;

namespace TicketManagementService.Services.Interfaces;

public sealed record RuleEvaluationMatch(
    ExceptionRule Rule,
    TicketType TicketType,
    string MatchSummary);

public interface IExceptionRuleEvaluator
{
    /// <summary>
    /// Evaluates active exception rules against a failed delivery attempt without side effects.
    /// </summary>
    Task<IReadOnlyList<RuleEvaluationMatch>> EvaluateAsync(
        DeliveryAttemptFailed failedEvent,
        int attemptCountForShipment = 1,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Evaluates active rules and creates idempotent AutomaticRule tickets for any matches.
    /// </summary>
    Task<IReadOnlyList<Ticket>> EvaluateAndCreateTicketsAsync(
        DeliveryAttemptFailed failedEvent,
        Guid customerId,
        Guid? driverId,
        int attemptCountForShipment,
        IReadOnlyCollection<Guid>? evidenceIds,
        CancellationToken cancellationToken = default);
}
