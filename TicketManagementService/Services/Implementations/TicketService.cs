using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TicketManagementService.Clients.Interfaces;
using TicketManagementService.DTOs.Common;
using TicketManagementService.DTOs.Requests;
using TicketManagementService.DTOs.Responses;
using TicketManagementService.Exceptions;
using TicketManagementService.Models;
using TicketManagementService.Models.Enums;
using TicketManagementService.Repositories.Interfaces;
using TicketManagementService.Security;
using TicketManagementService.Services.Interfaces;

namespace TicketManagementService.Services.Implementations;

public class TicketService : ITicketService
{

    private static readonly IReadOnlyDictionary<TicketStatus, HashSet<TicketStatus>> AllowedTransitions =
        new Dictionary<TicketStatus, HashSet<TicketStatus>>
        {
            [TicketStatus.Open] = new()
            {
                TicketStatus.UnderReview,
                TicketStatus.AwaitingCustomer,
                TicketStatus.AwaitingDriver,
                TicketStatus.Escalated,
                TicketStatus.Resolved,
                TicketStatus.Closed
            },
            [TicketStatus.UnderReview] = new()
            {
                TicketStatus.AwaitingCustomer,
                TicketStatus.AwaitingDriver,
                TicketStatus.Escalated,
                TicketStatus.Resolved,
                TicketStatus.Closed
            },
            [TicketStatus.AwaitingCustomer] = new()
            {
                TicketStatus.UnderReview,
                TicketStatus.AwaitingDriver,
                TicketStatus.Escalated,
                TicketStatus.Resolved,
                TicketStatus.Closed
            },
            [TicketStatus.AwaitingDriver] = new()
            {
                TicketStatus.UnderReview,
                TicketStatus.AwaitingCustomer,
                TicketStatus.Escalated,
                TicketStatus.Resolved,
                TicketStatus.Closed
            },
            [TicketStatus.Escalated] = new()
            {
                TicketStatus.UnderReview,
                TicketStatus.AwaitingCustomer,
                TicketStatus.AwaitingDriver,
                TicketStatus.Resolved,
                TicketStatus.Closed
            },
            [TicketStatus.Resolved] = new()
            {
                TicketStatus.Closed,
                TicketStatus.Reopened
            },
            [TicketStatus.Closed] = new()
            {
                TicketStatus.Reopened
            },
            [TicketStatus.Reopened] = new()
            {
                TicketStatus.UnderReview,
                TicketStatus.AwaitingCustomer,
                TicketStatus.AwaitingDriver,
                TicketStatus.Escalated,
                TicketStatus.Resolved,
                TicketStatus.Closed
            }
        };

    private readonly TicketReturnClient _returns;
    private readonly ITicketRepository _ticketRepository;
    private readonly IShipmentServiceClient _shipmentClient;
    private readonly IDeliveryAttemptServiceClient _attemptClient;
    private readonly ILogger<TicketService> _logger;

    public TicketService(
        TicketReturnClient returns,
        ITicketRepository ticketRepository,
        IShipmentServiceClient shipmentClient,
        IDeliveryAttemptServiceClient attemptClient,
        ILogger<TicketService> logger)
    {
        _returns = returns;
        _ticketRepository = ticketRepository;
        _shipmentClient = shipmentClient;
        _attemptClient = attemptClient;
        _logger = logger;
    }

