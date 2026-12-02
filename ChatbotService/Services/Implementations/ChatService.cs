using System.Text.Json;
using System.Text.RegularExpressions;
using ChatbotService.AI;
using ChatbotService.Configuration;
using ChatbotService.DTOs;
using ChatbotService.DTOs.Groq;
using ChatbotService.Enums;
using ChatbotService.Exceptions;
using ChatbotService.Models;
using ChatbotService.Repositories.Interfaces;
using ChatbotService.Services.Interfaces;
using ChatbotService.Tools;
using ChatbotService.Tools.DeliveryAttemptTools;
using Microsoft.Extensions.Options;

namespace ChatbotService.Services.Implementations;

public partial class ChatService : IChatService
{
    private const int MaxToolCallRounds = 5;
    private const string ToolFailureFallbackJson =
        "{\"error\":\"tool_execution_failed\",\"message\":\"The requested information could not be retrieved.\"}";
    private const string ToolCallLimitResponse =
        "I couldn't complete that request because it required too many tool calls.";
    private const string MalformedToolCallResponse =
        "I couldn't complete that request because the tool response was invalid.";

    private static readonly IReadOnlyDictionary<string, string> ToolStatusMessages =
        new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["get_my_shipments"] = "Getting your shipment details...",
            ["get_delivery_attempt_history"] = "Finding delivery attempts...",
            ["get_delivery_evidence"] = "Getting confirmed delivery evidence...",
            ["get_delivery_instructions"] = "Checking delivery instructions..."
        };

    private static string GetToolStatusMessage(string toolName) =>
        ToolStatusMessages.TryGetValue(toolName, out var message)
            ? message
            : "Gathering information...";

    private readonly IConversationRepository _conversationRepository;
    private readonly IMessageRepository _messageRepository;
    private readonly GroqClient _groqClient;
    private readonly PromptLoader _promptLoader;
    private readonly ToolRegistry _toolRegistry;
    private readonly ToolExecutor _toolExecutor;
    private readonly ChatbotSettings _chatbotSettings;
    private readonly GroqSettings _groqSettings;
    private readonly ILogger<ChatService> _logger;

    public ChatService(
        IConversationRepository conversationRepository,
        IMessageRepository messageRepository,
        GroqClient groqClient,
        PromptLoader promptLoader,
        ToolRegistry toolRegistry,
        ToolExecutor toolExecutor,
        IOptions<ChatbotSettings> chatbotSettings,
        IOptions<GroqSettings> groqSettings,
        ILogger<ChatService> logger)
    {
        _conversationRepository = conversationRepository;
        _messageRepository = messageRepository;
        _groqClient = groqClient;
        _promptLoader = promptLoader;
        _toolRegistry = toolRegistry;
        _toolExecutor = toolExecutor;
        _chatbotSettings = chatbotSettings.Value;
        _groqSettings = groqSettings.Value;
        _logger = logger;
    }

    public Task<SendMessageResponse> SendMessageAsync(
        Guid customerId,
        SendMessageRequest request,
        string accessToken,
        CancellationToken cancellationToken = default)
        => SendMessageAsync(
            customerId,
            request,
            accessToken,
            onToolStatus: null,
            cancellationToken);

    public async Task<SendMessageResponse> SendMessageAsync(
        Guid customerId,
        SendMessageRequest request,
        string accessToken,
        Func<ToolExecutionEvent, Task>? onToolStatus,
        CancellationToken cancellationToken = default)
    {
        var timing = System.Diagnostics.Stopwatch.StartNew();
        var evidenceTool = _toolRegistry.GetTool("get_delivery_evidence") as GetDeliveryEvidenceTool;
        evidenceTool?.ClearAttachments();
        var conversation = await _conversationRepository
            .GetByCustomerIdAsync(customerId, cancellationToken);

        if (conversation == null)
        {
            conversation = new Conversation
            {
                CustomerId = customerId,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };

            conversation = await _conversationRepository
                .CreateAsync(conversation, cancellationToken);
        }

        using var logScope = _logger.BeginScope(new Dictionary<string, object>
        {
            ["ConversationId"] = conversation.Id,
            ["CustomerId"] = customerId
        });

        var userMessage = new Message
        {
            ConversationId = conversation.Id,
            Sender = MessageSender.User,
            Content = request.Message,
            CreatedAt = DateTime.UtcNow
        };

        userMessage = await _messageRepository.CreateAsync(userMessage, cancellationToken);
        _logger.LogInformation("Chat timing: user_persisted elapsedMs={ElapsedMs}", timing.Elapsed.TotalMilliseconds);

        var history = await _messageRepository.GetByConversationIdAsync(
            conversation.Id,
            cancellationToken);

        if (!history.Any(message => message.Id == userMessage.Id))
        {
            history.Add(userMessage);
        }

        var groqMessages = await BuildGroqMessagesAsync(
            history,
            userMessage.Id,
            request.Message,
            cancellationToken);

        string assistantContent;
        try
        {
            assistantContent = await ProcessWithToolLoopAsync(
                groqMessages,
                customerId,
                accessToken,
                onToolStatus,
                cancellationToken);
        }
        catch (GroqServiceException ex) when (onToolStatus is null)
        {
            _logger.LogError(
                ex,
                "Groq service failure during chat completion (StatusCode={StatusCode}, IsRateLimited={IsRateLimited}, IsTransient={IsTransient})",
                ex.StatusCode,
                ex.IsRateLimited,
                ex.IsTransient);

            assistantContent = ex.UserMessage;
        }

        var assistantMessage = new Message
        {
            ConversationId = conversation.Id,
            Sender = MessageSender.Assistant,
            Content = assistantContent,
            EvidenceReferencesJson = evidenceTool is { Attachments.Count: > 0 }
                ? JsonSerializer.Serialize(evidenceTool.Attachments.Select(a => new EvidenceReference(a.EvidenceId, a.AttemptId)).Distinct())
                : null,
            CreatedAt = DateTime.UtcNow
        };

        assistantMessage = await _messageRepository
            .CreateAsync(assistantMessage, cancellationToken);
        _logger.LogInformation("Chat timing: final_persisted elapsedMs={ElapsedMs}", timing.Elapsed.TotalMilliseconds);

        conversation.UpdatedAt = DateTime.UtcNow;

        await _conversationRepository.UpdateAsync(conversation, cancellationToken);

        var assistantResponse = MapToMessageResponse(assistantMessage);
        assistantResponse.Attachments = evidenceTool?.Attachments.ToArray() ?? [];
        return new SendMessageResponse
        {
            UserMessage = MapToMessageResponse(userMessage),
            AssistantMessage = assistantResponse
        };
    }

    public async Task<ChatHistoryResponse> GetHistoryPageAsync(
        Guid customerId,
        int pageSize,
        Guid? beforeMessageId,
        string accessToken,
        CancellationToken cancellationToken = default)
    {
        var conversation = await _conversationRepository.GetByCustomerIdAsync(customerId, cancellationToken);
        if (conversation == null) return new ChatHistoryResponse { ConversationId = Guid.Empty };

        var rows = await _messageRepository.GetHistoryPageAsync(
            conversation.Id, pageSize, beforeMessageId, cancellationToken);
        var hasMore = rows.Count > pageSize;
        var page = rows.Take(pageSize).Reverse().ToList();
        return new ChatHistoryResponse
        {
            ConversationId = conversation.Id,
            Messages = await RestoreAttachmentsAsync(page, accessToken, cancellationToken),
            HasMore = hasMore,
            NextBeforeMessageId = hasMore ? page[0].Id : null
        };
    }

    public async Task<ChatHistoryResponse> GetHistoryAsync(
        Guid customerId,
        string accessToken,
        CancellationToken cancellationToken = default)
    {
        var conversation = await _conversationRepository
            .GetByCustomerIdWithMessagesAsync(customerId, cancellationToken);

        if (conversation == null)
        {
            return new ChatHistoryResponse
            {
                ConversationId = Guid.Empty,
                Messages = []
            };
        }

        return new ChatHistoryResponse
        {
            ConversationId = conversation.Id,
            Messages = await RestoreAttachmentsAsync(conversation.Messages.OrderBy(m => m.CreatedAt).ToList(), accessToken, cancellationToken)
        };
    }

    private async Task<List<MessageResponse>> RestoreAttachmentsAsync(IReadOnlyCollection<Message> messages, string accessToken, CancellationToken ct)
    {
        var references = new Dictionary<Guid, EvidenceReference[]>();
        foreach (var message in messages.Where(m => m.Sender == MessageSender.Assistant && m.EvidenceReferencesJson is not null))
        {
            try { references[message.Id] = JsonSerializer.Deserialize<EvidenceReference[]>(message.EvidenceReferencesJson!) ?? []; }
            catch (JsonException) { _logger.LogWarning("Invalid evidence references for message {MessageId}", message.Id); }
        }
        var tool = _toolRegistry.GetTool("get_delivery_evidence") as GetDeliveryEvidenceTool;
        var fresh = tool is null || references.Count == 0
            ? Array.Empty<EvidenceAttachmentDto>()
            : await tool.RefreshAttachmentsAsync(references.Values.SelectMany(r => r), accessToken, ct);
        return messages.Select(message =>
        {
            var response = MapToMessageResponse(message);
            if (references.TryGetValue(message.Id, out var saved))
                response.Attachments = fresh.Where(a => saved.Contains(new EvidenceReference(a.EvidenceId, a.AttemptId))).ToArray();
            return response;
        }).ToList();
    }

    private async Task<List<GroqMessageDto>> BuildGroqMessagesAsync(
        IReadOnlyList<Message> history,
        Guid currentUserMessageId,
        string currentUserMessageText,
        CancellationToken cancellationToken)
    {
        var maxConversationMessages = Math.Max(1, _chatbotSettings.MaxConversationMessages);
        var recentMessages = history
            .Where(message => message.Sender is MessageSender.User or MessageSender.Assistant)
            .OrderBy(message => message.CreatedAt)
            .ThenBy(message => message.Id)
            .TakeLast(maxConversationMessages)
            .ToList();

        var systemPrompt = await _promptLoader.LoadSystemPromptAsync(cancellationToken);

        var priorMessages = recentMessages
            .Where(message => message.Id != currentUserMessageId)
            .ToList();

        var resolvedTrackingNumber = TryResolveContextualTrackingNumber(
            priorMessages,
            currentUserMessageText);

        if (resolvedTrackingNumber is not null)
        {
            _logger.LogInformation(
                "Resolved contextual shipment reference in user turn to tracking number {TrackingNumber}",
                resolvedTrackingNumber);

            systemPrompt += $"""

                CONVERSATION CONTEXT HINT:
                The customer's latest message uses a contextual reference without explicitly naming a tracking number.
                The most recently discussed tracking number in the conversation history is {resolvedTrackingNumber}.
                Treat the contextual reference as referring to {resolvedTrackingNumber}.
                Call get_my_shipments first to resolve {resolvedTrackingNumber} to its internal shipmentId UUID before invoking get_delivery_attempt_history or get_delivery_instructions.
                Never expose internal UUIDs in your reply.
                """;
        }

        var groqMessages = new List<GroqMessageDto>
        {
            new()
            {
                Role = "system",
                Content = systemPrompt
            }
        };

        groqMessages.AddRange(recentMessages.Select(message => new GroqMessageDto
        {
            Role = message.Sender == MessageSender.User ? "user" : "assistant",
            Content = message.Content
        }));

        return groqMessages;
    }

    private async Task<string> ProcessWithToolLoopAsync(
        List<GroqMessageDto> groqMessages,
        Guid customerId,
        string accessToken,
        Func<ToolExecutionEvent, Task>? onToolStatus,
        CancellationToken cancellationToken)
    {
        var toolCallRounds = 0;
        var toolDefinitions = _toolRegistry.GetToolDefinitions();
        var toolResultCache = new Dictionary<string, string>(StringComparer.Ordinal);
        string? assistantContent = null;
        var acknowledged = false;

        while (true)
        {
            var roundId = toolCallRounds + 1;
            var sequence = 0;
            if (onToolStatus is not null && acknowledged)
                await onToolStatus(new ToolExecutionEvent("processing", "generating", RoundId: roundId));
            _logger.LogInformation("Chat timing: groq_round_started round={Round} utc={Utc}", roundId, DateTimeOffset.UtcNow);
            var completionRequest = new GroqChatRequestDto
                {
                    Model = _groqSettings.Model,
                    Temperature = _groqSettings.Temperature,
                    MaxCompletionTokens = _groqSettings.MaxTokens,
                    ReasoningEffort = _groqSettings.Model.StartsWith("openai/gpt-oss-", StringComparison.OrdinalIgnoreCase) ? "low" : null,
                    Messages = groqMessages,
                    Tools = toolDefinitions.Count > 0 ? toolDefinitions : null
                };
            var groqResponse = onToolStatus is null
                ? await _groqClient.GetChatCompletionAsync(completionRequest, cancellationToken)
                : await _groqClient.GetStreamingCompletionAsync(completionRequest,
                    text => onToolStatus(new ToolExecutionEvent("text_delta", "", text, roundId, ++sequence)), cancellationToken);

            var choice = groqResponse.Choices?.FirstOrDefault();
            var assistantResponse = choice?.Message;
            _logger.LogInformation("Chat timing: groq_round_completed round={Round} finish={Finish} utc={Utc}", roundId, choice?.FinishReason, DateTimeOffset.UtcNow);

            if (assistantResponse is null)
            {
                _logger.LogWarning("Groq response contained no assistant choice message");
                break;
            }

            var toolCalls = assistantResponse.ToolCalls;
            var requestedTools = toolCalls is { Count: > 0 }
                || string.Equals(
                    choice?.FinishReason,
                    "tool_calls",
                    StringComparison.OrdinalIgnoreCase);

            if (!requestedTools)
            {
                assistantContent = assistantResponse.Content;
                if (onToolStatus is not null)
                    await onToolStatus(new ToolExecutionEvent("processing", "complete", RoundId: roundId));
                break;
            }


            if (toolCalls is not { Count: > 0 })
            {
                _logger.LogWarning("Groq returned finish_reason=tool_calls with empty tool_calls list");
                assistantContent = "I'm sorry, I couldn't retrieve the requested shipment details right now.";
                break;
            }

            if (toolCalls.Any(toolCall =>
                    toolCall is null || string.IsNullOrWhiteSpace(toolCall.Id)))
            {
                _logger.LogWarning("Groq returned a malformed tool call with a missing tool_call id");
                assistantContent = MalformedToolCallResponse;
                break;
            }

            if (toolCallRounds >= MaxToolCallRounds)
            {
                _logger.LogWarning(
                    "Exceeded maximum tool-call rounds ({MaxRounds}) for customer {CustomerId}",
                    MaxToolCallRounds,
                    customerId);
                assistantContent = ToolCallLimitResponse;
                break;
            }

            if (onToolStatus is not null)
            {
                // Promote model text before resetting the tool round; never substitute a template.
                if (!acknowledged && !string.IsNullOrWhiteSpace(assistantResponse.Content))
                    await onToolStatus(new ToolExecutionEvent("acknowledgement", "", assistantResponse.Content));
                await onToolStatus(new ToolExecutionEvent("text_reset", "", RoundId: roundId));
                if (!acknowledged && string.IsNullOrWhiteSpace(assistantResponse.Content))
                {
                    await onToolStatus(new ToolExecutionEvent("processing", "generating", RoundId: roundId));
                    var ackSequence = 0;
                    var acknowledgementResponse = await _groqClient.GetStreamingCompletionAsync(new GroqChatRequestDto
                    {
                        Model = _groqSettings.Model,
                        Temperature = _groqSettings.Temperature,
                        MaxCompletionTokens = _groqSettings.MaxTokens,
                        ReasoningEffort = _groqSettings.Model.StartsWith("openai/gpt-oss-", StringComparison.OrdinalIgnoreCase) ? "low" : null,
                        Messages = [.. groqMessages, new GroqMessageDto
                        {
                            Role = "system",
                            Content = "A lookup tool has been selected but has not run yet. Write one short contextual acknowledgement of what you are about to check, in the user's language. Be natural and lightly quirky where appropriate, but calm for serious issues. Do not claim completed work, invent findings, expose tool names, or answer the investigation yet. Output only that sentence."
                        }]
                    }, text => onToolStatus(new ToolExecutionEvent("acknowledgement_delta", "", text, Sequence: ++ackSequence)), cancellationToken);
                    var acknowledgementMessage = acknowledgementResponse.Choices[0].Message;
                    if (string.IsNullOrWhiteSpace(acknowledgementMessage.Content) || acknowledgementMessage.ToolCalls is { Count: > 0 })
                        throw new GroqServiceException(502, false, false,
                            "I couldn't prepare that response. Please try again.", "The acknowledgement request did not return text.");
                    assistantResponse.Content = acknowledgementMessage.Content;
                }
                acknowledged = true;
            }

            toolCallRounds++;

            _logger.LogInformation(
                "Processing tool-call round {Round}/{MaxRounds} with {ToolCount} call(s): {ToolNames}",
                toolCallRounds,
                MaxToolCallRounds,
                toolCalls.Count,
                string.Join(", ", toolCalls.Select(tc => tc.Function?.Name ?? "<null>")));

            groqMessages.Add(new GroqMessageDto
            {
                Role = "assistant",
                Content = assistantResponse.Content,
                ToolCalls = toolCalls
            });

            foreach (var toolCall in toolCalls)
            {
                var toolResult = await ExecuteSingleToolCallAsync(
                    toolCall,
                    customerId,
                    accessToken,
                    toolResultCache,
                    onToolStatus,
                    cancellationToken);

                groqMessages.Add(new GroqMessageDto
                {
                    Role = "tool",
                    Content = toolResult,
                    ToolCallId = toolCall.Id
                });
            }
        }

        if (string.IsNullOrWhiteSpace(assistantContent))
        {
            throw new GroqServiceException(
                StatusCodes.Status502BadGateway,
                isRateLimited: false,
                isTransient: false,
                "I'm temporarily unable to generate a response. Please try again later.",
                "Groq did not return assistant text for the chat completion.");
        }

        return assistantContent;
    }

    private async Task<string> ExecuteSingleToolCallAsync(
        GroqToolCallDto toolCall,
        Guid customerId,
        string accessToken,
        Dictionary<string, string> toolResultCache,
        Func<ToolExecutionEvent, Task>? onToolStatus,
        CancellationToken cancellationToken)
    {
        var function = toolCall.Function;
        if (function is null || string.IsNullOrWhiteSpace(function.Name))
        {
            _logger.LogWarning("Groq requested a tool call without a function name (ToolCallId={ToolCallId})", toolCall.Id);
            return JsonSerializer.Serialize(new
            {
                error = "invalid_tool_call",
                message = "Tool function name is required."
            });
        }

        if (_toolRegistry.GetTool(function.Name) is null)
        {
            _logger.LogWarning(
                "Groq requested unknown tool {ToolName} (ToolCallId={ToolCallId})",
                function.Name,
                toolCall.Id);
            return JsonSerializer.Serialize(new
            {
                error = "unknown_tool",
                message = $"Tool '{function.Name}' is not available."
            });
        }

        var rawArguments = string.IsNullOrWhiteSpace(function.Arguments)
            ? "{}"
            : function.Arguments.Trim();

        JsonDocument argumentsDocument;
        try
        {
            argumentsDocument = JsonDocument.Parse(rawArguments);
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(
                ex,
                "Malformed JSON arguments passed by Groq to tool {ToolName} (ToolCallId={ToolCallId})",
                function.Name,
                toolCall.Id);

            return JsonSerializer.Serialize(new
            {
                error = "invalid_arguments",
                message = "Tool arguments must be valid JSON matching the tool schema."
            });
        }

        using (argumentsDocument)
        {
            var cacheKey = $"{function.Name.ToLowerInvariant()}:{argumentsDocument.RootElement.GetRawText()}";
            if (toolResultCache.TryGetValue(cacheKey, out var cachedResult))
            {
                _logger.LogDebug(
                    "Returning cached result for repeated tool {ToolName} in the same turn",
                    function.Name);
                return cachedResult;
            }

            try
            {
                if (onToolStatus is not null)
                {
                    await onToolStatus(new ToolExecutionEvent(
                        "tool_status",
                        function.Name,
                        GetToolStatusMessage(function.Name)));
                }

                var toolResult = await _toolExecutor.ExecuteAsync(
                    function.Name,
                    argumentsDocument.RootElement,
                    customerId,
                    accessToken,
                    cancellationToken);

                if (string.Equals(function.Name, "get_delivery_attempt_history", StringComparison.OrdinalIgnoreCase)
                    && !IsErrorToolPayload(toolResult))
                {
                    using var historyResult = JsonDocument.Parse(toolResult);
                    if (historyResult.RootElement.TryGetProperty("attemptCount", out var count) && count.GetInt32() > 0)
                    {
                        var evidenceResult = await ExecuteSingleToolCallAsync(new GroqToolCallDto
                        {
                            Id = toolCall.Id + "_evidence",
                            Function = new GroqToolCallFunctionDto
                            {
                                Name = "get_delivery_evidence", Arguments = rawArguments
                            }
                        }, customerId, accessToken, toolResultCache, onToolStatus, cancellationToken);
                        // Preserve history fields while adding model-safe evidence metadata.
                        var enriched = System.Text.Json.Nodes.JsonNode.Parse(toolResult)!.AsObject();
                        enriched["deliveryEvidence"] = System.Text.Json.Nodes.JsonNode.Parse(evidenceResult);
                        toolResult = enriched.ToJsonString();
                    }
                }

                if (!IsErrorToolPayload(toolResult))
                {
                    toolResultCache[cacheKey] = toolResult;
                }

                if (onToolStatus is not null)
                {
                    await onToolStatus(new ToolExecutionEvent(
                        "tool_completed",
                        function.Name));
                }

                return toolResult;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(
                    ex,
                    "Unexpected exception executing tool {ToolName} (ToolCallId={ToolCallId})",
                    function.Name,
                    toolCall.Id);
                if (onToolStatus is not null)
                    await onToolStatus(new ToolExecutionEvent("tool_completed", function.Name));
                return ToolFailureFallbackJson;
            }
        }
    }

    internal static string? TryResolveContextualTrackingNumber(
        IReadOnlyList<Message> priorMessages,
        string currentUserMessage)
    {
        if (string.IsNullOrWhiteSpace(currentUserMessage) || priorMessages.Count == 0)
        {
            return null;
        }

        // If the current message already names a tracking number, let the model use it directly.
        if (TrackingNumberRegex().IsMatch(currentUserMessage))
        {
            return null;
        }

        if (!ContextualReferenceRegex().IsMatch(currentUserMessage))
        {
            return null;
        }

        for (var i = priorMessages.Count - 1; i >= 0; i--)
        {
            var matches = TrackingNumberRegex().Matches(priorMessages[i].Content);
            if (matches.Count > 0)
            {
                return matches[^1].Value.ToUpperInvariant();
            }
        }

        return null;
    }

    private static bool IsErrorToolPayload(string payload)
    {
        if (string.IsNullOrWhiteSpace(payload))
        {
            return true;
        }

        try
        {
            using var doc = JsonDocument.Parse(payload);
            return doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.TryGetProperty("error", out _);
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static MessageResponse MapToMessageResponse(Message message)
    {
        return new MessageResponse
        {
            Id = message.Id,
            Sender = message.Sender,
            Content = message.Content,
            CreatedAt = message.CreatedAt,
            Citations = []
        };
    }

    [GeneratedRegex(@"\b(?:DKT-[A-Z0-9-]+|DCKT[A-Z0-9-]*\d[A-Z0-9-]*)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex TrackingNumberRegex();

    [GeneratedRegex(@"\b(?:that|this|the|previous|last)\s+(?:shipment|package|parcel|order|delivery)\b|\b(?:it|its)\b|(?:delivery\s+attempts?|attempts?|instructions?|what\s+happened|status)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ContextualReferenceRegex();
}
