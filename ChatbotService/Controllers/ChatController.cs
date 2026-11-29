using System.Net.Http.Headers;
using ChatbotService.DTOs;
using ChatbotService.Services.Interfaces;
using Docket.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ChatbotService.Controllers;

[ApiController]
[Route("api/chat")]
[Authorize]
public class ChatController : ControllerBase
{
    private readonly IChatService _chatService;
    private readonly ILogger<ChatController> _logger;

    public ChatController(
        IChatService chatService,
        ILogger<ChatController> logger)
    {
        _chatService = chatService;
        _logger = logger;
    }

    [HttpPost("messages")]
    public async Task<ActionResult<SendMessageResponse>> SendMessage(
        [FromBody] SendMessageRequest request,
        CancellationToken cancellationToken)
    {
        var customerId = GetCustomerId();

        if (customerId == null)
        {
            _logger.LogWarning("Chat request rejected: missing or invalid customer identifier claim");
            return Unauthorized();
        }

        if (!AuthenticationHeaderValue.TryParse(
                Request.Headers.Authorization.ToString(),
                out var authorization)
            || !string.Equals(
                authorization.Scheme,
                "Bearer",
                StringComparison.OrdinalIgnoreCase)
            || string.IsNullOrWhiteSpace(authorization.Parameter))
        {
            _logger.LogWarning(
                "Chat request rejected for customer {CustomerId}: missing bearer token",
                customerId.Value);
            return Unauthorized();
        }

        using var scope = _logger.BeginScope(new Dictionary<string, object>
        {
            ["CorrelationId"] = HttpContext.TraceIdentifier,
            ["CustomerId"] = customerId.Value
        });

        _logger.LogInformation(
            "Handling chat message request for customer {CustomerId}",
            customerId.Value);

        var response = await _chatService.SendMessageAsync(
            customerId.Value,
            request,
            authorization.Parameter,
            cancellationToken);

        return Ok(response);
    }

    [HttpGet("history")]
    public async Task<ActionResult<ChatHistoryResponse>> GetHistory(
        CancellationToken cancellationToken)
    {
        var customerId = GetCustomerId();

        if (customerId == null)
        {
            _logger.LogWarning("Chat history request rejected: missing or invalid customer identifier claim");
            return Unauthorized();
        }

        _logger.LogInformation(
            "Retrieving chat history for customer {CustomerId}",
            customerId.Value);

        var response = await _chatService.GetHistoryAsync(
            customerId.Value,
            cancellationToken);

        return Ok(response);
    }

    private Guid? GetCustomerId()
    {
        return Guid.TryParse(User.GetUserId(), out var customerId)
            ? customerId
            : null;
    }
}