    public async Task<TicketResponse> CreateTicketAsync(
        CreateTicketRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        if (request.Source == TicketSource.AutomaticRule)
        {
            throw ServiceException.BadRequest(
                "AutomaticRule tickets can only be created by the exception rule engine.");
        }

        if (string.Equals(actorRole, TicketRoles.Customer, StringComparison.OrdinalIgnoreCase) &&
            request.Source != TicketSource.CustomerDispute)
        {
            throw ServiceException.Forbidden(
                "Customers can only create tickets with source CustomerDispute.");
        }

        var customerId = actorId;
        if (string.Equals(actorRole, TicketRoles.Customer, StringComparison.OrdinalIgnoreCase))
        {
            var participants = await _shipmentClient.GetShipmentParticipantsAsync(
                request.ShipmentId,
                cancellationToken);

            if (participants is null)
            {
                throw ServiceException.NotFound($"Shipment {request.ShipmentId} was not found.");
            }

            if (participants.CustomerId != actorId && participants.ReceiverId != actorId)
            {
                throw ServiceException.Forbidden(
                    "You do not have permission to create a ticket for this shipment.");
            }

            customerId = participants.CustomerId;
        }
        else
        {
            var resolvedCustomerId = await _shipmentClient.GetCustomerIdByShipmentAsync(
                request.ShipmentId,
                cancellationToken);
            if (resolvedCustomerId.HasValue)
            {
                customerId = resolvedCustomerId.Value;
            }
        }

        if (request.Source == TicketSource.CustomerDispute)
        {
            var duplicateExists = await _ticketRepository.ExistsOpenDisputeForShipmentAsync(
                request.ShipmentId,
                customerId,
                request.TicketType,
                cancellationToken);

            if (duplicateExists)
            {
                throw ServiceException.Conflict(
                    $"An open {request.TicketType} ticket already exists for shipment {request.ShipmentId}.");
            }
        }

        var now = DateTime.UtcNow;
        var ticket = new Ticket
        {
            Id = Guid.NewGuid(),
            TicketNumber = GenerateTicketNumber(now),
            ShipmentId = request.ShipmentId,
            DeliveryAttemptId = request.DeliveryAttemptId,
            CustomerId = customerId,
            Source = request.Source,
            TicketType = request.TicketType,
            Severity = ResolveDefaultSeverity(request.TicketType),
            Status = TicketStatus.Open,
            Title = request.Title.Trim(),
            Description = request.Description.Trim(),
            CreatedAt = now,
            UpdatedAt = now
        };

        await _ticketRepository.AddAsync(ticket, cancellationToken);

        string? metadata = null;
        if (!string.IsNullOrWhiteSpace(request.ConversationSummary))
        {
            metadata = JsonSerializer.Serialize(new
            {
                conversationSummary = request.ConversationSummary.Trim()
            });
        }

        await _ticketRepository.AddEventAsync(new TicketEvent
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            EventType = TicketEventType.Created,
            Description = $"Ticket {ticket.TicketNumber} created via {ticket.Source}.",
            ActorId = actorId,
            ActorRole = actorRole,
            Metadata = metadata,
            CreatedAt = now
        }, cancellationToken);

        if (request.EvidenceReferences is { Count: > 0 })
        {
            foreach (var evidenceId in request.EvidenceReferences.Distinct())
            {
                var isValidEvidence = await _attemptClient.ValidateEvidenceOwnershipAsync(
                    evidenceId,
                    request.ShipmentId,
                    request.DeliveryAttemptId,
                    cancellationToken);

                if (!isValidEvidence)
                {
                    throw ServiceException.BadRequest(
                        $"Evidence {evidenceId} does not exist or does not belong to shipment {request.ShipmentId}.");
                }

                await _ticketRepository.AddEvidenceReferenceAsync(new TicketEvidenceReference
                {
                    Id = Guid.NewGuid(),
                    TicketId = ticket.Id,
                    EvidenceId = evidenceId,
                    DeliveryAttemptId = request.DeliveryAttemptId,
                    LinkedByUserId = actorId,
                    CreatedAt = now
                }, cancellationToken);
            }

            await _ticketRepository.AddEventAsync(new TicketEvent
            {
                Id = Guid.NewGuid(),
                TicketId = ticket.Id,
                EventType = TicketEventType.EvidenceLinked,
                Description = $"Linked {request.EvidenceReferences.Distinct().Count()} evidence reference(s) on creation.",
                ActorId = actorId,
                ActorRole = actorRole,
                Metadata = JsonSerializer.Serialize(new { evidenceIds = request.EvidenceReferences.Distinct() }),
                CreatedAt = now
            }, cancellationToken);
        }

        await SaveWithTicketNumberRetryAsync(ticket, cancellationToken);

        _logger.LogInformation(
            "Created ticket {TicketNumber} ({TicketId}) for shipment {ShipmentId} from source {Source}",
            ticket.TicketNumber, ticket.Id, ticket.ShipmentId, ticket.Source);

