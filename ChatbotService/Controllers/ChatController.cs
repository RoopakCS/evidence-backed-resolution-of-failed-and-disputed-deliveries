using System.ComponentModel.DataAnnotations;
using System.Net.Http.Headers;
using System.Text.Json;
using ChatbotService.DTOs;
using ChatbotService.Services.Interfaces;
using Docket.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;

namespace ChatbotService.Controllers;

[ApiController]
[Route("api/chat")]
[Authorize]
public class ChatController : ControllerBase
{
    private static readonly JsonSerializerOptions SseJsonOptions = new(JsonSerializerDefaults.Web);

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
        if (!TryGetAuthenticatedContext(out var customerId, out var accessToken))
        {
            return Unauthorized();
        }

        using var scope = _logger.BeginScope(new Dictionary<string, object>
        {
            ["CorrelationId"] = HttpContext.TraceIdentifier,
            ["CustomerId"] = customerId
        });

        _logger.LogInformation(
            "Handling chat message request for customer {CustomerId}",
            customerId);

        var response = await _chatService.SendMessageAsync(
            customerId,
            request,
            accessToken,
            cancellationToken);

        return Ok(response);
    }

    [HttpPost("messages/stream")]
    public async Task SendMessageStream(
        [FromBody] SendMessageRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetAuthenticatedContext(out var customerId, out var accessToken))
        {
            Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        using var scope = _logger.BeginScope(new Dictionary<string, object>
        {
            ["CorrelationId"] = HttpContext.TraceIdentifier,
            ["CustomerId"] = customerId
        });

        _logger.LogInformation(
            "Handling streaming chat message request for customer {CustomerId}",
            customerId);

        Response.StatusCode = StatusCodes.Status200OK;
        Response.Headers.ContentType = "text/event-stream; charset=utf-8";
        Response.Headers.CacheControl = "no-cache, no-store";
        Response.Headers["X-Accel-Buffering"] = "no";
        HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();

        using var writeLock = new SemaphoreSlim(1, 1);

        async Task WriteSseEventAsync(string eventName, object payload, CancellationToken ct)
        {
            var json = JsonSerializer.Serialize(payload, SseJsonOptions);
            await writeLock.WaitAsync(ct);
            try
            {
                await Response.WriteAsync($"event: {eventName}\ndata: {json}\n\n", ct);
                await Response.Body.FlushAsync(ct);
            }
            finally
            {
                writeLock.Release();
            }
        }

        try
        {
            var response = await _chatService.SendMessageAsync(
                customerId,
                request,
                accessToken,
                async toolEvent =>
                {
                    object payload = toolEvent.EventType == "tool_status"
                        ? new { toolName = toolEvent.ToolName, message = toolEvent.Message }
                        : new { toolName = toolEvent.ToolName };

                    await WriteSseEventAsync(toolEvent.EventType, payload, cancellationToken);
                },
                cancellationToken);

            await WriteSseEventAsync("final_response", response, cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            _logger.LogDebug(
                "Streaming chat request cancelled by client for customer {CustomerId}",
                customerId);
        }
        catch (Exception ex)
        {
            _logger.LogError(
                ex,
                "Unexpected error during streaming chat request for customer {CustomerId}",
                customerId);

            if (!cancellationToken.IsCancellationRequested)
            {
                await WriteSseEventAsync(
                    "error",
                    new { message = "An unexpected error occurred while processing your message. Please try again." },
                    cancellationToken);
            }
        }
    }

    private bool TryGetAuthenticatedContext(out Guid customerId, out string accessToken)
    {
        var parsedCustomerId = GetCustomerId();
        if (parsedCustomerId == null)
        {
            _logger.LogWarning("Chat request rejected: missing or invalid customer identifier claim");
            customerId = Guid.Empty;
            accessToken = string.Empty;
            return false;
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
                parsedCustomerId.Value);
            customerId = Guid.Empty;
            accessToken = string.Empty;
            return false;
        }

        customerId = parsedCustomerId.Value;
        accessToken = authorization.Parameter;
        return true;
    }

    [HttpGet("history")]
    public async Task<ActionResult<ChatHistoryResponse>> GetHistory(
        CancellationToken cancellationToken,
        [FromQuery, Range(1, 100)] int? pageSize = null,
        [FromQuery] Guid? beforeMessageId = null)
    {
        if (!TryGetAuthenticatedContext(out var customerId, out var accessToken))
        {
            _logger.LogWarning("Chat history request rejected: missing or invalid customer identifier claim");
            return Unauthorized();
        }

        _logger.LogInformation(
            "Retrieving chat history for customer {CustomerId}",
            customerId);

        if (beforeMessageId.HasValue && !pageSize.HasValue)
            return BadRequest("pageSize is required when using beforeMessageId.");

        var response = pageSize.HasValue
            ? await _chatService.GetHistoryPageAsync(customerId, pageSize.Value, beforeMessageId, accessToken, cancellationToken)
            : await _chatService.GetHistoryAsync(customerId, accessToken, cancellationToken);

        return Ok(response);
    }

    private Guid? GetCustomerId()
    {
        return Guid.TryParse(User.GetUserId(), out var customerId)
            ? customerId
            : null;
    }
}
