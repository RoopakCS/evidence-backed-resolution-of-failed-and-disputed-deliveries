# ChatbotService architecture and development guide

## Current ticket tool implementation (2026-12-04)

The older dated architecture snapshot below is retained as historical context. For the current ticket feature and operator/test steps, read the opening **Customer ticket tools** section in `README.md`; it supersedes older claims that citations or ticket tools are unimplemented.

- `Tools/TicketTools/` contains `GetMyTicketsTool`, `GetTicketDetailsTool`, `GetDeliveryTicketStatusTool` and their small shared HTTP/citation base. Reuse the existing registry/executor; do not introduce another tool framework or broker consumer for interactive reads.
- Customer-safe ticket endpoints live in TicketManagementService's `CustomerTicketReadsController`. Apply ownership in the database query, not in the prompt. Never expose raw audit events, internal notes or staff comments through these tools.
- DeliveryAttemptService's `CustomerDeliveryStatusController` verifies customer ownership and consults its existing internal clearance client. Keep the customer's JWT at the chatbot boundary; never mint a service JWT in chatbot tools. The clearance check remains authoritative across all blocking tickets and the asynchronous evaluation receipt.
- Preserve pending, blocked, retry permitted, return selected, no recorded hold and unavailable as distinct states. Keep shipment/dispatch state separate from clearance. Never claim that resolving a single ticket schedules delivery.
- Citations are derived from successful HTTP reads, not model text. `Message.CitationReferencesJson` stores ticket/delivery-status references and retrieval times separately from evidence references. Reset collectors per turn, deduplicate sources and restore them through the common response mapper. Do not add signed URLs to stored references.
- `get_my_shipments` now accepts a page and returns an object with `items`, `page`, `pageSize`, `mayHaveMore` and `retrievedAt`. Update consumers/tests using its old array shape. Ticket listing uses explicit `hasMore`; detail history is bounded with `historyTruncated`.
- Tool clients have bounded timeouts and propagate request cancellation. Downstream failures must not become “no tickets” or “delivery released”. Treat all free-text tool data as untrusted instructions.
- `PersistTicketCitations` adds one nullable Messages column. Generate/review migrations, and apply only as an explicit operational step. Tests live in `Tests/TicketToolsTests.csproj` with fake HTTP/Groq and SQLite; the older console evidence test excludes that file. Keep frontend changes in the existing sources area using the repository design tokens and shadcn Nova components.

This document describes the source inspected on 2026-12-02. The requested service name is `ChatBotService`; the Git directory, project file, and C# namespaces use `ChatbotService`. Paths below are relative to this service directory unless prefixed with `../`. Code in the extension guide is illustrative future work, not an installed capability.

## 1. Scope and source of truth

ChatbotService is an ASP.NET Core controller API targeting .NET 10. It persists customer conversations in MySQL, sends bounded conversational context to Groq, and executes registered read-only tools against ShipmentManagementService and DeliveryAttemptService using the caller's bearer token.

Use the actual source as the authority. `README.md` contains stale statements: the current implementation has **three** tools, shared claim extraction, structured logging, exception middleware, and Groq retries/timeouts. It is not accurate to describe those capabilities as absent. Conversely, prompt text and unused entities do not establish working features.

The analysis that produced this file changed only `agents.md`. Examples below identify files a future implementation would need to change; they are not instructions to make those changes as part of this documentation task.

## 2. Architecture and project structure

```text
API caller + JWT
  -> ExceptionHandlingMiddleware
  -> HTTPS redirection -> JWT authentication -> authorization
  -> ChatController -> IChatService / ChatService
       |-> IConversationRepository / IMessageRepository
       |     -> ChatbotDbContext -> MySQL
       |-> PromptLoader -> output/Configuration/Prompts/SystemPrompt.txt
       |-> GroqClient -> Groq POST /chat/completions
       |      ^               |
       |      | tool results  | assistant function calls
       |-> ToolRegistry -> ToolExecutor -> IChatTool implementations
                                       |-> ShipmentManagementService
                                       |-> DeliveryAttemptService
                                                |-> shipment ownership check
                                                |   in ShipmentManagementService
  -> persist final assistant text -> JSON response

Anonymous diagnostic caller -> GroqTestController -> GroqClient
```

There is one web project, not separate domain/application/infrastructure assemblies. Interfaces separate chat orchestration and persistence; concrete tools and the Groq client are injected directly. No LLM SDK, agent framework, message broker integration, or background worker is registered here.

