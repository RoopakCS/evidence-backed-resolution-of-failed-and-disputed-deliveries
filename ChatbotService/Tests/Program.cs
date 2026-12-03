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
