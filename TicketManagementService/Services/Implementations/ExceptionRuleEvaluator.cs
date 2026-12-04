using System.Text.Json;
using System.Text.Json.Serialization;
using Contracts;
using TicketManagementService.Configuration;
using TicketManagementService.Models;
using TicketManagementService.Models.Enums;
using TicketManagementService.Repositories.Interfaces;
using TicketManagementService.Services.Interfaces;

namespace TicketManagementService.Services.Implementations;

public class ExceptionRuleEvaluator : IExceptionRuleEvaluator
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly IExceptionRuleRepository _ruleRepository;
    private readonly ITicketRepository _ticketRepository;
    private readonly ILogger<ExceptionRuleEvaluator> _logger;

    public ExceptionRuleEvaluator(
        IExceptionRuleRepository ruleRepository,
        ITicketRepository ticketRepository,
        ILogger<ExceptionRuleEvaluator> logger)
    {
        _ruleRepository = ruleRepository;
        _ticketRepository = ticketRepository;
        _logger = logger;
    }

    public async Task<IReadOnlyList<RuleEvaluationMatch>> EvaluateAsync(
        DeliveryAttemptFailed failedEvent,
        int attemptCountForShipment = 1,
        CancellationToken cancellationToken = default)
    {
        var activeRules = await _ruleRepository.GetActiveRulesAsync(cancellationToken);
        var matches = new List<RuleEvaluationMatch>();

        foreach (var rule in activeRules)
        {
            if (TryMatchRule(rule, failedEvent, attemptCountForShipment, out var match))
            {
                matches.Add(match!);
            }
        }

        return matches;
    }

    public async Task<IReadOnlyList<Ticket>> EvaluateAndCreateTicketsAsync(
        DeliveryAttemptFailed failedEvent,
        Guid customerId,
        Guid? driverId,
        int attemptCountForShipment,
        IReadOnlyCollection<Guid>? evidenceIds,
        CancellationToken cancellationToken = default)
    {
        var matches = await EvaluateAsync(failedEvent, attemptCountForShipment, cancellationToken);
        if (matches.Count == 0)
        {
            _logger.LogInformation(
                "No active exception rules matched DeliveryAttemptFailed {AttemptId} for shipment {ShipmentId}",
                failedEvent.AttemptId, failedEvent.ShipmentId);
            return Array.Empty<Ticket>();
        }

        var createdTickets = new List<Ticket>();
        var distinctEvidenceIds = evidenceIds?.Distinct().ToList() ?? new List<Guid>();
        var now = DateTime.UtcNow;

        foreach (var match in matches)
        {
            var alreadyExists = await _ticketRepository.ExistsBySourceAttemptRuleAsync(
                TicketSource.AutomaticRule,
                failedEvent.AttemptId,
                match.Rule.Id,
                cancellationToken);

            if (alreadyExists)
            {
                _logger.LogInformation(
                    "Skipping duplicate automatic ticket for Attempt {AttemptId} and Rule {RuleId}",
                    failedEvent.AttemptId, match.Rule.Id);
                continue;
            }

            var ticket = new Ticket
            {
                Id = Guid.NewGuid(),
                TicketNumber = TicketService.GenerateTicketNumber(now),
                ShipmentId = failedEvent.ShipmentId,
                DeliveryAttemptId = failedEvent.AttemptId,
                CustomerId = customerId,
                DriverId = driverId,
                BlocksDelivery = true,
                Source = TicketSource.AutomaticRule,
                TicketType = match.TicketType,
                Severity = match.Rule.Severity,
                Status = TicketStatus.Open,
                Title = $"Auto-flagged: {match.Rule.Name}",
                Description = $"Automatically created from failed delivery attempt {failedEvent.AttemptId}. Reason: {failedEvent.Reason}. {match.MatchSummary}",
                MatchingRuleId = match.Rule.Id,
                CreatedAt = now,
                UpdatedAt = now
            };

            await _ticketRepository.AddAsync(ticket, cancellationToken);

            await _ticketRepository.AddEventAsync(new TicketEvent
            {
                Id = Guid.NewGuid(),
                TicketId = ticket.Id,
                EventType = TicketEventType.Created,
                Description = $"Ticket {ticket.TicketNumber} automatically created by exception rule '{match.Rule.Name}'.",
                ActorId = null,
                ActorRole = "System",
                Metadata = JsonSerializer.Serialize(new
                {
                    sourceEventId = failedEvent.EventId,
                    attemptId = failedEvent.AttemptId,
                    failureReason = failedEvent.Reason,
                    failureSubReason = failedEvent.FailureSubReason,
                    attemptNote = failedEvent.AttemptNote,
                    attemptCountForShipment
                }),
                CreatedAt = now
            }, cancellationToken);

            await _ticketRepository.AddEventAsync(new TicketEvent
            {
                Id = Guid.NewGuid(),
                TicketId = ticket.Id,
                EventType = TicketEventType.RuleMatched,
                Description = match.MatchSummary,
                ActorId = null,
                ActorRole = "System",
                Metadata = JsonSerializer.Serialize(new
                {
                    ruleId = match.Rule.Id,
                    ruleName = match.Rule.Name,
                    ruleType = match.Rule.RuleType,
                    severity = match.Rule.Severity.ToString()
                }),
                CreatedAt = now
            }, cancellationToken);

            if (distinctEvidenceIds.Count > 0)
            {
                foreach (var evidenceId in distinctEvidenceIds)
                {
                    await _ticketRepository.AddEvidenceReferenceAsync(new TicketEvidenceReference
                    {
                        Id = Guid.NewGuid(),
                        TicketId = ticket.Id,
                        EvidenceId = evidenceId,
                        DeliveryAttemptId = failedEvent.AttemptId,
                        Notes = "Linked automatically from failed delivery attempt.",
                        CreatedAt = now
                    }, cancellationToken);
                }

                await _ticketRepository.AddEventAsync(new TicketEvent
                {
                    Id = Guid.NewGuid(),
                    TicketId = ticket.Id,
                    EventType = TicketEventType.EvidenceLinked,
                    Description = $"Linked {distinctEvidenceIds.Count} evidence reference(s) from delivery attempt {failedEvent.AttemptId}.",
                    ActorId = null,
                    ActorRole = "System",
                    Metadata = JsonSerializer.Serialize(new { evidenceIds = distinctEvidenceIds }),
                    CreatedAt = now
                }, cancellationToken);
            }

            createdTickets.Add(ticket);
        }

        return createdTickets;
    }

    private bool TryMatchRule(
        ExceptionRule rule,
        DeliveryAttemptFailed failedEvent,
        int attemptCountForShipment,
        out RuleEvaluationMatch? match)
    {
        match = null;

        ExceptionRuleConfiguration? config;
        try
        {
            config = JsonSerializer.Deserialize<ExceptionRuleConfiguration>(rule.Configuration, JsonOptions);
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(ex, "Skipping exception rule {RuleId} ({RuleName}) due to invalid JSON configuration", rule.Id, rule.Name);
            return false;
        }

        if (config is null)
            return false;

        var reasons = config.MatchFailureReasons?
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .ToList();

        var reasonMatches = reasons is null || reasons.Count == 0
            || reasons.Any(r => string.Equals(r.Trim(), failedEvent.Reason.Trim(), StringComparison.OrdinalIgnoreCase));

        var thresholdMatches = !config.MinFailedAttempts.HasValue
            || attemptCountForShipment >= config.MinFailedAttempts.Value;

        var isMatch = config.MatchAll || (reasonMatches && thresholdMatches && (reasons is { Count: > 0 } || config.MinFailedAttempts.HasValue));
        if (!isMatch)
            return false;

        var ticketType = config.TicketType ?? TicketType.FailedDelivery;
        var summary = $"Matched rule '{rule.Name}' ({rule.RuleType}) for reason '{failedEvent.Reason}' (attempt #{attemptCountForShipment}).";

        match = new RuleEvaluationMatch(rule, ticketType, summary);
        return true;
    }
}
