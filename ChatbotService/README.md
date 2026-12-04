# ChatbotService

## Customer ticket tools (December 2026)

This section supersedes the older tool/citation descriptions below. The assistant now has read-only ticket tools alongside its shipment, attempt, evidence and instruction tools. Existing `ToolRegistry`, `ToolExecutor`, Groq orchestration and customer bearer-token forwarding are reused. No RabbitMQ subscription or cross-service database access is added: ticket creation remains asynchronous, while customer questions fetch current service records over HTTP.

| Tool | Authoritative read |
| --- | --- |
| `get_my_tickets` | TicketManagementService `GET /api/v1/my-tickets`; optional shipment UUID, exact ticket number, page. Returns 20 records/page with `hasMore`. |
| `get_ticket_details` | TicketManagementService `GET /api/v1/my-tickets/{ticketNumber}`; summary, recorded resolution and latest 100 safe status events, with a truncation flag. |
| `get_delivery_ticket_status` | ShipmentManagementService customer shipment plus DeliveryAttemptService `GET /api/attempts/shipment/{shipmentId}/delivery-status`. |

Ticket reads require the Customer role and query by the authenticated customer ID. Unknown and other customers' ticket references both return 404. Tool arguments cannot override customer identity. Status history excludes support comments, staff identities, event descriptions and arbitrary audit metadata. Recorded resolution text follows the existing customer ticket API's visibility. Titles/resolutions are untrusted data, never instructions to the assistant.

DeliveryAttemptService verifies shipment ownership before reading its dispatch record. When a blocking attempt exists, it uses its existing privileged TicketClearanceClient internally; the chatbot only forwards the customer's JWT. Clearance considers the evaluation receipt and **all** blocking tickets for the shipment, rather than treating a resolved ticket or `BlocksDelivery` as proof of release.

| Hold state | Meaning |
| --- | --- |
| `ticket_pending` | Blocking attempt exists; asynchronous ticket evaluation has not completed. |
| `blocked_by_ticket` | Clearance has not been granted for all blocking tickets. |
| `retry_permitted` | All blocking tickets permit retry. This does not assign a driver or schedule delivery. |
| `return_selected` | A blocking ticket records a resolved/closed return decision. |
| `no_recorded_hold` | No blocking attempt is recorded locally. This does not guarantee dispatch eligibility. |
| `unavailable` | Clearance could not be checked; never interpret this as release. |

Shipment status and local dispatch stage are returned separately from hold state. The services are read sequentially, so this is an observation, not an atomic snapshot. Follow-up questions about current state must fetch again. Service errors remain explicit failures, never an empty ticket list. Shipment lookup also accepts `page`, returning `items` and `mayHaveMore`; a model reaching its tool-round limit must acknowledge incomplete lookup.

Successful tools supply server-created `Ticket` and `DeliveryStatus` citations with retrieval times. ChatService deduplicates and persists them in `Messages.CitationReferencesJson`; both normal/SSE responses and reloaded history use the same mapping. References are cleared between turns. The customer UI shows references and checked times in the existing sources area, using existing shadcn Nova primitives and shared design tokens. No ticket navigation or write tools are introduced. Historical references describe the earlier observation.

### Configure and deploy

In the ChatbotService environment, configure `TicketService__BaseUrl=http://localhost:5003` alongside the existing `ShipmentService__BaseUrl` and `DeliveryAttemptService__BaseUrl`. DeliveryAttemptService needs its existing `TicketService__BaseUrl` and shared service JWT settings. In containers, use the corresponding service DNS names instead of localhost. Keep secrets in ignored environment files.

Stop ChatbotService, then from the repository root apply the new `PersistTicketCitations` migration:

```powershell
dotnet ef database update --project ChatbotService
```

Restart TicketManagementService, DeliveryAttemptService and ChatbotService, and rebuild/restart customerclient. No TicketManagementService or DeliveryAttemptService schema migration is required for this feature. The migration has been generated, not automatically applied.

### Verify manually