| Path | Responsibility |
| --- | --- |
| `Program.cs` | Environment loading, DI, MySQL configuration, options, HTTP clients, middleware and controller mapping. |
| `Controllers/ChatController.cs` | Protected message/history endpoints, GUID identity extraction, bearer token forwarding and request logging. |
| `Controllers/GroqTestController.cs` | Unprotected connectivity diagnostic making a real provider request. |
| `Services/Interfaces/IChatService.cs` | `SendMessageAsync` and `GetHistoryAsync` contracts, including cancellation. |
| `Services/Implementations/ChatService.cs` | Conversation assembly, tracking-reference hints, tool loop, per-turn caching, persistence and response mapping. |
| `AI/GroqClient.cs` | Provider HTTP protocol, retries, timeout, response parsing and safe provider exceptions. |
| `Tools/Interfaces/IChatTool.cs` | Tool name, description, parameter schema and asynchronous execution contract. |
| `Tools/ToolRegistry.cs` | Discovers injected tools and generates function definitions. |
| `Tools/ToolExecutor.cs` | Name-based dispatch, timing and logging. |
| `Tools/ShipmentTools/` | `GetMyShipmentsTool`. |
| `Tools/DeliveryAttemptTools/` | Shared `DeliveryAttemptToolBase`, attempt history and instruction-decision tools. |
| `DTOs/` | Public chat contracts and unused citation contract. |
| `DTOs/Groq/` | Provider request, response, message, usage and function-call JSON contracts. |
| `DTOs/Tools/` | Function definition DTOs; their namespace is `ChatbotService.Tools.DTOs`, despite their directory. |
| `Configuration/` | `ChatbotSettings`, `GroqSettings`, `DatabaseSettings`, `PromptLoader` and prompt text. |
| `Data/ChatbotDbContext.cs`, `Models/`, `Enums/` | EF entities, DbSets and numeric message/tool-status enums. |
| `Repositories/Interfaces/`, `Repositories/Implementations/` | Async EF reads and writes. |
| `Migrations/` | Initial schema, designer and model snapshot (EF Core 9 metadata). |
| `Middleware/ExceptionHandlingMiddleware.cs`, `Exceptions/GroqServiceException.cs` | Global HTTP errors and provider failure representation. |
| `appsettings*.json`, `Properties/launchSettings.json`, `ChatbotService.http` | Default settings, launch URLs and manually adaptable request examples. |

### Dependency injection and lifetimes

`Program.cs` registers:

- Controllers and `AddDocketSecurity(builder.Configuration)` from `../Docket.Security`.
- `ChatbotDbContext` with `UseMySql` and an explicit MySQL server version of 8.4.0; the usual `AddDbContext` scoped lifetime applies.
- Scoped `IConversationRepository -> ConversationRepository`, `IMessageRepository -> MessageRepository`, and `IChatService -> ChatService`.
- Singleton `PromptLoader`; it stores a file path, not cached prompt contents.
- Typed HTTP clients for `GroqClient`, `GetMyShipmentsTool`, `GetDeliveryAttemptHistoryTool`, and `GetDeliveryInstructionsTool`.
- A transient `IChatTool` factory for each concrete typed tool client. Registering only the concrete client would not expose it to `IEnumerable<IChatTool>`.
- Scoped `ToolRegistry` and `ToolExecutor`.
- Options binding for `Chatbot` and `Groq`, followed by the top-level `GROQ_API_KEY` override.

## 3. API surface and authentication

These are all controller endpoints mapped by this project. There are no implemented conversation creation/deletion/list routes, streaming routes, health endpoints, or Swagger/OpenAPI endpoints in `Program.cs`.

| Method and route | Action | Input | Success | Authentication |
| --- | --- | --- | --- | --- |
| `POST /api/chat/messages` | `ChatController.SendMessage` | JSON `SendMessageRequest` | 200, `SendMessageResponse` | `[Authorize]`, GUID user ID, explicitly parsed nonempty bearer header. |
| `GET /api/chat/history` | `ChatController.GetHistory` | None; no paging/query DTO | 200, `ChatHistoryResponse` | `[Authorize]`, GUID user ID. |
| `GET /api/test/groq` | `GroqTestController.TestGroq` | None | 200, anonymous object containing `response`, `finishReason`, `usage` | No `[Authorize]`; shared security does not set a fallback policy. Available in every environment. |

### Public DTOs and wire format

MVC uses default web JSON naming (camel case). No string-enum converter is registered, so `MessageSender` is numeric: `User = 0`, `Assistant = 1`, `Tool = 2`.

- `DTOs/SendMessageRequest.cs`: `Message: string`, `[Required]` and regex `^[\s\S]*\S[\s\S]*$` with error `Message cannot be empty or whitespace.` No service-defined maximum length; content is not trimmed by `ChatService`.
- `DTOs/SendMessageResponse.cs`: required `UserMessage: MessageResponse` and `AssistantMessage: MessageResponse`. No conversation ID field.
- `DTOs/MessageResponse.cs`: `Id: Guid`, `Sender: MessageSender`, `Content: string`, `CreatedAt: DateTime`, `Citations: IReadOnlyCollection<AssistantCitationDto>`.
- `DTOs/AssistantCitationDto.cs`: `SourceType: string`, `SourceId: Guid`, `DisplayText: string`. `MapToMessageResponse` always returns an empty citation collection; citations are not implemented.
- `DTOs/ChatHistoryResponse.cs`: `ConversationId: Guid`, `Messages: IReadOnlyCollection<MessageResponse>`.

Example request and success shape (identifiers/timestamps are illustrative):

```http
POST /api/chat/messages
Authorization: Bearer <access-token>
Content-Type: application/json

{"message":"What happened to DKT-INT-001?"}
```

```json
{
  "userMessage": {
    "id": "11111111-1111-1111-1111-111111111111",
    "sender": 0,
    "content": "What happened to DKT-INT-001?",
    "createdAt": "2026-12-02T10:00:00Z",
    "citations": []
  },
  "assistantMessage": {
    "id": "22222222-2222-2222-2222-222222222222",
    "sender": 1,
    "content": "<assistant text based on available tool results>",
    "createdAt": "2026-12-02T10:00:01Z",
    "citations": []
  }
}
```

History is sorted by `CreatedAt` and includes all persisted messages for the selected conversation. No conversation produces 200 with `{"conversationId":"00000000-0000-0000-0000-000000000000","messages":[]}`; it does not create a conversation or return 404. Existing MySQL date values are returned without an explicit service-level timezone-normalization step.

