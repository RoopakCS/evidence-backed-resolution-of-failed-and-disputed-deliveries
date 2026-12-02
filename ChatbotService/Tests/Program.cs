using System.Net;
using System.Reflection;
using System.Text.Json;
using ChatbotService.Configuration;
using ChatbotService.DTOs;
using ChatbotService.DTOs.Groq;
using ChatbotService.Services.Implementations;
using ChatbotService.Tools;
using ChatbotService.Tools.DeliveryAttemptTools;
using ChatbotService.Tools.Interfaces;
using ChatbotService.Models;
using ChatbotService.Enums;
using ChatbotService.AI;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

var shipmentId = Guid.NewGuid();
var attemptId = Guid.NewGuid();
var evidenceId = Guid.NewGuid();
var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
{
    ["DeliveryAttemptService:BaseUrl"] = "https://delivery.invalid/"
}).Build();
var checks = 0;
void Check(bool condition, string name)
{
    if (!condition) throw new Exception("FAILED: " + name);
    checks++;
}
object Image(Guid id, bool confirmed = true, string? url = null, string media = "image/jpeg") => new
{
    evidenceId = id, attemptId, isConfirmed = confirmed, mediaType = media,
    downloadUrl = url ?? "https://res.cloudinary.com/test/image/upload/proof.jpg"
};
var payload = JsonSerializer.Serialize(new[]
{
    Image(evidenceId), Image(evidenceId), Image(Guid.NewGuid()), Image(Guid.NewGuid(), false),
    Image(Guid.NewGuid(), url: "http://res.cloudinary.com/unsafe"),
    Image(Guid.NewGuid(), url: "https://other.invalid/image"),
    Image(Guid.NewGuid(), media: "application/pdf")
});
var attemptsPayload = JsonSerializer.Serialize(new[] { new { id = attemptId } });
var handler = new Handler(request =>
{
    Check(request.Headers.Authorization?.Scheme == "Bearer" &&
          request.Headers.Authorization.Parameter == "test-token", "original bearer forwarded");
    return request.RequestUri!.AbsolutePath.Contains("/api/attempts/")
        ? attemptsPayload : payload;
});
var tool = new GetDeliveryEvidenceTool(new HttpClient(handler), config, NullLogger<GetDeliveryEvidenceTool>.Instance);
using var argsDoc = JsonDocument.Parse(JsonSerializer.Serialize(new { shipmentId }));
var result = await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token");
Check(tool.Attachments.Count == 2, "multiple confirmed supported images, deduplicated");
Check(!result.Contains("https://") && !result.Contains("downloadUrl"), "URLs excluded from LLM payload");
Check(tool.Attachments.All(image => image.AttemptId == attemptId), "attachments associated with attempt");
using var invalid = JsonDocument.Parse("{\"shipmentId\":\"invalid\"}");
Check((await tool.ExecuteAsync(invalid.RootElement, Guid.NewGuid(), "test-token")).Contains("invalid_arguments"), "invalid UUID rejected");
tool.ClearAttachments();
Check(tool.Attachments.Count == 0, "request-local attachments reset");

var registry = new ToolRegistry(new IChatTool[] { new HistoryTool(), tool });
Check(registry.GetToolDefinitions().Any(d => d.Function.Name == "get_delivery_evidence"), "registered tool discovered");
var service = new ChatService(null!, null!, null!, null!, registry,
    new ToolExecutor(registry, NullLogger<ToolExecutor>.Instance),
    Options.Create(new ChatbotSettings()), Options.Create(new GroqSettings()), NullLogger<ChatService>.Instance);
var execute = typeof(ChatService).GetMethod("ExecuteSingleToolCallAsync", BindingFlags.NonPublic | BindingFlags.Instance)!;
var statuses = new List<string>();
Func<ToolExecutionEvent, Task> callback = ev => { statuses.Add(ev.ToolName); return Task.CompletedTask; };
var cache = new Dictionary<string, string>();
var call = new GroqToolCallDto
{
    Id = "history", Function = new GroqToolCallFunctionDto
    { Name = "get_delivery_attempt_history", Arguments = argsDoc.RootElement.GetRawText() }
};
async Task<string> Execute() => await (Task<string>)execute.Invoke(service,
    new object?[] { call, Guid.NewGuid(), "test-token", cache, callback, CancellationToken.None })!;