        return MapToResponse(ticket);
    }

    public async Task<TicketResponse> CreateFromAssistantAsync(
        CreateTicketFromAssistantRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        var customerId = actorId;
        if (string.Equals(actorRole, TicketRoles.Customer, StringComparison.OrdinalIgnoreCase))
        {
            var participants = await _shipmentClient.GetShipmentParticipantsAsync(
                request.ShipmentId,
                cancellationToken);

            if (participants is null)
            {
                throw ServiceException.NotFound($"Shipment {request.ShipmentId} was not found.");
            }

            if (participants.CustomerId != actorId && participants.ReceiverId != actorId)
            {
                throw ServiceException.Forbidden(
                    "You do not have permission to escalate a ticket for this shipment.");
            }

            customerId = participants.CustomerId;
        }
        else
        {
            var resolvedCustomerId = await _shipmentClient.GetCustomerIdByShipmentAsync(
                request.ShipmentId,
                cancellationToken);
            if (resolvedCustomerId.HasValue)
            {
                customerId = resolvedCustomerId.Value;
            }
        }

        var ticketType = request.DeliveryAttemptId.HasValue
            ? TicketType.FailedDelivery
            : TicketType.DisputedDelivery;

        var duplicateExists = await _ticketRepository.ExistsOpenDisputeForShipmentAsync(
            request.ShipmentId,
            customerId,
            ticketType,
            cancellationToken);

        if (duplicateExists)
        {
            throw ServiceException.Conflict(
                $"An open {ticketType} ticket already exists for shipment {request.ShipmentId}.");
        }

        var now = DateTime.UtcNow;
        var issueText = request.CustomerIssue.Trim();
        var titlePrefix = "Assistant escalation: ";
        var maxIssueTitleLen = 200 - titlePrefix.Length;
        var title = issueText.Length > maxIssueTitleLen
            ? $"{titlePrefix}{issueText[..(maxIssueTitleLen - 3)]}..."
            : $"{titlePrefix}{issueText}";

        var ticket = new Ticket
        {
            Id = Guid.NewGuid(),
            TicketNumber = GenerateTicketNumber(now),
            ShipmentId = request.ShipmentId,
            DeliveryAttemptId = request.DeliveryAttemptId,
            CustomerId = customerId,
            Source = TicketSource.AssistantEscalation,
            TicketType = ticketType,
            Severity = TicketSeverity.High,
            Status = TicketStatus.Open,
            Title = title,
            Description = issueText,
            CreatedAt = now,
            UpdatedAt = now
        };

        await _ticketRepository.AddAsync(ticket, cancellationToken);

        var summaryMetadata = JsonSerializer.Serialize(new
        {
            conversationSummary = request.ConversationSummary.Trim()
        });

        await _ticketRepository.AddEventAsync(new TicketEvent
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            EventType = TicketEventType.Created,
            Description = $"Ticket {ticket.TicketNumber} created via AI assistant escalation.",
            ActorId = actorId,
            ActorRole = actorRole,
            Metadata = summaryMetadata,
            CreatedAt = now
        }, cancellationToken);

        await _ticketRepository.AddEventAsync(new TicketEvent
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            EventType = TicketEventType.Escalated,
            Description = "Customer conversation escalated from AI assistant to human support.",
            ActorId = actorId,
            ActorRole = actorRole,
            Metadata = summaryMetadata,
            CreatedAt = now
        }, cancellationToken);

        await SaveWithTicketNumberRetryAsync(ticket, cancellationToken);

        _logger.LogInformation(
            "Created assistant escalation ticket {TicketNumber} ({TicketId}) for shipment {ShipmentId} by {ActorRole} {ActorId}",
            ticket.TicketNumber, ticket.Id, ticket.ShipmentId, actorRole, actorId);

        return MapToResponse(ticket);
    }

    public async Task<PagedResponse<TicketListItemResponse>> GetTicketsAsync(
        TicketQueryParameters query,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        if (string.Equals(actorRole, TicketRoles.Driver, StringComparison.OrdinalIgnoreCase))
        {
            throw ServiceException.Forbidden("Drivers do not have access to browse tickets.");
        }

        var isCustomer = string.Equals(actorRole, TicketRoles.Customer, StringComparison.OrdinalIgnoreCase);
        Guid? restrictedCustomerId = isCustomer ? actorId : null;
        IReadOnlyCollection<Guid>? accessibleShipmentIds = isCustomer
            ? await _shipmentClient.GetAccessibleShipmentIdsAsync(actorId, cancellationToken)
            : null;

        var (items, totalCount) = await _ticketRepository.GetPagedAsync(
            query,
            restrictedCustomerId,
            accessibleShipmentIds,
            cancellationToken);

        return new PagedResponse<TicketListItemResponse>
        {
            Items = items.Select(MapToListItemResponse).ToList(),
            Page = query.Page,
            PageSize = query.PageSize,
            TotalCount = totalCount
        };
    }

    public async Task<TicketDetailResponse> GetTicketByIdAsync(
        Guid ticketId,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        var ticket = await _ticketRepository.GetDetailByIdAsync(ticketId, cancellationToken)
            ?? throw ServiceException.NotFound($"Ticket {ticketId} was not found.");

        await EnsureTicketReadAccessAsync(ticket, actorId, actorRole, cancellationToken);

        var evidenceRefs = await _ticketRepository.GetEvidenceReferencesAsync(ticketId, cancellationToken);

        var linkedAttemptIds = new List<Guid>();
        if (ticket.DeliveryAttemptId.HasValue)
        {
            linkedAttemptIds.Add(ticket.DeliveryAttemptId.Value);
        }

        foreach (var attemptId in evidenceRefs
            .Where(er => er.DeliveryAttemptId.HasValue)
            .Select(er => er.DeliveryAttemptId!.Value))
        {
            if (!linkedAttemptIds.Contains(attemptId))
            {
                linkedAttemptIds.Add(attemptId);
            }
        }

        return new TicketDetailResponse
        {
            TicketId = ticket.Id,
            TicketNumber = ticket.TicketNumber,
            ShipmentId = ticket.ShipmentId,
            DeliveryAttemptId = ticket.DeliveryAttemptId,
            CustomerId = ticket.CustomerId,
            DriverId = ticket.DriverId,
            Source = ticket.Source,
            TicketType = ticket.TicketType,
            Severity = ticket.Severity,
            Status = ticket.Status,
            Title = ticket.Title,
            Description = ticket.Description,
            MatchingRuleId = ticket.MatchingRuleId,
            AssignedAgentId = ticket.AssignedAgentId,
            Resolution = ticket.Resolution,
            BlocksDelivery = ticket.BlocksDelivery, NextAction = ticket.NextAction,
            CreatedAt = ticket.CreatedAt,
            UpdatedAt = ticket.UpdatedAt,
            ResolvedAt = ticket.ResolvedAt,
            ClosedAt = ticket.ClosedAt,
            Events = ticket.Events
                .OrderBy(e => e.CreatedAt)
                .Select(MapToEventResponse)
                .ToList(),
            LinkedEvidenceIds = evidenceRefs.Select(er => er.EvidenceId).ToList(),
            LinkedAttemptIds = linkedAttemptIds
        };
    }

    public async Task<IReadOnlyList<TicketEventResponse>> GetTicketEventsAsync(
        Guid ticketId,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        var ticket = await _ticketRepository.GetByIdAsync(ticketId, cancellationToken)
            ?? throw ServiceException.NotFound($"Ticket {ticketId} was not found.");

        await EnsureTicketReadAccessAsync(ticket, actorId, actorRole, cancellationToken);

        var events = await _ticketRepository.GetEventsAsync(ticketId, cancellationToken);
        return events.Select(MapToEventResponse).ToList();
    }

    public async Task<TicketResponse> UpdateStatusAsync(
        Guid ticketId,
        UpdateTicketStatusRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        var ticket = await _ticketRepository.GetByIdAsync(ticketId, cancellationToken)
            ?? throw ServiceException.NotFound($"Ticket {ticketId} was not found.");

        if (ticket.BlocksDelivery && request.TargetStatus == TicketStatus.Resolved)
        {
            if (!request.NextAction.HasValue || !Enum.IsDefined(request.NextAction.Value))
                throw ServiceException.BadRequest("Choose RetryDelivery or ReturnParcel for a blocking ticket.");
            ticket.NextAction = request.NextAction;
        }
        await ApplyStatusTransitionAsync(
            ticket,
            request.TargetStatus,
            request.Reason,
            request.Resolution,
            request.ExpectedVersion,
            actorId,
            actorRole,
            cancellationToken);

        if (ticket.BlocksDelivery && ticket.Status == TicketStatus.Resolved && ticket.NextAction == DeliveryResolutionAction.ReturnParcel)
            await _returns.InitiateAsync(ticket, actorId, request.Resolution!, cancellationToken);
        await SaveWithTicketNumberRetryAsync(ticket, cancellationToken);

        _logger.LogInformation(
            "Updated ticket {TicketNumber} ({TicketId}) status to {Status} by {ActorRole} {ActorId}",
            ticket.TicketNumber, ticket.Id, ticket.Status, actorRole, actorId);

        return MapToResponse(ticket);
    }

    public async Task<TicketResponse> ReopenTicketAsync(
        Guid ticketId,
        ReopenTicketRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        var ticket = await _ticketRepository.GetByIdAsync(ticketId, cancellationToken)
            ?? throw ServiceException.NotFound($"Ticket {ticketId} was not found.");

        await EnsureTicketReadAccessAsync(ticket, actorId, actorRole, cancellationToken);

        await ApplyStatusTransitionAsync(
            ticket,
            TicketStatus.Reopened,
            request.Reason,
            resolution: null,
            expectedVersion: null,
            actorId,
            actorRole,
            cancellationToken);

        await SaveWithTicketNumberRetryAsync(ticket, cancellationToken);

        _logger.LogInformation(
            "Reopened ticket {TicketNumber} ({TicketId}) by {ActorRole} {ActorId}",
            ticket.TicketNumber, ticket.Id, actorRole, actorId);

        return MapToResponse(ticket);
    }

    public async Task<TicketResponse> AssignTicketAsync(
        Guid ticketId,
        AssignTicketRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        if (request.AgentId == Guid.Empty)
        {
            throw ServiceException.BadRequest("AgentId cannot be empty.");
        }

        var ticket = await _ticketRepository.GetByIdAsync(ticketId, cancellationToken)
            ?? throw ServiceException.NotFound($"Ticket {ticketId} was not found.");

        if (ticket.Status == TicketStatus.Closed)
        {
            throw ServiceException.BadRequest("Cannot assign a closed ticket. Reopen it first.");
        }

        if (ticket.AssignedAgentId == request.AgentId)
        {
            throw ServiceException.BadRequest($"Ticket is already assigned to agent {request.AgentId}.");
        }

        var now = DateTime.UtcNow;
        var previousAgentId = ticket.AssignedAgentId;
        var isReassignment = previousAgentId.HasValue;

        var activeAssignment = await _ticketRepository.GetActiveAssignmentAsync(ticketId, cancellationToken);
        if (activeAssignment is not null)
        {
            activeAssignment.UnassignedAt = now;
        }

        await _ticketRepository.AddAssignmentAsync(new TicketAssignment
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            AssignedToAgentId = request.AgentId,
            AssignedByUserId = actorId,
            AssignedAt = now,
            Reason = request.Reason?.Trim()
        }, cancellationToken);

        ticket.AssignedAgentId = request.AgentId;
        ticket.UpdatedAt = now;
        _ticketRepository.IncrementVersion(ticket);

        var eventType = isReassignment ? TicketEventType.Reassigned : TicketEventType.Assigned;
        var reasonSuffix = string.IsNullOrWhiteSpace(request.Reason)
            ? string.Empty
            : $" Reason: {request.Reason.Trim()}";
        var description = isReassignment
            ? $"Ticket reassigned from agent {previousAgentId} to agent {request.AgentId}.{reasonSuffix}"
            : $"Ticket assigned to agent {request.AgentId}.{reasonSuffix}";

        await _ticketRepository.AddEventAsync(new TicketEvent
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            EventType = eventType,
            Description = description,
            ActorId = actorId,
            ActorRole = actorRole,
            Metadata = JsonSerializer.Serialize(new
            {
                previousAgentId,
                newAgentId = request.AgentId,
                reason = request.Reason?.Trim()
            }),
            CreatedAt = now
        }, cancellationToken);

        await SaveWithTicketNumberRetryAsync(ticket, cancellationToken);

        _logger.LogInformation(
            "Ticket {TicketNumber} ({TicketId}) {Action} to agent {AgentId} by {ActorRole} {ActorId}",
            ticket.TicketNumber, ticket.Id, isReassignment ? "reassigned" : "assigned", request.AgentId, actorRole, actorId);

        return MapToResponse(ticket);
    }

    public async Task<TicketResponse> UnassignTicketAsync(
        Guid ticketId,
        string? reason,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        var ticket = await _ticketRepository.GetByIdAsync(ticketId, cancellationToken)
            ?? throw ServiceException.NotFound($"Ticket {ticketId} was not found.");

        if (!ticket.AssignedAgentId.HasValue)
        {
            throw ServiceException.BadRequest("Ticket is not currently assigned to any agent.");
        }

        var now = DateTime.UtcNow;
        var previousAgentId = ticket.AssignedAgentId.Value;

        var activeAssignment = await _ticketRepository.GetActiveAssignmentAsync(ticketId, cancellationToken);
        if (activeAssignment is not null)
        {
            activeAssignment.UnassignedAt = now;
        }

        ticket.AssignedAgentId = null;
        ticket.UpdatedAt = now;
        _ticketRepository.IncrementVersion(ticket);

        var reasonSuffix = string.IsNullOrWhiteSpace(reason)
            ? string.Empty
            : $" Reason: {reason.Trim()}";

        await _ticketRepository.AddEventAsync(new TicketEvent
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            EventType = TicketEventType.Assigned,
            Description = $"Ticket unassigned from agent {previousAgentId}.{reasonSuffix}",
            ActorId = actorId,
            ActorRole = actorRole,
            Metadata = JsonSerializer.Serialize(new
            {
                action = "Unassigned",
                previousAgentId,
                newAgentId = (Guid?)null,
                reason = reason?.Trim()
            }),
            CreatedAt = now
        }, cancellationToken);

        await SaveWithTicketNumberRetryAsync(ticket, cancellationToken);

        _logger.LogInformation(
            "Ticket {TicketNumber} ({TicketId}) unassigned from agent {PreviousAgentId} by {ActorRole} {ActorId}",
            ticket.TicketNumber, ticket.Id, previousAgentId, actorRole, actorId);

        return MapToResponse(ticket);
    }

    public async Task<IReadOnlyList<TicketAssignmentResponse>> GetAssignmentHistoryAsync(
        Guid ticketId,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        var ticket = await _ticketRepository.GetByIdAsync(ticketId, cancellationToken)
            ?? throw ServiceException.NotFound($"Ticket {ticketId} was not found.");

        await EnsureTicketReadAccessAsync(ticket, actorId, actorRole, cancellationToken);

        var assignments = await _ticketRepository.GetAssignmentsAsync(ticketId, cancellationToken);
        return assignments.Select(a => new TicketAssignmentResponse
        {
            Id = a.Id,
            TicketId = a.TicketId,
            AssignedToAgentId = a.AssignedToAgentId,
            AssignedByUserId = a.AssignedByUserId,
            AssignedAt = a.AssignedAt,
            UnassignedAt = a.UnassignedAt,
            Reason = a.Reason
        }).ToList();
    }

    public async Task<TicketEventResponse> AddCommentAsync(
        Guid ticketId,
        AddTicketCommentRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        var ticket = await _ticketRepository.GetByIdAsync(ticketId, cancellationToken)
            ?? throw ServiceException.NotFound($"Ticket {ticketId} was not found.");

        await EnsureTicketReadAccessAsync(ticket, actorId, actorRole, cancellationToken);

        var now = DateTime.UtcNow;
        ticket.UpdatedAt = now;
        _ticketRepository.IncrementVersion(ticket);

        var ticketEvent = new TicketEvent
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            EventType = TicketEventType.CommentAdded,
            Description = request.Comment.Trim(),
            ActorId = actorId,
            ActorRole = actorRole,
            CreatedAt = now
        };

        await _ticketRepository.AddEventAsync(ticketEvent, cancellationToken);
        await _ticketRepository.SaveChangesAsync(cancellationToken);

        return MapToEventResponse(ticketEvent);
    }

    public async Task<TicketEventResponse> LinkEvidenceAsync(
        Guid ticketId,
        LinkEvidenceRequest request,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken = default)
    {
        var ticket = await _ticketRepository.GetByIdAsync(ticketId, cancellationToken)
            ?? throw ServiceException.NotFound($"Ticket {ticketId} was not found.");

        await EnsureTicketReadAccessAsync(ticket, actorId, actorRole, cancellationToken);

        var alreadyLinked = await _ticketRepository.EvidenceReferenceExistsAsync(
            ticketId,
            request.EvidenceId,
            cancellationToken);

        if (alreadyLinked)
        {
            throw ServiceException.Conflict(
                $"Evidence {request.EvidenceId} is already linked to ticket {ticketId}.");
        }

        var isValidEvidence = await _attemptClient.ValidateEvidenceOwnershipAsync(
            request.EvidenceId,
            ticket.ShipmentId,
            request.DeliveryAttemptId ?? ticket.DeliveryAttemptId,
            cancellationToken);

        if (!isValidEvidence)
        {
            throw ServiceException.BadRequest(
                $"Evidence {request.EvidenceId} does not exist or does not belong to shipment {ticket.ShipmentId}.");
        }

        var now = DateTime.UtcNow;
        ticket.UpdatedAt = now;
        _ticketRepository.IncrementVersion(ticket);

        await _ticketRepository.AddEvidenceReferenceAsync(new TicketEvidenceReference
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            EvidenceId = request.EvidenceId,
            DeliveryAttemptId = request.DeliveryAttemptId,
            Notes = request.Notes?.Trim(),
            LinkedByUserId = actorId,
            CreatedAt = now
        }, cancellationToken);

        var ticketEvent = new TicketEvent
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            EventType = TicketEventType.EvidenceLinked,
            Description = string.IsNullOrWhiteSpace(request.Notes)
                ? $"Linked evidence {request.EvidenceId}."
                : $"Linked evidence {request.EvidenceId}: {request.Notes.Trim()}",
            ActorId = actorId,
            ActorRole = actorRole,
            Metadata = JsonSerializer.Serialize(new
            {
                evidenceId = request.EvidenceId,
                deliveryAttemptId = request.DeliveryAttemptId,
                notes = request.Notes?.Trim()
            }),
            CreatedAt = now
        };

        await _ticketRepository.AddEventAsync(ticketEvent, cancellationToken);
        await _ticketRepository.SaveChangesAsync(cancellationToken);

        return MapToEventResponse(ticketEvent);
    }

    private async Task ApplyStatusTransitionAsync(
        Ticket ticket,
        TicketStatus targetStatus,
        string? reason,
        string? resolution,
        int? expectedVersion,
        Guid actorId,
        string actorRole,
        CancellationToken cancellationToken)
    {
        if (ticket.BlocksDelivery && targetStatus == TicketStatus.Closed && ticket.Status != TicketStatus.Resolved)
            throw ServiceException.BadRequest("Resolve the blocking ticket with a next action before closing it.");
        if (ticket.BlocksDelivery && targetStatus == TicketStatus.Resolved && ticket.NextAction is null)
            throw ServiceException.BadRequest("A blocking ticket requires a next action.");
        var previousStatus = ticket.Status;
        if (previousStatus == targetStatus)
        {
            throw ServiceException.BadRequest($"Ticket is already in {targetStatus} status.");
        }

        if (!AllowedTransitions.TryGetValue(previousStatus, out var allowed) || !allowed.Contains(targetStatus))
        {
            throw ServiceException.BadRequest(
                $"Invalid status transition from {previousStatus} to {targetStatus}.");
        }

        if (targetStatus == TicketStatus.Resolved && string.IsNullOrWhiteSpace(resolution))
        {
            throw ServiceException.BadRequest(
                "Resolution is required when transitioning a ticket to Resolved.");
        }

        var now = DateTime.UtcNow;
        ticket.Status = targetStatus;
        ticket.UpdatedAt = now;

        if (targetStatus == TicketStatus.Resolved)
        {
            ticket.Resolution = resolution!.Trim();
            ticket.ResolvedAt = now;
        }
        else if (targetStatus == TicketStatus.Closed)
        {
            ticket.ClosedAt = now;
        }
        else if (targetStatus == TicketStatus.Reopened)
        {
            ticket.ClosedAt = null;
            ticket.NextAction = null;
        }

        _ticketRepository.IncrementVersion(ticket, expectedVersion);

        var eventType = targetStatus switch
        {
            TicketStatus.Escalated => TicketEventType.Escalated,
            TicketStatus.Resolved => TicketEventType.ResolutionRecorded,
            TicketStatus.Closed => TicketEventType.Closed,
            TicketStatus.Reopened => TicketEventType.Reopened,
            _ => TicketEventType.StatusChanged
        };

        var description = string.IsNullOrWhiteSpace(reason)
            ? $"Status changed from {previousStatus} to {targetStatus}."
            : $"Status changed from {previousStatus} to {targetStatus}: {reason.Trim()}";

        await _ticketRepository.AddEventAsync(new TicketEvent
        {
            Id = Guid.NewGuid(),
            TicketId = ticket.Id,
            EventType = eventType,
            Description = description,
            ActorId = actorId,
            ActorRole = actorRole,
            Metadata = JsonSerializer.Serialize(new
            {
                previousStatus = previousStatus.ToString(),
                newStatus = targetStatus.ToString(),
                reason = reason?.Trim(),
                resolution = targetStatus == TicketStatus.Resolved ? ticket.Resolution : null
            }),
            CreatedAt = now
        }, cancellationToken);
    }

    public async Task<int> GetTicketVersionAsync(
        Guid ticketId,
        CancellationToken cancellationToken = default)
    {
        return await _ticketRepository.GetVersionAsync(ticketId, cancellationToken);
    }

    private async Task SaveWithTicketNumberRetryAsync(Ticket ticket, CancellationToken cancellationToken)
    {
        const int maxAttempts = 3;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await _ticketRepository.SaveChangesAsync(cancellationToken);
                return;
            }
            catch (DbUpdateException ex) when (
                attempt < maxAttempts &&
                ex.InnerException?.Message.Contains("IX_Tickets_TicketNumber", StringComparison.OrdinalIgnoreCase) == true)
            {
                ticket.TicketNumber = GenerateTicketNumber(DateTime.UtcNow);
                _logger.LogWarning(
                    "TicketNumber collision detected (attempt {Attempt}/{MaxAttempts}); regenerated {TicketNumber}.",
                    attempt, maxAttempts, ticket.TicketNumber);
            }
        }
    }

    internal static string GenerateTicketNumber(DateTime utcNow)
    {
        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        return $"TKT-{utcNow:yyyyMMdd}-{suffix}";
    }

    internal static TicketSeverity ResolveDefaultSeverity(TicketType ticketType) => ticketType switch
    {
        TicketType.MissingPackage => TicketSeverity.High,
        TicketType.DamagedPackage => TicketSeverity.High,
        TicketType.IncorrectDelivery => TicketSeverity.Medium,
        TicketType.FailedDelivery => TicketSeverity.Medium,
        TicketType.DisputedDelivery => TicketSeverity.Medium,
        _ => TicketSeverity.Low
    };

    private async Task EnsureTicketReadAccessAsync(Ticket ticket, Guid actorId, string actorRole, CancellationToken cancellationToken)
    {
        if (string.Equals(actorRole, TicketRoles.Customer, StringComparison.OrdinalIgnoreCase) &&
            ticket.CustomerId != actorId)
        {
            var participants = await _shipmentClient.GetShipmentParticipantsAsync(ticket.ShipmentId, cancellationToken);
            if (participants?.ReceiverId != actorId)
            {
                throw ServiceException.Forbidden("You do not have permission to access this ticket.");
            }
        }

        if (string.Equals(actorRole, TicketRoles.Driver, StringComparison.OrdinalIgnoreCase) &&
            ticket.DriverId != actorId)
        {
            throw ServiceException.Forbidden("You do not have permission to access this ticket.");
        }
    }

    internal static TicketResponse MapToResponse(Ticket ticket) => new()
    {
        TicketId = ticket.Id,
        TicketNumber = ticket.TicketNumber,
        ShipmentId = ticket.ShipmentId,
        DeliveryAttemptId = ticket.DeliveryAttemptId,
        CustomerId = ticket.CustomerId,
        DriverId = ticket.DriverId,
        Source = ticket.Source,
        TicketType = ticket.TicketType,
        Severity = ticket.Severity,
        Status = ticket.Status,
        Title = ticket.Title,
        Description = ticket.Description,
        MatchingRuleId = ticket.MatchingRuleId,
        AssignedAgentId = ticket.AssignedAgentId,
        Resolution = ticket.Resolution,
        BlocksDelivery = ticket.BlocksDelivery, NextAction = ticket.NextAction,
        CreatedAt = ticket.CreatedAt,
        UpdatedAt = ticket.UpdatedAt,
        ResolvedAt = ticket.ResolvedAt,
        ClosedAt = ticket.ClosedAt
    };

    private static TicketListItemResponse MapToListItemResponse(Ticket ticket) => new()
    {
        TicketId = ticket.Id, BlocksDelivery = ticket.BlocksDelivery, NextAction = ticket.NextAction,
        TicketNumber = ticket.TicketNumber,
        ShipmentId = ticket.ShipmentId,
        TicketType = ticket.TicketType,
        Severity = ticket.Severity,
        Status = ticket.Status,
        Title = ticket.Title,
        CreatedAt = ticket.CreatedAt,
        AssignedAgentId = ticket.AssignedAgentId
    };

    internal static TicketEventResponse MapToEventResponse(TicketEvent ticketEvent) => new()
    {
        EventId = ticketEvent.Id,
        EventType = ticketEvent.EventType,
        Description = ticketEvent.Description,
        ActorId = ticketEvent.ActorId,
        ActorRole = ticketEvent.ActorRole,
        Metadata = ticketEvent.Metadata,
        CreatedAt = ticketEvent.CreatedAt
    };
}