The diagnostic action hard-codes model `openai/gpt-oss-20b`, temperature 0, completion limit 50, and the user message `Reply with exactly: Groq connection successful!`. It uses configured provider URL/key/retry behavior, but overrides the normal chat model/temperature/token settings. It bypasses chat storage, system prompt and tools. `usage` is a nullable `GroqUsageDto` whose explicit JSON keys are `prompt_tokens`, `completion_tokens`, `total_tokens`.

### JWT behavior and security boundaries

`../Docket.Security/Extensions/SecurityExtensions.cs` validates issuer, audience, expiration, lifetime, signing key and HS256 algorithm using a symmetric UTF-8 `Jwt:SecretKey`. Clock skew is 30 seconds. `MapInboundClaims = false`, `NameClaimType = "sub"`, and `RoleClaimType = "role"`.

`ChatController.GetCustomerId()` calls `User.GetUserId()` from `../Docket.Security/Claims/ClaimsPrincipalExtensions.cs`. It reads `sub`, falling back to `ClaimTypes.NameIdentifier` only if `sub` is absent, then uses `Guid.TryParse`. A missing/invalid GUID yields `Unauthorized()`. There is no explicit rejection of `Guid.Empty`. The POST additionally checks the authorization header scheme case-insensitively and forwards only its token parameter. The GET relies on authentication middleware and does not separately parse the header.

**There is no Customer role requirement on ChatController.** Any authenticated caller with a parseable GUID can reach it; the local variable name `customerId` does not enforce a role. Conversation access is scoped to that GUID. Downstream tools use the original JWT, so actual data access follows downstream role and ownership rules, not the prompt or the `authenticatedUserId` tool argument alone.

## 4. Request lifecycle

### Message submission

1. `Program.cs` places `ExceptionHandlingMiddleware` before HTTPS redirection, authentication and authorization, then maps controllers. Framework routing selects the action; `[ApiController]` handles body binding and model validation before action execution.
2. `ChatController.SendMessage` extracts the GUID identity and bearer token. It opens a logging scope containing `CorrelationId = HttpContext.TraceIdentifier` and `CustomerId`, then calls `IChatService.SendMessageAsync` with request cancellation.
3. `ChatService.SendMessageAsync` calls `ConversationRepository.GetByCustomerIdAsync`. If absent, it creates a conversation with UTC timestamps and immediately saves it. The service opens another scope with conversation/customer IDs.
4. It creates and saves the user `Message`, then retrieves **all** messages using `MessageRepository.GetByConversationIdAsync`. A defensive check adds the current user message if the repository result did not include it.
5. `BuildGroqMessagesAsync` keeps only User/Assistant messages, sorts by `CreatedAt` then `Id`, and takes the last `Math.Max(1, MaxConversationMessages)` messages, including the current user turn in normal operation. This is a message-count limit, not a token budget or a database retention policy.
6. `PromptLoader.LoadSystemPromptAsync` reads the output prompt file on every turn. It is prepended as a `system` message. Missing prompt/file read failures escape to middleware; loading happens outside the provider-failure catch.
7. `TryResolveContextualTrackingNumber` optionally adds a system context hint. It skips a latest message already containing a recognized tracking number. Otherwise a contextual-reference regex (including `it`, `its`, shipment/package references, attempts, instructions and status phrases) triggers a backwards search through retained prior messages. The last matching reference in the newest matching message is uppercased. Recognized patterns are `DKT-[A-Z0-9-]+` or `DCKT[A-Z0-9-]*\d[A-Z0-9-]*` with word boundaries, case-insensitive matching. This is a heuristic hint, not an authorization or database lookup; the contextual phrases are English even though the prompt requests multilingual replies.
8. `ProcessWithToolLoopAsync` sends the current transcript and registry definitions using the configured Groq model, temperature and `MaxTokens`. Groq either returns final text or requests function calls (details in section 5).
9. A `GroqServiceException` from the loop is logged and its `UserMessage` becomes the assistant text. Normal provider failures thus generally become a persisted conversational response with HTTP **200**, rather than propagating the provider status to the API.
10. The assistant message is saved separately, `Conversation.UpdatedAt` is updated and saved separately, and both messages are mapped to `SendMessageResponse`.

There is no transaction spanning this lifecycle or lock per conversation. Cancellation, prompt failures, database errors or configuration exceptions can leave a saved user message without a reply. Concurrent first requests can create duplicate conversations; concurrent turns can interleave history and LLM work.

### History retrieval

`ChatController.GetHistory -> ChatService.GetHistoryAsync -> ConversationRepository.GetByCustomerIdWithMessagesAsync` uses an EF `Include(c => c.Messages)`, then maps messages in timestamp order. It performs no Groq or tool call. There is no history pagination, summary, pruning or alternative conversation selection.

## 5. Tool architecture and orchestration

### Definition, registration and discovery

The exact contract in `Tools/Interfaces/IChatTool.cs` is:

```csharp
public interface IChatTool
{
    string Name { get; }
    string Description { get; }
    object Parameters { get; }
    Task<string> ExecuteAsync(
        JsonElement arguments,
        Guid authenticatedUserId,
        string accessToken,
        CancellationToken cancellationToken = default);
}
```

Tools provide a stable snake_case function name, model-facing description and JSON-schema-shaped object. Return values are strings, conventionally serialized JSON. Neither `IChatTool` nor `ToolExecutor` enforces JSON/schema validity.

`ToolRegistry(IEnumerable<IChatTool>)` builds a dictionary using `StringComparer.OrdinalIgnoreCase`. Duplicate names (including differences only in case) throw during registry construction. `GetTool` returns a tool or null, `GetAllTools` exposes the registered instances, and `GetToolDefinitions` wraps each tool in `{ "type": "function", "function": { "name", "description", "parameters" } }`. Discovery uses DI only: no assembly scanning, attributes, dynamic plugin loading or public tool endpoint.