1. Sign in as a customer with a known automatic blocking ticket. Ask “Explain ticket [reference]”. Check the summary, status history and source reference; refresh the page and confirm the reference/time remain.
2. Ask whether that parcel is held. Compare the answer with the actual ticket and shipment/dispatch state. Resolve every blocking ticket with retry delivery; ask again. It should explain retry permission without claiming dispatch occurred.
3. Select return on a blocking ticket and ask again: it must report the return decision, not retry permission. Test multiple blocking tickets with only one resolved: delivery remains blocked.
4. Ask immediately after a blocking failure but before asynchronous evaluation completes: the answer should describe ticket creation/evaluation as pending.
5. Ask about another customer's ticket and shipment. No details, comments, staff identities or hidden metadata should appear. Try an unknown reference and an ambiguous parcel question too.
6. Stop TicketManagementService and ask about a held parcel: the assistant must report that it cannot verify clearance. Restart and ask again for a fresh observation. Also test older paginated shipments/tickets, no tickets, and a Tamil or other preferred-language question.

Automated coverage: `dotnet test ChatbotService/Tests/TicketToolsTests.csproj` uses SQLite and fake HTTP/Groq responses to test owner scoping, safe projections, forwarded tokens, failures, hold distinctions and persisted citations. It makes no real provider or email calls. Customer checks: `npm run build`, `npm test`, and targeted ESLint on the changed chat files. Live Groq behavior and full multi-service scenarios above still require manual verification.

ChatbotService is the Docket conversational assistant API. It accepts authenticated customer messages, keeps one conversation per customer, sends the conversation to Groq for an assistant response, and can let the model request registered application tools. The current implementation includes one tool for retrieving the authenticated user's first page of shipments from ShipmentManagementService.

This README describes the implementation currently present in this project. It does not describe capabilities that are only suggested by prompt text, DTOs, or database entities but are not wired into the request flow.

## Table of contents

