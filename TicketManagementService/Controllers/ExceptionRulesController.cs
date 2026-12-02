using Docket.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TicketManagementService.DTOs.Requests;
using TicketManagementService.DTOs.Responses;
using TicketManagementService.Security;
using TicketManagementService.Services.Interfaces;

namespace TicketManagementService.Controllers;

[ApiController]
[Route("api/v1/exception-rules")]
[Authorize]
public class ExceptionRulesController : ControllerBase
{
    private readonly IExceptionRuleService _ruleService;

    public ExceptionRulesController(IExceptionRuleService ruleService)
    {
        _ruleService = ruleService;
    }

    [HttpPost]
    [Authorize(Roles = TicketRoles.Administrator)]
    [ProducesResponseType(typeof(ExceptionRuleResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ExceptionRuleResponse>> CreateRule(
        [FromBody] CreateExceptionRuleRequest request,
        CancellationToken cancellationToken)
    {
        var actorId = GetCurrentUserId();
        if (actorId is null)
            return Unauthorized();

        var response = await _ruleService.CreateRuleAsync(request, actorId.Value, cancellationToken);
        return CreatedAtAction(nameof(GetRuleById), new { id = response.Id }, response);
    }

    [HttpGet]
    [Authorize(Roles = TicketRoles.SupportStaff)]
    [ProducesResponseType(typeof(IReadOnlyList<ExceptionRuleResponse>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<ExceptionRuleResponse>>> GetRules(
        [FromQuery] bool? activeOnly,
        CancellationToken cancellationToken)
    {
        var response = await _ruleService.GetRulesAsync(activeOnly, cancellationToken);
        return Ok(response);
    }

    [HttpGet("{id:guid}")]
    [Authorize(Roles = "SupportAgent,Administrator")]
    [ProducesResponseType(typeof(ExceptionRuleResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ExceptionRuleResponse>> GetRuleById(
        Guid id,
        CancellationToken cancellationToken)
    {
        var response = await _ruleService.GetRuleByIdAsync(id, cancellationToken);
        return Ok(response);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Roles = "Administrator")]
    [ProducesResponseType(typeof(ExceptionRuleResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ExceptionRuleResponse>> UpdateRule(
        Guid id,
        [FromBody] UpdateExceptionRuleRequest request,
        CancellationToken cancellationToken)
    {
        var actorId = GetCurrentUserId();
        if (actorId is null)
            return Unauthorized();

        var response = await _ruleService.UpdateRuleAsync(id, request, actorId.Value, cancellationToken);
        return Ok(response);
    }

    [HttpPatch("{id:guid}/deactivate")]
    [Authorize(Roles = "Administrator")]
    [ProducesResponseType(typeof(ExceptionRuleResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ExceptionRuleResponse>> DeactivateRule(
        Guid id,
        CancellationToken cancellationToken)
    {
        var actorId = GetCurrentUserId();
        if (actorId is null)
            return Unauthorized();

        var response = await _ruleService.DeactivateRuleAsync(id, actorId.Value, cancellationToken);
        return Ok(response);
    }

    private Guid? GetCurrentUserId()
    {
        var rawId = User.GetUserId();
        return Guid.TryParse(rawId, out var userId) ? userId : null;
    }
}