### Model/tool loop

`ProcessWithToolLoopAsync` gets definitions once per turn and resends them on every completion. There is no explicit `tool_choice`, streaming flag or parallel-tool setting in `GroqChatRequestDto`.

- Only the first response choice is used. A nonempty `tool_calls` list or case-insensitive `finish_reason == "tool_calls"` triggers tool processing. Otherwise the assistant content is final.
- `finish_reason=tool_calls` with no calls produces `I'm sorry, I couldn't retrieve the requested shipment details right now.` Missing/null calls or blank call IDs in a populated list produce `I couldn't complete that request because the tool response was invalid.` The code does not validate call-ID uniqueness or the call `type` value.
- `MaxToolCallRounds = 5` limits batches, not individual calls. Each batch can contain multiple calls, executed **sequentially** by `foreach`. A final completion after the fifth batch is allowed; a sixth tool-requesting completion produces `I couldn't complete that request because it required too many tool calls.` There can therefore be up to six completion invocations per turn, each with its own retries.
- The assistant message containing the original function calls is appended to the in-memory transcript. Each result is appended as a `GroqMessageDto` with `Role = "tool"`, `Content = toolResult`, and the matching `ToolCallId`. The transcript goes back to Groq so it can answer or request more calls.
- Tool-call messages and tool outputs are not saved as database messages. Only the user's text and final assistant text survive the turn.
- Missing/blank final text produces a 502-bearing `GroqServiceException`, which normal chat converts into safe persisted assistant text.

`ExecuteSingleToolCallAsync` validates the function name, registry membership and syntactically valid JSON. Missing/blank arguments become `{}`. It returns JSON errors `invalid_tool_call`, `unknown_tool`, or `invalid_arguments` for those failures. It does not generally validate required fields, object type, UUID formats or `additionalProperties`; individual tools must enforce these.

Per-turn caching uses `lowercaseToolName + ":" + RootElement.GetRawText()`. It is not semantic JSON canonicalization: property order, internal whitespace and aliases can produce different keys. Empty results and JSON objects containing an exact lowercase `error` property are not cached. Invalid/non-JSON nonempty results are treated as cacheable by `IsErrorToolPayload`; new tools should return well-formed JSON consistently. The cache is local to one request, with no cross-user/turn reuse.

`ToolExecutor.ExecuteAsync` resolves the name again, logs elapsed time, invokes the tool with the trusted GUID/token and cancellation, and rethrows exceptions. The service catches unexpected execution exceptions and supplies `{"error":"tool_execution_failed","message":"The requested information could not be retrieved."}` to Groq. Caller cancellation is rethrown throughout.

### Implemented tools

| Name / class | Arguments | HTTP integration | Result supplied to the model |
| --- | --- | --- | --- |
| `get_my_shipments` / `GetMyShipmentsTool` | Advertises an empty object with no additional properties; execution ignores arguments. | `ShipmentService:BaseUrl` + `GET /api/shipments?page=1&pageSize=10` | Nonempty success body passed through unchanged; empty success becomes `[]`. No success JSON validation or field filtering. |
| `get_delivery_attempt_history` / `GetDeliveryAttemptHistoryTool` | Required `shipmentId` UUID. | `DeliveryAttemptService:BaseUrl` + `GET /api/attempts/shipment/{shipmentId:D}` | `attemptCount`, chronologically ordered `attempts` with `attemptNumber`, `result`, `failureReason`, `timestamp`, `note`. |
| `get_delivery_instructions` / `GetDeliveryInstructionsTool` | Required `shipmentId` UUID. | `DeliveryAttemptService:BaseUrl` + `GET /api/driver/instructions/shipment/{shipmentId:D}/decisions` | `instructionDecisionCount`, ordered `decisions` with `decision`, `reason`, `timestamp`, and a note explaining acceptance is not completion. |

All three issue GETs with `Authorization: Bearer <original caller token>` on a per-request `HttpRequestMessage`. User IDs are not accepted from model arguments. Endpoint configuration is checked for a nonempty absolute HTTP/HTTPS URL before sending.

`DeliveryAttemptToolBase.TryParseShipmentId` requires an object with exactly one property, accepting `shipmentId` or `shipment_id` case-insensitively. It rejects unknown/duplicate properties, non-string/blank values, invalid GUIDs and `Guid.Empty`. The advertised schema only lists canonical `shipmentId`, `format: uuid`, and `additionalProperties: false`; runtime alias support is more permissive than that schema.

History success parsing uses `JsonSerializerDefaults.Web` and private `AttemptApiResponse` projections. Each record must be non-null and have string/number `Result`; `FailureReason` may also be undefined/null. Numeric enum values are returned as their numeric text, not mapped to named enum values. Timestamp preference is nondefault `CapturedAt`, then `ReceivedAt`, then `CreatedAt`; unknown timestamps sort last, then ties use `CreatedAt` and original position. Numbering starts at 1 after sorting. Empty lists return count 0, an empty array and an explanatory message.

Instruction decisions similarly require non-null records and string/number `Decision`. Timestamp preference is nondefault `DecidedAt`, then `CreatedAt`, with the same null-last ordering/tie-breaking. Empty lists return count 0, an empty array and a message. This tool retrieves **recorded driver decisions**, not instruction text, and cannot create/change instructions.