- [Role in Docket](#role-in-docket)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Project structure](#project-structure)
- [Request lifecycle](#request-lifecycle)
- [HTTP API](#http-api)
- [Authentication and authorization](#authentication-and-authorization)
- [Configuration](#configuration)
- [Persistence](#persistence)
- [Groq integration](#groq-integration)
- [Tool integration](#tool-integration)
- [Local development](#local-development)
- [Debugging and operations](#debugging-and-operations)
- [Current limitations and implementation notes](#current-limitations-and-implementation-notes)
- [Extending the service](#extending-the-service)

## Role in Docket

ChatbotService is the conversational boundary for the Docket delivery dispute-resolution platform. Its responsibility is to:

- authenticate the caller using Docket's shared JWT configuration;
- identify the customer from the authenticated `sub`/name-identifier claim;
- persist user and assistant messages in the chatbot database;
- assemble a bounded conversation context and the system prompt;
- call the configured Groq OpenAI-compatible chat-completions endpoint;
- expose registered tools to the model and execute requested tools using the caller's access token; and
- return the generated assistant response and conversation history to the client.

The service does not own shipment data. `GetMyShipmentsTool` delegates shipment retrieval to ShipmentManagementService over HTTP. It also does not implement shipment tracking, delivery-attempt business rules, tickets, disputes, identity issuance, or client UI. Those responsibilities remain in the corresponding Docket services or clients.

The system prompt describes the intended assistant domain as shipments, delivery attempts, tickets, disputes, and Docket guidance. In the current code, only the shipment tool is registered. The other topics are not backed by ChatbotService tools in this project, so the model cannot retrieve their authoritative data through this service.

## Architecture

```text
Client
  |
  | HTTPS + Bearer JWT
  v
ChatController (/api/chat)
  |
  v
IChatService / ChatService
  |                 \
  |                  \ PromptLoader -> Configuration/Prompts/SystemPrompt.txt
  |
  +--> ConversationRepository --> ChatbotDbContext --> MySQL
  +--> MessageRepository -------> ChatbotDbContext --> MySQL
  |
  +--> ToolRegistry --> ToolExecutor --> GetMyShipmentsTool
  |                                      |
  |                                      +--> ShipmentManagementService
  |
  +--> GroqClient --> Groq / OpenAI-compatible chat completions API
```

ASP.NET Core dependency injection wires repositories, `ChatService`, `PromptLoader`, typed HTTP clients, the tool registry, and the tool executor in `Program.cs`. Authentication and authorization are supplied by the referenced `Docket.Security` project.

### Responsibility boundaries

| Component | Responsibility |
| --- | --- |
| ChatbotService API | Chat endpoints, conversation persistence, prompt/context assembly, LLM orchestration, and tool dispatch. |
| Docket.Security | JWT bearer authentication configuration and authenticated-user/role claim conventions. |
| Groq | External language-model completion and tool-call selection. |
| ShipmentManagementService | Shipment records and shipment authorization/business logic. |
| MySQL database | Conversations, messages, and the schema for tool-call records. |
| Client applications | Sending the bearer token and chat requests, then rendering responses. |

## Technology stack

The versions below are taken from `ChatbotService.csproj` and the referenced security project.

- **Language:** C# with nullable reference types and implicit usings enabled.
- **Runtime/framework:** ASP.NET Core Web API targeting `.NET 10` (`net10.0`).
- **Web hosting:** `Microsoft.NET.Sdk.Web`; controllers are mapped with `AddControllers` and `MapControllers`.
- **LLM provider:** Groq's OpenAI-compatible HTTP API.
- **Configured model:** `openai/gpt-oss-20b` in `appsettings.json`; the test controller also hard-codes this model.
- **HTTP:** `HttpClient` via `AddHttpClient` for `GroqClient` and `GetMyShipmentsTool`.
- **Authentication:** JWT bearer authentication from the local `Docket.Security` project, which uses `Microsoft.AspNetCore.Authentication.JwtBearer` version `10.0.0`.
- **Database:** MySQL, accessed through `MySqlConnector` version `3.0.0` and `Pomelo.EntityFrameworkCore.MySql` version `9.0.0`.
- **ORM/migrations:** Entity Framework Core design package version `9.0.0`, with a checked-in initial migration.
- **Configuration:** ASP.NET Core configuration plus `DotNetEnv` version `3.2.0`; `Env.Load()` loads `.env` before the application builder is created.
- **Serialization:** `System.Text.Json`. Groq DTOs use `JsonPropertyName` for provider field names and omit null optional tool fields.
- **Dependency injection:** Built-in ASP.NET Core DI with scoped repositories/services, singleton prompt loader, transient chat tools, and typed HTTP clients.
- **Logging:** Default ASP.NET Core logging configuration is set to `Information`; `Microsoft.AspNetCore` is set to `Warning`. The service does not add custom logging providers or structured chat/LLM logging.

The project does not reference a Groq SDK. `GroqClient` constructs and sends the HTTP request directly.

## Project structure

```text
ChatbotService/
├── AI/
│   └── GroqClient.cs
├── Configuration/
│   ├── ChatbotSettings.cs
│   ├── DatabaseSettings.cs
│   ├── GroqSettings.cs
│   └── Prompts/
│       ├── SystemPrompt.txt
│       └── PromptLoader.cs          (PromptLoader.cs is one level above Prompts)
├── Controllers/
│   ├── ChatController.cs
│   └── GroqTestController.cs
├── Data/
│   └── ChatbotDbContext.cs
├── DTOs/
│   ├── AssistantCitationDto.cs
│   ├── ChatHistoryResponse.cs
│   ├── MessageResponse.cs
│   ├── SendMessageRequest.cs
│   ├── SendMessageResponse.cs
│   ├── Groq/
│   │   ├── GroqAssistantMessageDto.cs
│   │   ├── GroqChatRequestDto.cs
│   │   ├── GroqChatResponseDto.cs
│   │   ├── GroqChoiceDto.cs
│   │   ├── GroqMessageDto.cs
│   │   ├── GroqToolCallDto.cs
│   │   ├── GroqToolCallFunctionDto.cs
│   │   └── GroqUsageDto.cs
│   └── Tools/
│       ├── ChatToolDefinition.cs
│       └── ChatToolFunctionDefinition.cs
├── Enums/
│   ├── MessageSender.cs
│   └── ToolCallStatus.cs
├── Migrations/
│   ├── 20261125111909_InitialCreate.cs
│   ├── 20261125111909_InitialCreate.Designer.cs
│   └── ChatbotDbContextModelSnapshot.cs
├── Models/
│   ├── Conversation.cs
│   ├── Message.cs
│   └── ToolCall.cs
├── Repositories/
│   ├── Interfaces/
│   │   ├── IConversationRepository.cs
│   │   └── IMessageRepository.cs
│   └── Implementations/
│       ├── ConversationRepository.cs
│       └── MessageRepository.cs
├── Services/
│   ├── Interfaces/
│   │   └── IChatService.cs
│   └── Implementations/
│       └── ChatService.cs
├── Tools/
│   ├── Interfaces/
│   │   └── IChatTool.cs
│   ├── ShipmentTools/
│   │   └── GetMyShipmentsTool.cs
│   ├── ToolExecutor.cs
│   └── ToolRegistry.cs
├── Properties/
│   └── launchSettings.json
├── .env                         (local secrets/configuration; ignored by the repository)
├── appsettings.json
├── appsettings.Development.json
├── ChatbotService.csproj
├── ChatbotService.http
└── Program.cs
```

`PromptLoader.cs` is physically in `Configuration`, while the prompt file is in its `Configuration/Prompts` subdirectory. The project file marks `SystemPrompt.txt` to be copied to the output directory so the runtime path used by `PromptLoader` can resolve it.

### Important source files

- **`Program.cs`** is the composition root. It loads `.env`, registers MVC, adds shared JWT security, builds the MySQL connection string, registers EF Core, repositories, chat orchestration, prompt loading, HTTP clients, and the single shipment tool.
- **`Controllers/ChatController.cs`** exposes the authenticated chat API. It obtains the customer GUID from `ClaimTypes.NameIdentifier`, validates the raw `Authorization` header for the message endpoint, and passes the bearer token to `ChatService`.
- **`Controllers/GroqTestController.cs`** exposes a direct Groq connectivity check at `GET /api/test/groq`. It creates a fixed test completion request and returns selected response information.
- **`Services/Implementations/ChatService.cs`** owns the application workflow: conversation creation, user-message persistence, history selection, prompt assembly, Groq calls, tool-call rounds, assistant-message persistence, and response mapping.
- **`AI/GroqClient.cs`** is the provider adapter. It posts JSON to `{Groq:BaseUrl}/chat/completions` with a bearer API key and validates the HTTP response, body, and choices.
- **`Configuration/PromptLoader.cs`** loads the system prompt from the deployed output directory. A missing prompt file causes a `FileNotFoundException`.
- **`Data/ChatbotDbContext.cs`** exposes `Conversations`, `Messages`, and `ToolCalls` EF Core sets. Relationship details are represented by conventions and the migration snapshot.
- **`Repositories/*`** isolate conversation and message queries/writes from the orchestration service. Conversation lookup is by customer ID; message retrieval is ordered by creation time.
- **`Models/*`** contain persistence entities. `Conversation` has many `Message` records. `ToolCall` has a foreign key to `Message`.
- **`DTOs/*`** define the public API response/request shapes and the provider/tool wire shapes. Groq DTOs are not public ChatbotService endpoint contracts.
- **`Tools/ToolRegistry.cs`** builds a case-insensitive name-to-tool map and converts registered tools into Groq function definitions.
- **`Tools/ToolExecutor.cs`** resolves a tool by name and passes the authenticated customer ID, access token, arguments, and cancellation token to it.
- **`Tools/ShipmentTools/GetMyShipmentsTool.cs`** calls ShipmentManagementService with the original bearer token and requests `page=1&pageSize=10`.
- **`Migrations/*`** contain the initial MySQL schema and model snapshot. The application startup does not call `Database.Migrate()`, so migrations must be applied separately.
- **`ChatbotService.http`** contains local REST Client examples, including authenticated chat calls, unauthenticated/invalid-token checks, Groq testing, conversation context, and multilingual prompts.

## Request lifecycle

### Send a message

1. The client sends `POST /api/chat/messages` with a bearer JWT and a JSON body containing a non-whitespace `message`.
2. ASP.NET Core JWT authentication validates issuer, audience, lifetime, signature, and algorithm through `Docket.Security`.
3. `ChatController` reads `ClaimTypes.NameIdentifier` and requires it to parse as a `Guid`. It also verifies that the request's raw authorization scheme is `Bearer` and that a token value exists.
4. `ChatService` finds the conversation for that customer. If none exists, it creates one.
5. The user message is inserted into `Messages`.
6. All messages for the conversation are loaded. The current message is added to the in-memory history if it is not already present.
7. A system message is prepended from `Configuration/Prompts/SystemPrompt.txt`. User and assistant messages are ordered by `CreatedAt` and `Id`, then limited to the last `Chatbot:MaxConversationMessages` entries.
8. The request is sent to Groq with the configured model, temperature, completion-token limit, conversation messages, and all registered tool definitions.
9. If Groq returns ordinary assistant text, the loop ends.
10. If Groq requests tools, each valid tool call is parsed and executed. The assistant tool-call message and each tool result are appended to the next Groq request. Tool execution is limited to three rounds.
11. The final assistant text is inserted into `Messages`, the conversation timestamp is updated, and the service returns both the persisted user message and assistant message.

Tool failures are converted to a generic model-visible message: `The requested information could not be retrieved.` Invalid tool calls and excessive tool rounds receive separate generic fallback text. Cancellation is rethrown when the request cancellation token is signaled.

### Get history

1. The client sends `GET /api/chat/history` with a bearer JWT.
2. The controller extracts the customer GUID from `ClaimTypes.NameIdentifier`.
3. The repository loads that customer's conversation and its messages.
4. If there is no conversation, the response uses `Guid.Empty` and an empty message collection.
5. Otherwise, all messages are ordered by `CreatedAt` and mapped to `MessageResponse` objects.

## HTTP API

The service uses the route prefix `/api/chat` for the customer chat API. The local HTTP examples use `http://localhost:5004`; HTTPS launch URLs are defined separately in `Properties/launchSettings.json`.

### `POST /api/chat/messages`

Requires authentication.

Request body:

```json
{
  "message": "Hello! Can you help me track my delivery?"
}
```

`message` is required and must contain at least one non-whitespace character. The action returns:

```json
{
  "userMessage": {
	"id": "00000000-0000-0000-0000-000000000000",
	"sender": 0,
	"content": "Hello! Can you help me track my delivery?",
	"createdAt": "2026-01-01T00:00:00Z",
	"citations": []
  },
  "assistantMessage": {
	"id": "00000000-0000-0000-0000-000000000000",
	"sender": 1,
	"content": "...",
	"createdAt": "2026-01-01T00:00:01Z",
	"citations": []
  }
}
```

`MessageSender` is serialized as its numeric enum value by the default ASP.NET Core JSON settings: `User = 0`, `Assistant = 1`, and `Tool = 2`.

The controller explicitly returns `401 Unauthorized` when the customer claim or bearer header is missing/invalid. Model validation produces the normal ASP.NET Core validation response for an invalid body. Provider, database, or downstream-service exceptions are not converted by this controller into a service-specific error envelope.

### `GET /api/chat/history`

Requires authentication.

Example response for a customer with no conversation:

```json
{
  "conversationId": "00000000-0000-0000-0000-000000000000",
  "messages": []
}
```

For an existing conversation, `conversationId` is the stored conversation ID and `messages` contains mapped user and assistant messages. `citations` is currently always empty because the chat service maps it to an empty collection and does not create citation records.

### `GET /api/test/groq`

This is a direct Groq connectivity test at `/api/test/groq`. The controller itself is not decorated with `[Authorize]`. It sends a fixed prompt requesting exactly `Groq connection successful!`, with temperature `0.0` and `50` maximum completion tokens, using the hard-coded `openai/gpt-oss-20b` model. A successful response contains:

```json
{
  "response": "...",
  "finishReason": "...",
  "usage": {
	"promptTokens": 0,
	"completionTokens": 0,
	"totalTokens": 0
  }
}
```

This endpoint is diagnostic rather than part of the customer chat workflow. Protect or remove it before exposing the service in an environment where unauthenticated provider calls are not acceptable.

## Authentication and authorization

`Program.cs` calls `AddDocketSecurity(builder.Configuration)`. The shared security project configures JWT bearer authentication with:

- issuer validation using `Jwt:Issuer`;
- audience validation using `Jwt:Audience`;
- lifetime and required-expiration validation;
- HMAC-SHA256 signing-key validation using `Jwt:SecretKey`;
- a 30-second clock skew;
- `sub` as the name claim type; and
- `role` as the role claim type.

`ChatController` has `[Authorize]`, so both chat endpoints require an authenticated request. The controller specifically reads `ClaimTypes.NameIdentifier`; the shared security implementation also supports the literal `sub` claim, but the controller's current extraction code depends on the claim mapping produced by the configured JWT handler.

The access token is passed unchanged from `ChatController` to `ChatService`, then to tools. `GetMyShipmentsTool` forwards it as the bearer token to ShipmentManagementService. This preserves downstream authorization rather than using a service-wide shipment credential.

The system prompt instructs the model not to reveal credentials or another customer's data, but prompt rules are not a replacement for authorization. Actual authorization is implemented by JWT validation and the downstream service.

## Configuration

Configuration is read from standard ASP.NET Core sources. `Env.Load()` is called before `WebApplication.CreateBuilder`, so the local `.env` file can provide environment variables. Double underscores map to nested configuration keys; for example, `Groq__ApiKey` maps to `Groq:ApiKey`.

### Application settings

`appsettings.json` currently contains:

| Key | Current value/default | Use |
| --- | --- | --- |
| `AllowedHosts` | `*` | ASP.NET Core host filtering setting. |
| `Logging:LogLevel:Default` | `Information` | Default log level. |
| `Logging:LogLevel:Microsoft.AspNetCore` | `Warning` | ASP.NET Core framework log level. |
| `Chatbot:Name` | `Docket Assistant` | Bound to `ChatbotSettings`; not used by `ChatService` or `PromptLoader`. |
| `Chatbot:MaxConversationMessages` | `20` | Number of recent user/assistant messages included in each Groq request; values below 1 are clamped to 1. |
| `Chatbot:MaxResponseTokens` | `1024` | Bound to settings but not used by the current chat flow. |
| `Groq:BaseUrl` | `https://api.groq.com/openai/v1/` | Base URL used to construct `/chat/completions`. |
| `Groq:Model` | `openai/gpt-oss-20b` | Model sent for normal chat completions. |
| `Groq:Temperature` | `0.7` | Temperature sent for normal chat completions. |
| `Groq:MaxTokens` | `1024` | Sent as `max_completion_tokens` for normal chat completions. |

`Database` is not present in the checked-in `appsettings.json`; it is required at startup and is normally supplied by environment variables or another configuration source.

### Required environment/configuration keys

Use secret storage or deployment environment variables for real credentials. Do not copy real values into documentation or commit them.

| Configuration key | Required | Description |
| --- | --- | --- |
| `Jwt:SecretKey` | Yes | Symmetric JWT signing secret used by `Docket.Security`. |
| `Jwt:Issuer` | Yes | Expected JWT issuer. |
| `Jwt:Audience` | Yes | Expected JWT audience. |
| `Database:Host` | Yes | MySQL host. |
| `Database:Port` | Yes | MySQL port. The local `.env` currently uses `3307`. |
| `Database:Name` | Yes | Chatbot database name. |
| `Database:Username` | Yes | MySQL username. |
| `Database:Password` | Yes | MySQL password. |
| `Groq:ApiKey` or `GROQ_API_KEY` | Yes | Groq API key. `GROQ_API_KEY` takes precedence through `PostConfigure`. |
| `Groq:BaseUrl` | Yes | Groq-compatible API base URL. |
| `Groq:Model` | Yes | Model identifier for normal chat requests. |
| `ShipmentService:BaseUrl` | Required when the shipment tool is called | Base URL of ShipmentManagementService. The tool calls `/api/shipments?page=1&pageSize=10`. |

The `.env` file in the project contains local values and is ignored by the root `.gitignore`. Treat any local `.env` credentials as sensitive and rotate credentials if they have been exposed.

### Database connection construction

`Program.cs` binds `Database` to `DatabaseSettings`, creates a `MySqlConnectionStringBuilder`, and configures EF Core with `MySqlServerVersion(new Version(8, 4, 0))`. The service therefore expects a MySQL-compatible database and targets MySQL server version 8.4 in the provider configuration.

### Prompt deployment

`PromptLoader` looks for:

```text
<AppContext.BaseDirectory>/Configuration/Prompts/SystemPrompt.txt
```

The project file marks the prompt as `CopyToOutputDirectory=PreserveNewest`. If the file is absent from the deployed output, every chat request that reaches prompt loading fails with `FileNotFoundException`.

## Persistence

The EF Core context exposes three sets:

- `Conversations`: one record is looked up by `CustomerId` for each customer.
- `Messages`: user and assistant message content, sender, conversation ID, and UTC creation time.
- `ToolCalls`: schema for tool call metadata linked to a message.

The initial migration creates `Conversations`, `Messages`, and `ToolCalls` with GUID primary keys stored as `char(36)`. Message content and tool-call text use MySQL `longtext`; the database uses `utf8mb4`. Messages cascade-delete with their conversation, and tool calls cascade-delete with their message.

The current repositories save each conversation/message change immediately with `SaveChangesAsync`. Conversation lookup uses `FirstOrDefaultAsync`, so the application currently assumes one conversation per customer but the migration does not add a unique database index on `CustomerId`.

### Applying migrations

Startup registers the context but does not call `Database.Migrate()` or `EnsureCreated()`. Apply the checked-in migration explicitly from the solution/project directory, for example:

```powershell
dotnet ef database update --project ChatbotService/ChatbotService.csproj
```

The EF command must have access to the same `Database:*` configuration values used by the application. The project contains an initial migration named `20261125111909_InitialCreate`.

## Groq integration

`GroqClient` sends a `POST` request to:

```text
{Groq:BaseUrl.TrimEnd('/')}/chat/completions
```

The request includes a bearer API key and JSON containing:

- `model`;
- `messages`;
- `temperature`;
- `max_completion_tokens`; and
- `tools` when the registry supplies tool definitions.

The adapter reads the complete response body, rejects non-success HTTP statuses, redacts the configured API key from provider error text, limits included error details to 2,048 characters, rejects empty bodies, deserializes the response, and requires at least one choice. It does not implement retries, backoff, streaming, provider-specific telemetry, or an explicit timeout in this project.

The normal chat path uses `Groq:Model`, `Groq:Temperature`, and `Groq:MaxTokens`. `Chatbot:MaxResponseTokens` is not consulted by that path. `GroqTestController` uses its own fixed model and token settings.

## Tool integration

Tools implement `IChatTool`:

```text
Name
Description
Parameters
ExecuteAsync(arguments, authenticatedUserId, accessToken, cancellationToken)
```

`Program.cs` registers `GetMyShipmentsTool` as an HTTP client and exposes it as an `IChatTool`. `ToolRegistry` collects all registered tools into a case-insensitive dictionary. It publishes each tool as a Groq function definition with `type=function`, name, description, and JSON-schema-like parameters.

### `get_my_shipments`

- **Name:** `get_my_shipments`
- **Description:** `Retrieves the authenticated user's shipments.`
- **Arguments:** none; the schema has an object with no properties, no required fields, and `additionalProperties=false`.
- **Downstream request:** `GET {ShipmentService:BaseUrl}/api/shipments?page=1&pageSize=10`.
- **Authentication:** forwards the caller's bearer token.
- **Result:** returns the downstream response body as a string to the next Groq message.

The tool receives `authenticatedUserId`, but the current implementation does not use that argument directly. User scoping is delegated to ShipmentManagementService through the forwarded JWT. ShipmentManagementService's corresponding list endpoint is authenticated and uses the token's user and role claims.

### Tool-call safety behavior

`ChatService` permits at most three tool-call rounds. It returns generic fallback content when the model requests a tool without tool-call objects, supplies a missing tool-call ID, references an unknown/malformed tool, or exceeds the round limit. Exceptions from a tool are caught and converted to the generic tool-failure result, except for request cancellation.

Although `ToolCall`, `ToolCallStatus`, and the `ToolCalls` database table exist, the current `ChatService` does not create or update `ToolCall` records. Tool calls exist only in the in-memory Groq message loop in the current implementation.

## Local development

### Prerequisites

- .NET 10 SDK.
- A running MySQL-compatible server reachable with the configured database settings.
- A database named for `Database:Name`, with the EF migration applied.
- A valid JWT configuration compatible with Docket IdentityService/shared security settings.
- A Groq API key and reachable Groq endpoint.
- ShipmentManagementService running at the configured base URL if shipment retrieval is needed.

### Run the service

From the solution root:

```powershell
dotnet restore ChatbotService/ChatbotService.csproj
dotnet run --project ChatbotService/ChatbotService.csproj
```

The checked-in launch profiles define:

- HTTP: `http://localhost:5004`
- HTTPS: `https://localhost:7154`
- Additional HTTP URL in the HTTPS profile: `http://localhost:5073`

`UseHttpsRedirection()` is enabled by the application, so use the HTTPS profile or account for redirection when using an HTTP URL.

### Try the API

`ChatbotService.http` contains ready-to-adapt examples. Replace its sample token with a valid token and keep tokens/API keys out of committed files. The primary calls are:

```http
GET http://localhost:5004/api/chat/history
Authorization: Bearer <access-token>
```

```http
POST http://localhost:5004/api/chat/messages
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "message": "Can you help me track my delivery?"
}
```

The HTTP file also includes Tamil, Tanglish, and language-switching examples. Language behavior is instructed by the system prompt; it is not implemented as a separate translation component.

## Debugging and operations

### Startup failures

Check the following when the service fails before serving requests:

- `Database` configuration exists and has valid host, port, name, username, and password values. `Program.cs` throws if the section is missing.
- `Jwt:SecretKey`, `Jwt:Issuer`, and `Jwt:Audience` exist. `Docket.Security` throws for missing values.
- The database server is reachable and the initial migration has been applied.
- `Configuration/Prompts/SystemPrompt.txt` is present in the build output.
- `GROQ_API_KEY` or `Groq:ApiKey` is present before a Groq request is made.

### A chat request is unauthorized

Verify that:

- the header is `Authorization: Bearer <token>`;
- the token issuer and audience match the service configuration;
- the token has not expired;
- the token uses HS256 and the same signing secret as the identity/security configuration; and
- the token contains a `sub`/name-identifier value that parses as a GUID.

### A shipment request fails inside the chatbot

Verify `ShipmentService:BaseUrl`, that ShipmentManagementService is running, that its list route is `GET /api/shipments`, and that the forwarded token is accepted by that service. The shipment tool always requests page 1 with page size 10 and does not expose pagination arguments to the model.

### A Groq request fails

Check the configured base URL, API key, model name, outbound connectivity, and provider response. `GroqClient` includes the provider HTTP status and a bounded response detail in its exception, with the configured API key redacted.

### Observability limitations

There is no custom logging in the chat orchestration, no request correlation ID implementation, no metrics, and no persistence of tool-call timing/results despite the `ToolCall` model. Avoid logging bearer tokens, API keys, or full customer conversation content while troubleshooting.

## Current limitations and implementation notes

The following are important when extending or operating the service:

- **Only one tool is registered.** Prompt topics such as delivery attempts, tickets, and disputes do not currently have corresponding ChatbotService tools.
- **Tool calls are not persisted.** The `ToolCall` model, enum, migration table, and relationships are present, but `ChatService` never writes them.
- **Citations are not implemented.** `AssistantCitationDto` exists, but every `MessageResponse` produced by `ChatService` has `Citations = []`.
- **Conversation lookup is not database-unique.** The code assumes one conversation per customer, but the migration has no unique index on `CustomerId`.
- **The context window is not a storage limit.** `MaxConversationMessages` limits messages sent to Groq, not messages retained in MySQL. History returns all stored messages.
- **`Chatbot:Name`, `ChatbotSettings.Tone`, and `Chatbot:MaxResponseTokens` are currently not used by the normal chat workflow.** The actual personality and language instructions are in `SystemPrompt.txt`; the actual normal completion limit is `Groq:MaxTokens`.
- **The Groq diagnostic endpoint is not explicitly protected.** `GroqTestController` has no `[Authorize]` attribute. Treat it as a development diagnostic endpoint.
- **No retry or timeout policy is configured.** Outbound Groq and shipment calls use the registered `HttpClient` without a project-defined retry/backoff policy.
- **Errors have no service-specific envelope.** Exceptions from the database, provider, prompt loader, and downstream shipment call are not mapped by the controllers to a documented error DTO.
- **The HTTP sample contains a sample token.** Use a newly issued development token and do not treat the sample as a production credential.
- **The controller and shared claim configuration should be verified together.** `Docket.Security` sets `MapInboundClaims = false`, while `ChatController` reads `ClaimTypes.NameIdentifier` directly instead of using the shared `GetUserId` extension or reading `sub` directly. A token containing only `sub` may therefore authenticate at the middleware level but still produce `401 Unauthorized` from the controller because no parseable customer claim is found.
- **The checked-in migration and EF package metadata use EF Core 9 while the application targets .NET 10.** This is the state of the project files; validate tooling compatibility when changing migrations or upgrading dependencies.

## Extending the service

### Add a new chat tool

1. Implement `IChatTool` in a focused folder under `Tools`.
2. Give it a stable name, provider-facing description, and a strict parameter schema.
3. Use the supplied access token for downstream user-scoped calls where appropriate; do not trust model-supplied identity values.
4. Register the implementation in `Program.cs` as an `IChatTool` so `ToolRegistry` discovers it.
5. Add or update tests for valid arguments, malformed arguments, downstream failures, authorization, and cancellation.
6. Update this README and the system prompt only when the capability is actually available.

### Change the conversation contract

Update the request/response DTOs and `ChatService` together. Preserve the customer scoping performed by the controller and repositories. If adding citations or tool-call history, connect the DTOs to real persisted/generated data rather than returning placeholder fields.

### Change provider behavior

Keep provider-specific JSON types under `DTOs/Groq` and provider HTTP behavior in `GroqClient`. If adding retries, timeouts, streaming, or another provider, make failure behavior and cancellation explicit and avoid exposing provider credentials in logs or endpoint responses.

### Change the database model

Update the model, migration, and snapshot consistently. Apply the migration explicitly in each environment because the application does not migrate the database during startup. Consider concurrency and uniqueness implications before changing the one-conversation-per-customer assumption.
