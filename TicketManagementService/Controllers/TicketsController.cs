using Docket.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TicketManagementService.DTOs.Common;
using TicketManagementService.DTOs.Requests;
using TicketManagementService.DTOs.Responses;
using TicketManagementService.Security;
using TicketManagementService.Services.Interfaces;

namespace TicketManagementService.Controllers;

[ApiController]
[Route("api/v1/tickets")]
[Authorize]
public class TicketsController : ControllerBase
{
    private readonly ITicketService _ticketService;

    public TicketsController(ITicketService ticketService)
    {
        _ticketService = ticketService;
    }

    [HttpPost]
    [Authorize(Roles = TicketRoles.TicketCreators)]
    [ProducesResponseType(typeof(TicketResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<TicketResponse>> CreateTicket(
        [FromBody] CreateTicketRequest request,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.CreateTicketAsync(
            request,
            actorId.Value,
            actorRole,
            cancellationToken);

        await SetETagHeaderAsync(response.TicketId, cancellationToken);
        return CreatedAtAction(
            nameof(GetTicketById),
            new { id = response.TicketId },
            response);
    }

    [HttpPost("assistant-escalation")]
    [Authorize(Roles = TicketRoles.TicketCreators)]
    [ProducesResponseType(typeof(TicketResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<TicketResponse>> CreateFromAssistant(
        [FromBody] CreateTicketFromAssistantRequest request,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.CreateFromAssistantAsync(
            request,
            actorId.Value,
            actorRole,
            cancellationToken);

        return CreatedAtAction(
            nameof(GetTicketById),
            new { id = response.TicketId },
            response);
    }

    [HttpGet]
    [Authorize(Roles = TicketRoles.TicketCreators)]
    [ProducesResponseType(typeof(PagedResponse<TicketListItemResponse>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResponse<TicketListItemResponse>>> GetTickets(
        [FromQuery] TicketQueryParameters query,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.GetTicketsAsync(
            query,
            actorId.Value,
            actorRole,
            cancellationToken);

        return Ok(response);
    }

    [HttpGet("{id:guid}")]
    [Authorize(Roles = TicketRoles.AllTicketParticipants)]
    [ProducesResponseType(typeof(TicketDetailResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TicketDetailResponse>> GetTicketById(
        Guid id,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.GetTicketByIdAsync(
            id,
            actorId.Value,
            actorRole,
            cancellationToken);

        await SetETagHeaderAsync(id, cancellationToken);
        return Ok(response);
    }

    [HttpGet("{id:guid}/events")]
    [Authorize(Roles = TicketRoles.AllTicketParticipants)]
    [ProducesResponseType(typeof(IReadOnlyList<TicketEventResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<TicketEventResponse>>> GetTicketEvents(
        Guid id,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.GetTicketEventsAsync(
            id,
            actorId.Value,
            actorRole,
            cancellationToken);

        return Ok(response);
    }

    [HttpPut("{id:guid}/status")]
    [Authorize(Roles = TicketRoles.SupportStaff)]
    [ProducesResponseType(typeof(TicketResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<TicketResponse>> UpdateStatus(
        Guid id,
        [FromBody] UpdateTicketStatusRequest request,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        if (!request.ExpectedVersion.HasValue && TryParseIfMatchVersion(out var ifMatchVersion))
        {
            request.ExpectedVersion = ifMatchVersion;
        }

        var response = await _ticketService.UpdateStatusAsync(
            id,
            request,
            actorId.Value,
            actorRole,
            cancellationToken);

        await SetETagHeaderAsync(id, cancellationToken);
        return Ok(response);
    }

    [HttpPost("{id:guid}/reopen")]
    [Authorize(Roles = TicketRoles.TicketCreators)]
    [ProducesResponseType(typeof(TicketResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TicketResponse>> ReopenTicket(
        Guid id,
        [FromBody] ReopenTicketRequest request,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.ReopenTicketAsync(
            id,
            request,
            actorId.Value,
            actorRole,
            cancellationToken);

        return Ok(response);
    }

    [HttpPost("{id:guid}/comments")]
    [Authorize(Roles = TicketRoles.AllTicketParticipants)]
    [ProducesResponseType(typeof(TicketEventResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TicketEventResponse>> AddComment(
        Guid id,
        [FromBody] AddTicketCommentRequest request,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.AddCommentAsync(
            id,
            request,
            actorId.Value,
            actorRole,
            cancellationToken);

        return StatusCode(StatusCodes.Status201Created, response);
    }

    [HttpPost("{id:guid}/evidence")]
    [Authorize(Roles = TicketRoles.AllTicketParticipants)]
    [ProducesResponseType(typeof(TicketEventResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<TicketEventResponse>> LinkEvidence(
        Guid id,
        [FromBody] LinkEvidenceRequest request,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.LinkEvidenceAsync(
            id,
            request,
            actorId.Value,
            actorRole,
            cancellationToken);

        return StatusCode(StatusCodes.Status201Created, response);
    }

    [HttpPut("{id:guid}/assignee")]
    [Authorize(Roles = TicketRoles.SupportStaff)]
    [ProducesResponseType(typeof(TicketResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TicketResponse>> AssignTicket(
        Guid id,
        [FromBody] AssignTicketRequest request,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.AssignTicketAsync(
            id,
            request,
            actorId.Value,
            actorRole,
            cancellationToken);

        return Ok(response);
    }

    [HttpDelete("{id:guid}/assignee")]
    [Authorize(Roles = TicketRoles.SupportStaff)]
    [ProducesResponseType(typeof(TicketResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<TicketResponse>> UnassignTicket(
        Guid id,
        [FromQuery] string? reason,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.UnassignTicketAsync(
            id,
            reason,
            actorId.Value,
            actorRole,
            cancellationToken);

        return Ok(response);
    }

    [HttpGet("{id:guid}/assignments")]
    [Authorize(Roles = TicketRoles.SupportStaff)]
    [ProducesResponseType(typeof(IReadOnlyList<TicketAssignmentResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<TicketAssignmentResponse>>> GetAssignmentHistory(
        Guid id,
        CancellationToken cancellationToken)
    {
        var (actorId, actorRole) = GetActorContext();
        if (actorId is null || actorRole is null)
            return Unauthorized();

        var response = await _ticketService.GetAssignmentHistoryAsync(
            id,
            actorId.Value,
            actorRole,
            cancellationToken);

        return Ok(response);
    }

    private async Task SetETagHeaderAsync(Guid ticketId, CancellationToken cancellationToken)
    {
        var version = await _ticketService.GetTicketVersionAsync(ticketId, cancellationToken);
        Response.Headers.ETag = $"\"{Math.Max(1, version)}\"";
    }

    private bool TryParseIfMatchVersion(out int version)
    {
        version = 0;
        var raw = Request.Headers.IfMatch.FirstOrDefault();
        if (string.IsNullOrWhiteSpace(raw))
            return false;

        var trimmed = raw.Trim().TrimStart('W', '/').Trim('"');
        return int.TryParse(trimmed, out version) && version > 0;
    }

    private (Guid? UserId, string? Role) GetActorContext()
    {
        var rawId = User.GetUserId();
        var role = User.GetRole();
        return Guid.TryParse(rawId, out var userId) && !string.IsNullOrWhiteSpace(role)
            ? (userId, role)
            : (null, null);
    }
}