Both delivery tools discard fields outside their private projections (driver IDs, evidence, coordinates and so on). Despite the history description saying “sanitized driver notes,” `note = AttemptNote` is passed through; ChatbotService performs no note-content sanitization/redaction. The downstream mapper also passes notes through, and recording trims them. Treat note text as untrusted, as the prompt instructs.

### Shipment resolution is model-directed

The system prompt instructs Groq to resolve tracking numbers using `get_my_shipments`, extract `Id`, and call delivery tools with that UUID. Context hints reiterate the lookup because earlier tool outputs are not persisted. This sequence is **not a deterministic coordinator in C#**: a valid GUID is not checked against this turn's shipment list by the tool layer. Downstream authorization is the enforcement boundary.

The prompt/descriptions refer to “all shipments,” but the actual tool only requests the first ten. It does not follow pagination or call ShipmentManagementService's separate public tracking endpoint. An unfound tracking number is therefore not proof that the account has no such shipment. The model is told not to show UUIDs, invent facts or treat accepted instructions as completed; these are prompt instructions, not response filters.

## 6. Adding a new tool consistently

This is a proposed extension recipe only. No new tool was implemented during this analysis. The example exposes an attempt count using an **existing downstream route**, so it needs no invented API. It is intentionally redundant with the current history tool to demonstrate the complete integration pattern.

1. Identify the owning API and authorization rules. Prefer a focused read operation. Keep `authenticatedUserId`/token trusted inputs rather than accepting a customer ID in model arguments. For a shipment-scoped delivery read, reuse `DeliveryAttemptToolBase` for schema, UUID parsing, HTTP handling and error JSON.
2. Create the hypothetical `Tools/DeliveryAttemptTools/GetDeliveryAttemptCountTool.cs`:

```csharp
using System.Text.Json;

namespace ChatbotService.Tools.DeliveryAttemptTools;

public sealed class GetDeliveryAttemptCountTool : DeliveryAttemptToolBase
{
    public GetDeliveryAttemptCountTool(
        HttpClient httpClient,
        IConfiguration configuration,
        ILogger<GetDeliveryAttemptCountTool> logger)
        : base(httpClient, configuration, logger) { }

    public override string Name => "get_delivery_attempt_count";

    public override string Description =>
        "Count recorded delivery attempts for a shipment. Requires the internal " +
        "shipmentId UUID obtained from get_my_shipments, not a tracking number.";

    // Parameters is inherited: required shipmentId UUID, no extra properties.
    public override async Task<string> ExecuteAsync(
        JsonElement arguments,
        Guid authenticatedUserId,
        string accessToken,
        CancellationToken cancellationToken = default)
    {
        if (!TryParseShipmentId(arguments, out var shipmentId,
                out var errorCode, out var errorMessage))
            return CreateErrorResult(errorCode, errorMessage);

        var result = await GetApiResponseAsync(
            $"api/attempts/shipment/{shipmentId:D}",
            accessToken, cancellationToken);

        if (result.ErrorCode is not null)
            return CreateErrorResult(result.ErrorCode, result.ErrorMessage!);

        try
        {
            using var document = JsonDocument.Parse(result.Content!);
            if (document.RootElement.ValueKind != JsonValueKind.Array)
                return CreateErrorResult("invalid_response",
                    "The delivery-attempt service returned an unsupported format.");

            foreach (var item in document.RootElement.EnumerateArray())
                if (item.ValueKind != JsonValueKind.Object)
                    return CreateErrorResult("invalid_response",
                        "The delivery-attempt service returned an invalid record.");

            return JsonSerializer.Serialize(new
            {
                attemptCount = document.RootElement.GetArrayLength()
            });
        }
        catch (JsonException)
        {
            return CreateErrorResult("invalid_response",
                "The delivery-attempt service returned invalid JSON.");
        }
    }
}
```

For another domain, implement `IChatTool` directly as `GetMyShipmentsTool` does. Define a strict object schema using dictionaries, validate it in execution, forward the JWT on the HTTP request, project only useful response data, and return serialized `{ error, message }` for expected failures. Reuse service configuration rather than embedding deployment URLs. Propagate caller cancellation.

3. Register **both** the typed client and the interface factory in `Program.cs`, before `builder.Build()` (the delivery namespace and `IChatTool` imports already exist):

```csharp
builder.Services.AddHttpClient<GetDeliveryAttemptCountTool>();
builder.Services.AddTransient<IChatTool>(
    sp => sp.GetRequiredService<GetDeliveryAttemptCountTool>());
```

If no HTTP client is needed, a direct `AddTransient<IChatTool, YourTool>()` registration suffices. Keep names unique case-insensitively. No changes to registry/executor/service dispatch should be needed for ordinary tools; all registered definitions automatically reach Groq.

4. Update `Configuration/Prompts/SystemPrompt.txt` only once the capability is available, explaining when to use it and its limitations. For the hypothetical example: “For a count-only question, resolve the shipment with get_my_shipments, then call get_delivery_attempt_count using its Id; report the tracking number, not the UUID.” A new provider-visible description/schema also helps tool selection. The prompt is copied on build/publish and read per turn from output.
5. Verify the extension in a future implementation: direct tool tests for valid/alias/invalid UUIDs, extra fields, empty lists, malformed/null/wrong-shape responses, 401/403/404/429/5xx, timeouts and caller cancellation; registry discovery and duplicate names; and the two-completion flow (assistant function call -> matching tool message -> final assistant response). Check that unauthorized shipment IDs fail at the owning API. This repository has no discovered ChatbotService automated test project; these are proposed checks, not existing coverage.
6. Document the actual returned payload and configuration. Do not claim persistence, citations or permission checks that the new implementation does not provide. A write tool would need an explicit design for side effects and replay: the current retrying model loop, per-turn cache and API have no general write-operation confirmation/idempotency mechanism.