var enriched = await Execute();
Check(tool.Attachments.Count == 2 && enriched.Contains("deliveryEvidence"), "history automatically retrieves evidence");
Check(!enriched.Contains("https://"), "automatic orchestration keeps URLs out of model history");
Check(statuses.Contains("get_delivery_evidence"), "automatic retrieval emits activity events");
var requests = handler.Calls;
await Execute();
Check(handler.Calls == requests, "repeated history uses per-turn cache");

payload = "[]";
tool.ClearAttachments();
result = await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token");
Check(tool.Attachments.Count == 0 && result.Contains("\"evidenceCount\":0"), "empty evidence handled");
payload = "not-json";
Check((await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token")).Contains("invalid_response"), "invalid JSON safely handled");
payload = JsonSerializer.Serialize(new[] { new
{
    evidenceId, attemptId, mediaType = "image/png",
    downloadUrl = "https://api.cloudinary.com/v1_1/test/image/download?expires_at=123"
} });
await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token");
Check(tool.Attachments.Count == 1, "existing confirmed-only endpoint does not require an extra flag");
tool.ClearAttachments();
payload = JsonSerializer.Serialize(new[] { new
{
    evidenceId, attemptId, status = "pending", mediaType = "image/png",
    downloadUrl = "https://res.cloudinary.com/test/proof.png"
} });
await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token");
Check(tool.Attachments.Count == 0, "explicit unconfirmed status rejected");
payload = JsonSerializer.Serialize(new[] { new
{
    evidenceId, attemptId = Guid.NewGuid(), mediaType = "image/png",
    downloadUrl = "https://res.cloudinary.com/test/proof.png"
} });
await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token");
Check(tool.Attachments.Count == 0, "evidence from a different attempt rejected");
payload = JsonSerializer.Serialize(new[] { new
{
    evidenceId, attemptId, mediaType = "image/png", downloadUrl = (string?)null
} });
await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token");
Check(tool.Attachments.Count == 0, "legacy or missing download URL skipped");
attemptsPayload = "[]";
requests = handler.Calls;
await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token");
Check(handler.Calls == requests + 1, "no evidence requests when no attempts exist");
attemptsPayload = "[{}]";
Check((await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token")).Contains("invalid_response"), "missing attempt ID reported as invalid contract");
handler.Status = HttpStatusCode.Forbidden;
Check((await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token")).Contains("shipment_not_accessible"), "authorization failure preserved");
handler.Status = HttpStatusCode.OK;
payload = JsonSerializer.Serialize(new[] { Image(evidenceId), Image(Guid.NewGuid()) });
var references = new[] { new EvidenceReference(evidenceId, attemptId) };
var persisted = JsonSerializer.Serialize(references);
Check(!persisted.Contains("http") && !persisted.Contains("Url"), "persisted references contain IDs only");
var restored = await tool.RefreshAttachmentsAsync(JsonSerializer.Deserialize<EvidenceReference[]>(persisted)!, "test-token", CancellationToken.None);
Check(restored.Count == 1 && restored.Single().EvidenceId == evidenceId, "reload restores only the original evidence IDs, not new images on same attempt");
var restore = typeof(ChatService).GetMethod("RestoreAttachmentsAsync", BindingFlags.NonPublic | BindingFlags.Instance)!;
var savedMessage = new Message { Id = Guid.NewGuid(), Sender = MessageSender.Assistant, Content = "Delivery failed.", EvidenceReferencesJson = persisted };
var otherMessage = new Message { Id = Guid.NewGuid(), Sender = MessageSender.Assistant, Content = "Earlier reply." };
async Task<List<MessageResponse>> Reload() => await (Task<List<MessageResponse>>)restore.Invoke(service,
    new object[] { new List<Message> { savedMessage, otherMessage }, "test-token", CancellationToken.None })!;
var reloaded = await Reload();
Check(reloaded[0].Attachments.Count == 1 && reloaded[1].Attachments.Count == 0, "history maps evidence back to its original message");
Check(reloaded[0].Content == savedMessage.Content, "history preserves message text");
handler.Status = HttpStatusCode.Forbidden;
reloaded = await Reload();
Check(reloaded[0].Attachments.Count == 0 && reloaded[0].Content == savedMessage.Content, "revoked ownership hides images while preserving history text");
handler.Status = HttpStatusCode.OK;
using var cancelled = new CancellationTokenSource();
cancelled.Cancel();
try
{
    await tool.ExecuteAsync(argsDoc.RootElement, Guid.NewGuid(), "test-token", cancelled.Token);
    throw new Exception("FAILED: cancellation must propagate");
}
catch (OperationCanceledException) { checks++; }
Check(new MessageResponse().Attachments.Count == 0, "history DTO defaults to empty attachments");
Console.WriteLine($"Passed {checks} assertions (including JWT forwarding on each request).");

string Chunk(object delta, string? finish = null) => "data: " + JsonSerializer.Serialize(new { choices = new[] { new { index = 0, delta, finish_reason = finish } } }) + "\n\n";
var groqPayload = Chunk(new { content = "Hello " }) + Chunk(new { content = "there" }, "stop") + "data: [DONE]\n\n";
var groq = new GroqClient(new HttpClient(new Handler(_ => groqPayload)), Options.Create(new GroqSettings { ApiKey = "test", BaseUrl = "https://groq.invalid" }), NullLogger<GroqClient>.Instance);
var deltas = new List<string>();
async Task<ChatbotService.DTOs.Groq.GroqChatResponseDto> Stream() => await groq.GetStreamingCompletionAsync(new(), text => { deltas.Add(text); return Task.CompletedTask; });
var streamed = await Stream();
Check(string.Concat(deltas) == "Hello there" && streamed.Choices[0].Message.Content == "Hello there", "content deltas assemble final answer");
groqPayload = Chunk(new { tool_calls = new[] { new { index = 0, id = "call-a", function = new { name = "tool", arguments = "{\"id\":" } }, new { index = 1, id = "call-b", function = new { name = "other", arguments = "{" } } } })
    + Chunk(new { tool_calls = new[] { new { index = 1, function = new { arguments = "}" } }, new { index = 0, function = new { arguments = "1}" } } } }, "tool_calls") + "data: [DONE]\n\n";
streamed = await Stream();
Check(streamed.Choices[0].Message.ToolCalls is { Count: 2 } tools && tools[0].Function.Arguments == "{\"id\":1}" && tools[1].Id == "call-b", "interleaved tool fragments assembled by index");
groqPayload = Chunk(new { reasoning = "private reasoning", content = (string?)null, tool_calls = (object?)null })
    + Chunk(new { content = "Visible answer", tool_calls = (object?)null })
    + Chunk((object?)null!, "stop") + "data: [DONE]";
deltas.Clear();
streamed = await Stream();
Check(streamed.Choices[0].Message.Content == "Visible answer" && string.Concat(deltas) == "Visible answer", "nullable Groq fields and reasoning-only deltas do not reject or expose reasoning");
groqPayload = Chunk(new { reasoning = "private reasoning", content = (string?)null }, "length") + "data: [DONE]\n\n";
try { await Stream(); throw new Exception("FAILED: reasoning-only truncated stream accepted"); }
catch (ChatbotService.Exceptions.GroqServiceException ex)
{ Check(ex.Message.Contains("token_limit") && ex.UserMessage.Contains("response limit"), "token exhaustion has a diagnostic reason and safe user message"); }
foreach (var badStream in new[] { "data: broken\n\n", Chunk(new { content = "partial" }, "stop"), Chunk(new { content = "cut" }, "length") + "data: [DONE]\n\n" })
{
    groqPayload = badStream;
    try { await Stream(); throw new Exception("FAILED: incomplete stream accepted"); }
    catch (ChatbotService.Exceptions.GroqServiceException) { checks++; }
}
Console.WriteLine($"Passed {checks} total assertions including Groq streaming.");

handler.Status = HttpStatusCode.OK;
payload = JsonSerializer.Serialize(new[] { Image(evidenceId) });
attemptsPayload = JsonSerializer.Serialize(new[] { new { id = attemptId } });
var rounds = new Queue<string>();
string ToolRound() => Chunk(new { content = "Let me check", tool_calls = new[] { new { index = 0, id = "history-call", function = new { name = "get_delivery_attempt_history", arguments = argsDoc.RootElement.GetRawText() } } } }, "tool_calls") + "data: [DONE]\n\n";
rounds.Enqueue(ToolRound());
rounds.Enqueue(Chunk(new { content = "Final answer" }, "stop") + "data: [DONE]\n\n");
var orchestrationGroq = new GroqClient(new HttpClient(new Handler(_ => rounds.Dequeue())), Options.Create(new GroqSettings { ApiKey = "test", BaseUrl = "https://groq.invalid" }), NullLogger<GroqClient>.Instance);
var streamingService = new ChatService(null!, null!, orchestrationGroq, null!, registry,
    new ToolExecutor(registry, NullLogger<ToolExecutor>.Instance), Options.Create(new ChatbotSettings()), Options.Create(new GroqSettings()), NullLogger<ChatService>.Instance);
var process = typeof(ChatService).GetMethod("ProcessWithToolLoopAsync", BindingFlags.Instance | BindingFlags.NonPublic)!;
var events = new List<ToolExecutionEvent>();
Func<ToolExecutionEvent, Task> sink = ev => { events.Add(ev); return Task.CompletedTask; };
async Task<string> RunRounds() => await (Task<string>)process.Invoke(streamingService,
    new object[] { new List<GroqMessageDto>(), Guid.NewGuid(), "test-token", sink, CancellationToken.None })!;
Check(await RunRounds() == "Final answer", "multi-round streaming returns only final text");
Check(events.Any(e => e.EventType == "text_reset" && e.RoundId == 1)
    && events.Any(e => e.ToolName == "get_delivery_evidence") && tool.Attachments.Count == 1, "provisional reset preserves automatic evidence execution");
for (var i = 0; i < 6; i++) rounds.Enqueue(ToolRound());
Check((await RunRounds()).Contains("too many tool calls"), "streaming preserves tool round limit");
Console.WriteLine($"Passed {checks} total regression assertions.");

var rateHandler = new Handler(_ => Chunk(new { content = "Recovered" }, "stop") + "data: [DONE]\n\n") { Status = HttpStatusCode.TooManyRequests };
var retryDelays = 0;
var rateClient = new GroqClient(new HttpClient(rateHandler), Options.Create(new GroqSettings { ApiKey = "test", BaseUrl = "https://groq.invalid", MaxRetries = 1 }), NullLogger<GroqClient>.Instance,
    TimeProvider.System, (_, _) => { retryDelays++; rateHandler.Status = HttpStatusCode.OK; return Task.CompletedTask; });
var recovered = await rateClient.GetStreamingCompletionAsync(new(), _ => Task.CompletedTask);
Check(recovered.Choices[0].Message.Content == "Recovered" && rateHandler.Calls == 2 && retryDelays == 1, "429 retries before streaming and recovers");
rateHandler.Status = HttpStatusCode.TooManyRequests;
var noRetryClient = new GroqClient(new HttpClient(rateHandler), Options.Create(new GroqSettings { ApiKey = "test", BaseUrl = "https://groq.invalid", MaxRetries = 0 }), NullLogger<GroqClient>.Instance);
try { await noRetryClient.GetStreamingCompletionAsync(new(), _ => Task.CompletedTask); throw new Exception("FAILED: 429 accepted"); }
catch (ChatbotService.Exceptions.GroqServiceException ex)
{ Check(ex.StatusCode == 429 && ex.IsRateLimited && ex.UserMessage.Contains("high demand"), "rate limits preserve status and safe user feedback"); }
Console.WriteLine($"Passed {checks} total regression assertions including rate limits.");
foreach (var (question, investigation) in new[] {
    ("DKT-P9EHB6PTBF, what happened with this delivery?", true),
    ("Hey!", false), ("Tell me something funny.", false), ("Where is my latest shipment?", true) })
{
    rounds.Clear(); events.Clear();
    if (investigation) rounds.Enqueue(ToolRound());
    rounds.Enqueue(Chunk(new { content = "Model answer" }, "stop") + "data: [DONE]\n\n");
    var scenarioAnswer = await (Task<string>)process.Invoke(streamingService,
        new object[] { new List<GroqMessageDto> { new() { Role = "user", Content = question } }, Guid.NewGuid(), "test-token", sink, CancellationToken.None })!;
    Check(scenarioAnswer == "Model answer" && rounds.Count == 0, "scenario completes without an unnecessary acknowledgement request: " + question);
    Check(events.Any(e => e.EventType == "acknowledgement") == investigation, "model tool decision gates acknowledgement: " + question);
    Check(events.Any(e => e.EventType == "tool_status") == investigation, "ordinary chat has no investigation status: " + question);
    if (investigation) Check(events.Single(e => e.EventType == "acknowledgement").Message == "Let me check", "acknowledgement uses the model content verbatim");
}
rounds.Clear(); events.Clear();
rounds.Enqueue(Chunk(new { tool_calls = new[] { new { index = 0, id = "tool-only", function = new { name = "get_delivery_attempt_history", arguments = argsDoc.RootElement.GetRawText() } } } }, "tool_calls") + "data: [DONE]\n\n");
rounds.Enqueue(Chunk(new { content = "I'll retrace this delivery." }, "stop") + "data: [DONE]\n\n");
rounds.Enqueue(Chunk(new { content = "The result." }, "stop") + "data: [DONE]\n\n");
Check(await RunRounds() == "The result." && rounds.Count == 0, "tool-only completion uses one necessary model acknowledgement call");
Check(events.FindIndex(e => e.EventType == "acknowledgement_delta") < events.FindIndex(e => e.EventType == "tool_status")
    && events.Any(e => e.EventType == "acknowledgement_delta" && e.Message == "I'll retrace this delivery."), "fallback acknowledgement is generated and streamed before tool execution");
Console.WriteLine($"Passed {checks} total regression assertions including model acknowledgements.");

groqPayload = "data: " + JsonSerializer.Serialize(new { error = new { code = "tool_use_failed", type = "invalid_request_error", message = "Sensitive provider details", failed_generation = "Sensitive generated text" } }) + "\n\n";
try { await Stream(); throw new Exception("FAILED: provider error accepted"); }
catch (ChatbotService.Exceptions.GroqServiceException ex)
{
    Check(ex.Message.Contains("tool_use_failed") && ex.Message.Contains("invalid_request_error"), "in-band provider error preserves safe code and type");
    Check(!ex.Message.Contains("Sensitive") && !ex.UserMessage.Contains("Sensitive"), "provider messages and failed generation remain private");
}
groqPayload = "data: " + JsonSerializer.Serialize(new { error = new { code = "rate_limit_exceeded", type = "tokens" } }) + "\n\n";
try { await Stream(); throw new Exception("FAILED: in-band rate limit accepted"); }
catch (ChatbotService.Exceptions.GroqServiceException ex)
{ Check(ex.StatusCode == 429 && ex.IsRateLimited, "in-band provider rate limit is classified correctly without replaying the stream"); }
Console.WriteLine($"Passed {checks} total regression assertions including provider errors.");
var dailyHandler = new Handler(_ => JsonSerializer.Serialize(new { error = new { code = "rate_limit_exceeded", message = "Rate limit reached: tokens per day" } })) { Status = HttpStatusCode.TooManyRequests };
var dailyClient = new GroqClient(new HttpClient(dailyHandler), Options.Create(new GroqSettings { ApiKey = "test", BaseUrl = "https://groq.invalid", MaxRetries = 3 }), NullLogger<GroqClient>.Instance,
    TimeProvider.System, (_, _) => throw new Exception("FAILED: daily quota must not be retried"));
try { await dailyClient.GetStreamingCompletionAsync(new(), _ => Task.CompletedTask); throw new Exception("FAILED: daily quota accepted"); }
catch (ChatbotService.Exceptions.GroqServiceException ex)
{ Check(dailyHandler.Calls == 1 && ex.StatusCode == 429 && ex.UserMessage.Contains("daily usage"), "daily quota is reported clearly without pointless retries"); }
Console.WriteLine($"Passed {checks} total regression assertions including daily quotas.");

sealed class Handler(Func<HttpRequestMessage, string> response) : HttpMessageHandler
{
    public int Calls { get; private set; }
    public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        Calls++;
        return Task.FromResult(new HttpResponseMessage(Status) { Content = new StringContent(response(request)) });
    }
}

sealed class HistoryTool : IChatTool
{
    public string Name => "get_delivery_attempt_history";
    public string Description => "Test history";
    public object Parameters => new { };
    public Task<string> ExecuteAsync(JsonElement arguments, Guid user, string token, CancellationToken cancellationToken = default)
        => Task.FromResult("{\"attemptCount\":1,\"attempts\":[{\"result\":\"Failed\"}]}");
}