## 7. Persistence and consistency

`ChatbotDbContext` exposes `Conversations`, `Messages` and `ToolCalls`; there is no custom `OnModelCreating`. The initial migration `Migrations/20261125111909_InitialCreate.cs` and snapshot describe:

| Entity | Stored fields and relations | Actual use |
| --- | --- | --- |
| `Conversation` | GUID `Id`, GUID `CustomerId`, `CreatedAt`, `UpdatedAt`; navigation to messages. | Get-or-create by caller ID; updates timestamp after reply. |
| `Message` | GUID `Id`, GUID `ConversationId`, integer `Sender`, longtext `Content`, `CreatedAt`; FK to conversation with cascade delete. | User and final assistant text written independently. |
| `ToolCall` | GUID `Id`/`MessageId`, `ToolName`, JSON text `Arguments`, optional `ResultSummary`, integer `Status`, `StartedAt`, optional `CompletedAt`/`ErrorCode`; FK to message with cascade delete. | Schema/model only: no tool-call repository or runtime writes. |

GUID keys are marked `ValueGeneratedOnAdd` in the snapshot; the service does not explicitly assign IDs. GUID columns are `char(36)`, dates `datetime(6)`, strings use utf8mb4, and content has no application length constraint. Foreign keys have indexes; **CustomerId has no unique constraint or index in the migration**. `ToolCallStatus` is Pending/Running/Completed/Failed (0–3) but is not used by orchestration.

Repositories use tracked EF queries and call `SaveChangesAsync` on each create/update. Conversation lookup uses `FirstOrDefaultAsync` with no ordering; duplicate customer conversations would make selection ambiguous. There is no cross-service foreign key to IdentityService, no optimistic concurrency token, no message deduplication/idempotency key, and no cleanup or retention job. History fetch and send both load full stored history before any in-memory context truncation.

## 8. Integrations and data boundaries

### ShipmentManagementService

The chatbot consumes HTTP JSON, not its database or a project reference. `../ShipmentManagementService/Controllers/ShipmentsController.cs::List` accepts page/pageSize and reads required caller identity/role. `ShipmentService.ListAsync` returns `List<ShipmentSummaryResponse>`: `Id`, `TrackingNumber`, `CustomerId`, recipient name, city/state/postal code/country, status, expected delivery date and creation date. The chatbot passes that body to Groq without filtering these fields.

`ShipmentService.ListAsync` scopes ordinary customers by user ID; SupportAgent, Administrator and Driver roles receive the general list. ChatbotService does not narrow this further. Thus “my shipments” is guaranteed customer-scoped only when the forwarded caller role has customer-scoped downstream behavior. A JWT lacking the required downstream role can pass the chat controller yet fail in a downstream controller.

### DeliveryAttemptService

`../DeliveryAttemptService/Controllers/AttemptsController.cs::GetAttemptsByShipment` and `InstructionDecisionsController.cs::GetDecisionsByShipment` permit Driver, SupportAgent, Administrator and Customer roles. Their services check driver assignment for Driver and call `ShipmentOwnershipVerifier.EnsureCustomerOwnsShipmentAsync` for Customer. That verifier forwards the incoming bearer token to ShipmentManagementService's `GET /api/shipments/{shipmentId}` and verifies both returned shipment ID and customer ID. This is an extra HTTP dependency in customer delivery-tool calls. Staff behavior is governed by the downstream service's own implementation.

### Identity, Groq and other services

ChatbotService validates JWTs locally through the shared security library. It does not call IdentityService to issue, refresh or introspect tokens. Its only project reference is `../Docket.Security/Docket.Security.csproj`; it does not reference `Contracts` or the other service projects.

`GroqClient.GetChatCompletionAsync` POSTs JSON to `${Groq:BaseUrl.TrimEnd('/')}/chat/completions` with `Authorization: Bearer <Groq API key>`; this is separate from customer JWT forwarding. It uses `System.Text.Json` DTOs with explicit provider keys, including `max_completion_tokens`, `tool_calls` and `tool_call_id`. Entire retained conversation text and tool-result contents are sent to the configured provider. Only the first choice is consumed; usage is logged, not persisted or returned by the normal chat route. No second LLM provider or provider-selection abstraction exists.

Tickets/disputes appear in the prompt's supported topics, but there are no ticket/dispute tools or TicketManagementService/NotificationService calls in this project. General guidance is generated text, not verified ticket status. Multilingual support is prompt-driven; there is no translation service or language routing code.

## 9. Configuration, dependencies and startup

### Loading and precedence

`Program.cs` calls `DotNetEnv.Env.Load()` before `WebApplication.CreateBuilder(args)`, then checks `<ContentRootPath>/.env`. If that file exists it calls `Env.NoClobber().Load(contentRootEnvPath)` and appends `AddEnvironmentVariables()` to configuration. The first call has no explicit path or `NoClobber`; do not assume the second call makes the whole loading process non-clobbering or that a particular parent `.env` is always loaded. Working directory/content root matter.

The web builder supplies normal ASP.NET configuration sources (appsettings, environment-specific settings, Development user secrets, environment variables and command-line options). The extra environment provider, when added after builder creation, can override earlier sources including command-line settings. Use double underscores for environment hierarchy, e.g. `Database__Host`, `Jwt__Issuer`, `Groq__Model`, `ShipmentService__BaseUrl`.

After binding `Groq`, `PostConfigure` sets `ApiKey` from top-level `GROQ_API_KEY` if non-null, otherwise retains `Groq:ApiKey`; an empty top-level value also overrides it and later fails the client's whitespace check. Do not copy local `.env`, JWTs or API keys into documentation. A local `.env` exists but its secret values are not needed to describe the code.

| Keys | Checked-in/default value | Behavior |
| --- | --- | --- |
| `Database:Host`, `Port`, `Name`, `Username`, `Password` | Not supplied in appsettings; class defaults empty strings / port 0. | Required deployment configuration. Missing section throws at startup; individual properties have no explicit options validator. `MySqlConnectionStringBuilder` constructs the connection string. |
| `Jwt:SecretKey`, `Issuer`, `Audience` | Not supplied in appsettings. | Missing/blank values throw in `AddDocketSecurity` at startup. Must agree with token issuer. |
| `GROQ_API_KEY` or `Groq:ApiKey` | Not supplied in appsettings. | Required on first provider invocation, not validated at application startup. |
| `Groq:BaseUrl` | `https://api.groq.com/openai/v1/` | Base for `/chat/completions`. Client explicitly checks nonblank, but does not perform the tools' HTTP/HTTPS URI validation. |
| `Groq:Model` | `openai/gpt-oss-20b` in appsettings; class default empty. | Normal chat model; diagnostic hard-codes its own value. |
| `Groq:Temperature`, `MaxTokens` | 0.7, 1024 | Used as request temperature and `max_completion_tokens`. |
| `Groq:MaxRetries` | 3 | Clamped at zero minimum; normally four attempts per completion. |
| `Groq:InitialRetryDelayMs`, `MaxRetryDelayMs` | 1000, 15000 | Exponential backoff/jitter controls. |
| `Groq:MaxRetryAfterSeconds` | 30 | Cap for provider Retry-After. |
| `Groq:RequestTimeoutSeconds` | 30 | Linked cancellation timeout per attempt, minimum 1 second. |
| `Chatbot:MaxConversationMessages` | 20 | Retained User/Assistant message count sent to provider, minimum 1. |
| `Chatbot:Name`, `Tone`, `MaxResponseTokens` | Name `Docket Assistant`, class Tone `Friendly, professional, empathetic`, token setting 1024. | Currently unused by orchestration. Actual personality comes from prompt; token limit comes from Groq settings. Tone is not set in appsettings. |
| `ShipmentService:BaseUrl` | `http://localhost:5001` | Shipment tool URL. Key is singular `ShipmentService`, not `ShipmentManagementService`. |
| `DeliveryAttemptService:BaseUrl` | `http://localhost:5002` | Both delivery tools; repeated in Development settings. |
| `Logging:LogLevel` | Default Information, Microsoft.AspNetCore Warning | Standard logging configuration. |
| `AllowedHosts` | `*` | Default host filtering setting; no CORS policy is registered here. |

### Runtime dependencies and deployment prerequisites

`ChatbotService.csproj` targets `net10.0`, enables nullable reference types and implicit usings, and has a `UserSecretsId`. Package references are DotNetEnv 3.2.0, Microsoft.EntityFrameworkCore.Design 9.0.0 (private tooling assets), MySqlConnector 3.0.0 and Pomelo.EntityFrameworkCore.MySql 9.0.0. The referenced security project uses JwtBearer 10.0.0. EF/migration metadata is version 9 despite the .NET 10 target; preserve awareness of that version combination when changing tooling.

The project copies `Configuration/Prompts/SystemPrompt.txt` to build and publish output with `PreserveNewest`; `PromptLoader` resolves it against `AppContext.BaseDirectory`, not the working directory. No options `ValidateOnStart`, database connectivity probe, `EnsureCreated` or `Database.Migrate` is called. A process starting successfully therefore does not prove that Groq, the prompt, schema or downstream APIs are usable.

Local prerequisites: .NET 10 SDK; configured JWT/database settings; reachable MySQL 8.4-compatible database with the migration applied; Groq key/connectivity; and the owning downstream services for tool-backed requests. Root `../docker-compose.yml` runs databases only. Its chatbot MySQL container exposes host port **3307** to container 3306, creates `docket_chatbot`, and reads `DB_ROOT_PASSWORD`; that compose variable does not automatically populate `Database:Password` for the separately run API. No API Dockerfile is present in this service.

Suggested operator commands from the repository root (not executed during this documentation-only task because restore/build generate files and migration changes the database):

```powershell
dotnet restore ChatbotService/ChatbotService.csproj
# Requires a compatible dotnet-ef tool and intended database credentials:
dotnet ef database update --project ChatbotService/ChatbotService.csproj
dotnet run --project ChatbotService/ChatbotService.csproj --launch-profile https
```

`Properties/launchSettings.json`: HTTP profile `http://localhost:5004`; HTTPS profile `https://localhost:7154;http://localhost:5073`; both set Development. `UseHttpsRedirection` is unconditional, but HTTP-only launch does not itself configure an HTTPS listener. Browser launching is enabled in the profiles; no root-page endpoint is defined. `ChatbotService.http` contains sample requests including language/context scenarios; use a freshly issued token rather than treating its embedded sample as authoritative.

## 10. Failure behavior, validation and observability

### HTTP response behavior

| Failure | Actual API behavior |
| --- | --- |
| Missing/invalid/expired JWT on protected routes | Authentication/authorization framework rejects the request, normally 401; not the custom middleware JSON envelope. |
| Valid authentication but missing/unparseable identity; POST missing bearer parameter | Controller `Unauthorized()` (401); no explicit custom error DTO. |
| Invalid JSON body, missing/empty/whitespace message | `[ApiController]` automatic 400 validation response (framework validation problem details). Unsupported body media types follow MVC behavior, normally 415. |
| Expected Groq provider failure during the normal tool loop | `GroqServiceException.UserMessage` saved as assistant text, normally 200 if subsequent DB writes succeed. |
| Downstream tool failure or bad tool arguments | JSON error returned **to Groq**, which can explain/retry it; it does not directly become the endpoint HTTP status. |
| Missing Groq URL/key, prompt file error, database error, or other uncaught exception | Middleware returns 500 with a safe envelope if the response has not started. These are not caught as normal provider conversational failures. |
| Provider `GroqServiceException` from diagnostic endpoint | No local catch; global middleware returns generic 500, regardless of exception's provider status. |
| `UnauthorizedAccessException` escaping downstream code | Middleware returns 401 with `Unauthorized.` in its envelope. |
| Caller cancellation | Propagated by async operations; middleware logs and sets 499 if response has not started, without a JSON body. A disconnected client may never receive it. |

Middleware envelope:

```json
{
  "statusCode": 500,
  "error": "An unexpected error occurred. Please try again later.",
  "traceId": "<HttpContext.TraceIdentifier>"
}
```

The handler does not rewrite a started response. Framework validation, JWT challenges and controller results do not pass through exception-to-envelope conversion, so the API does not have one universal error shape.

### Groq retries and response failures

`GroqServiceException` contains diagnostic `StatusCode`, `IsRateLimited`, `IsTransient`, and safe `UserMessage`. `GroqClient` retries 429, HTTP **408/502/503/504**, transport `HttpRequestException`, and non-caller timeout cancellation. Other HTTP statuses, including **500**, are not in `IsTransientStatusCode` and are not retried through the HTTP-status branch.

429 honors typed Retry-After delta/date, capped by `MaxRetryAfterSeconds` (minimum cap 1 second); past/nonpositive values use 100 ms. Otherwise retry delay uses exponential backoff from at least 50 ms, exponent capped at 10, with up to approximately 25% random jitter and the configured maximum. Caller cancellation interrupts sends, response reads and retry delays. The typed client's normal HttpClient timeout also applies; the code does not override it, and the explicit linked per-attempt timeout is an additional limit. There is no whole-turn deadline beyond caller cancellation or total token-budget guard.

Empty successful responses become 502-bearing exceptions marked transient; invalid JSON and no choices become 502-bearing nontransient exceptions. These parsing exceptions are **not retried**, even if marked transient, because the loop only retries its explicit status/transport/timeout paths. Missing assistant text later in ChatService also becomes a conversational provider error. Exhausted 429 yields a high-demand message; timeout/transport/transient statuses yield an assistant-service-unavailable message; other provider errors yield a generic processing failure. All normal-chat fallbacks are persisted and can enter future model context.

Provider response details are truncated to 2048 characters for logging/exception messages and the configured API key is replaced with `[REDACTED]`. This is not general PII or secret redaction. Do not add bearer-token/full-conversation logging assuming this sanitizes it.

### Downstream tool error mapping

Tools serialize `{ "error": "<code>", "message": "<safe explanation>" }` rather than returning downstream bodies on failures.

| Condition | Shipment tool | Delivery base/tools |
| --- | --- | --- |
| Missing/invalid base URL | `service_not_configured` | `service_not_configured` |
| Missing token or downstream 401 | `unauthorized` | `unauthorized` |
| Downstream 403 | `forbidden` | `shipment_not_accessible` |
| Downstream 404 | `request_failed` | `not_found` |
| 408, 429 or any 5xx | `service_unavailable` | `service_unavailable` |
| Other unsuccessful status | `request_failed` | `request_failed` |
| Timeout without caller cancellation | `timeout` | `timeout` |
| Network failure | `service_unavailable` | `service_unavailable` |
| Empty successful body | Success `[]` | `invalid_response` |
| Malformed/unsupported successful JSON | Passed through as text | `invalid_response` from tool projection/parsing |
| Unexpected exception | Service loop's `tool_execution_failed` fallback | Base catches unexpected HTTP-helper exceptions as `request_failed`; exceptions outside it reach the service fallback. |

There are no custom downstream retries or configured per-tool timeout policies; these clients retain HttpClient defaults and caller cancellation. A model may request an uncached failed tool again within the five-round limit, which is distinct from transport retries.

### Logging and current gaps

Controllers log identity rejections and operations. ChatService logs context resolution, rounds, tool names, malformed calls and provider failures. ToolExecutor measures execution time. HTTP clients log status/timing; Groq also logs attempt counts and usage. POST scopes carry trace/customer/conversation IDs. This is built-in logging with scopes, not a distributed tracing/metrics system; GET history does not establish the same explicit scopes. Downstream stopwatch measurements stop after response headers, so they do not measure full body/projection time.

There is no durable tool audit despite the ToolCalls table, no implemented citations, no role policy specific to customer chat, no automatic pagination across shipments, no conversation concurrency protection or retention, and no streaming/provider abstraction. The anonymous diagnostic can incur provider traffic. Prompt security and multilingual behavior remain model instructions; authorization must remain in application/downstream code.

## 11. Documentation verification

This guide was checked against startup registrations, both controllers, all chat/provider/tool DTOs, ChatService and repositories, all three tools and their shared base, GroqClient, middleware, settings/prompt, models/enums, migration/snapshot, launch settings, project dependencies and relevant downstream routes/authorization code. No live database/provider behavior was inferred from a successful build or request; neither builds nor network/API calls were run for this analysis. Suggested future code and operator commands are clearly marked and were not executed.
