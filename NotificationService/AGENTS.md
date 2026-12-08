# NotificationService implementation and operations guide

This file documents the notification subsystem and gives maintenance instructions for work in this service. Repository-root AGENTS.md still applies. Keep this guide aligned with changes to contracts, routing, persistence, configuration, and delivery behavior. Never put credentials, real account links, tokens, or customer data in this file, logs, fixtures, or commits.

## Responsibilities and boundaries

NotificationService receives committed business events, records customer/driver/admin inbox notifications, and prepares durable email delivery intents. RabbitMQ processing does not send email. A separate worker sends persisted intents when explicitly enabled and configured.

Each business service owns its database and stages events in its own transaction. NotificationService never reads another service's tables. It resolves customer IDs and contacts through authenticated internal HTTP endpoints. Driver account events contain the intended recipient and the account action link. Existing delivery lifecycle HTTP synchronization is preserved.

```text
Business operation -> local transaction [business data + outbox]
  -> OutboxWorker -> RabbitMQ publisher confirm -> mark outbox processed
  -> notification.events -> dispatcher -> event mapping
  -> local transaction [ProcessedEvent + Notification + NotificationDelivery]
  -> acknowledge RabbitMQ
  -> EmailDeliveryWorker -> MailKit -> record success / schedule retry / mark failed
```

Do not add a second notification outbox, duplicate processed-event table, or a second SMTP abstraction. Reuse the existing Contracts, repositories, templates, and MailKit implementation. Transport code must not contain notification business rules. Handlers must not perform SMTP calls. Keep small event mappings together where the existing conventions support it.

## Code map

| Location | Responsibility |
| --- | --- |
| `../Contracts` | Transport-independent event payloads; existing five notification events plus ShipmentOutForDelivery and three driver account events |
| `../Docket.Messaging/RabbitMqSettings.cs` | Connection, topology, routing and retry configuration |
| `../Docket.Messaging/RabbitMqConnection.cs` | Serialized connection creation, automatic recovery, asynchronous disposal |
| `../Docket.Messaging/EventRoutes.cs` | Default event-type to routing-key mapping |
| `../Docket.Messaging/NotificationTopology.cs` | Idempotent declaration of durable topic/direct exchanges, quorum queues, bindings and retry queues |
| `../Docket.Messaging/EventPublisher.cs` | Persistent, mandatory publishing with tracked broker confirms and a 20-second confirmation timeout |
| `../Docket.Messaging/OutboxWorker.cs` | Shared dispatch algorithm over each service's existing local outbox model; atomic row leases, retention and backoff |
| `Messaging/Consumers` | Hosted consumer, acknowledgements, retry/DLQ policy and reconnect loop |
| `Messaging/Serialization` | Case-insensitive JSON deserialization, event identity checks and dispatch |
| `Services/Implementations/NotificationEventHandler.cs` | Customer event to notification mappings, including out for delivery |
| `Handlers/Driver` | Activation, activated and password-reset notification mappings |
| `Services/Implementations/NotificationIntentService.cs` | Atomic inbox, processed-event and email intent persistence; preferences and configured admin alerts |
| `Services/Implementations/EmailTemplateService.cs` | Shared responsive HTML layout, customer templates, encoded user text |
| `Services/Implementations/MailKitEmailService.cs` | Existing IEmailService SMTP implementation, timeout and failure classification |
| `BackgroundServices/EmailDeliveryWorker.cs` | Durable email polling, leases, recipient resolution, retry scheduling and expiration checks |
| `Models`, `Data`, `Repositories` | Service-owned persistence and existing inbox/preferences APIs |
| `Clients` | HTTP recipient/contact lookups, transient retries, short-lived service JWTs |
| `Controllers/DeliveryOperationsController.cs` | Administrator-only failed/pending delivery inspection and retry |
| `Migrations` | Initial notification schema including durable delivery state |
| `../NotificationService.Tests` | Isolated relational tests with mocked SMTP and opt-in real-broker tests |

Existing INotificationRepository/IPreferenceRepository continue to serve the user APIs. ProcessedEventRepository is retained for compatibility; the intent service stages the processed marker directly with the other entities in one transaction. Do not call its separate SaveChanges method from event processing.

## Event flow and routing

| Owning publisher | Contract | Default routing key | Notification |
| --- | --- | --- | --- |
| Shipment Management | ShipmentInstructionUpdated | `shipment.instruction.updated` | Customer instruction confirmation |
| Delivery Attempt | DeliveryAttemptCompleted | `delivery.attempt.completed` | Customer delivery confirmation |
| Delivery Attempt | DeliveryAttemptFailed | `delivery.attempt.failed` | Customer failed attempt; configured admins after repeated failures |
| Shipment Management | ShipmentOutForDelivery | `shipment.out.for.delivery` | Customer dispatch update |
| Ticket Management | TicketCreated | `ticket.created` | Customer ticket confirmation and configured admins; critical severity produces a critical exception alert |
| Ticket Management | TicketStatusUpdated | `ticket.status.updated` | Customer status update |
| Identity | DriverCreated | `driver.created` | Driver activation link |
| Identity | DriverActivated | `driver.activated` | Driver activation confirmation |
| Identity | DriverPasswordReset | `driver.password.reset` | Driver password-reset link |

Instruction and attempt events reuse the existing outbox staging. Out-for-delivery events are staged inside the authenticated DeliveryLifecycleController transaction when a newer Assigned/Reassigned revision is accepted and terminal shipment status does not block the update. Duplicate and stale revisions do not produce another notification. DeliveryLifecycleChanged stays on its existing HTTP path and is excluded from RabbitMQ outbox dispatch.

TicketDbContext stages events from added Ticket entities and modified Status properties before SaveChangesAsync. This includes customer disputes, assistant escalation and automatic rule creation, without duplicating event staging in each workflow. Existing ticket outbox/processed-event tables and indexes are retained. A retry of the same pending save reuses its staged event. All ticket status transitions, including resolve/escalate/close/reopen, use TicketStatusUpdated.

The consumer expects `application/json`, a known AMQP Type and a MessageId matching the nonempty payload EventId. Publishers use the event ID as CorrelationId. Payload EventId is stable across publication retries, independently of the outbox row ID. JSON accepts existing PascalCase and camelCase payloads. No assembly-qualified CLR names are transmitted.

## Topology

Default durable topic exchange: `docket.events`. Notification queue: `notification.events`. All nine explicit routing keys bind this queue to the topic exchange. Competing NotificationService instances share that queue.

Durable direct dead-letter exchange: `docket.events.dlx`. DLQ: `notification.events.dlq`, bound with key `notification.events`. Invalid or exhausted messages are published there with confirmation before the original is acknowledged.

Retry queues: `notification.events.retry.1`, `.2`, `.3`, with default TTLs of 10, 60, 300 seconds. They dead-letter through RabbitMQ's default exchange directly to `notification.events`. This avoids sending a notification retry to other subscribers. The event type/ID/correlation ID are retained; the `notification-retry` and `failure-type` headers record retry progression and a safe error classification.

All queues are quorum queues. Main/retry queues configure at-least-once dead-lettering and reject-publish overflow. The local Compose broker is a single node; production quorum availability requires a suitably provisioned multi-node RabbitMQ deployment. Declaring an existing queue with incompatible arguments fails: migrate/drain an old queue or use new configured names rather than deleting live messages.

Publishers declare the notification topology before publishing, so confirmed events have a durable destination even before the consumer starts. Consequently publishers need configure permission for these resources. A later infrastructure-provisioned topology can narrow those permissions; do not remove declaration without provisioning the bindings first.

## Configuration and startup

The existing root docker-compose.yml includes `rabbitmq:4-management`, restart policy, persistent `rabbitmq-data` volume, AMQP port 5672 and a loopback-only management port 15672. The health check uses rabbitmq-diagnostics. No application containers were added; current services still run using the existing development launch setup.

The root `.env` remains Git-ignored. `.env.example` contains empty credential fields. Fill credentials locally; they are intentionally not generated or committed. Service startup loads local `.env`, then the root `.env` when launched from a service folder, without replacing existing process variables. Existing service database/JWT settings remain required.

| Environment variable | Meaning |
| --- | --- |
| RABBITMQ_DEFAULT_USER / RABBITMQ_DEFAULT_PASS | Broker bootstrap and application credentials; set both locally |
| RABBITMQ_HOST | `rabbitmq` on Compose networking; override to `localhost` for host-run .NET services |
| RABBITMQ_PORT | AMQP port, default 5672 |
| RABBITMQ_VHOST | Virtual host, default `/`; Compose maps it to RABBITMQ_DEFAULT_VHOST |
| DRIVER_ACCOUNT_URL | Driver app `/account` URL; HTTPS required except loopback development; local Vite default is http://localhost:55478/account |
| SMTP_HOST / SMTP_PORT | SMTP endpoint and port (default 587) |
| SMTP_USERNAME / SMTP_PASSWORD | Real provider credentials, when supplied later |
| SMTP_FROM_EMAIL / SMTP_FROM_NAME | Sender identity and display name |
| SMTP_ENABLE_SSL | True requires STARTTLS on normal SMTP ports or implicit TLS on 465 |
| EMAIL_DELIVERY_ENABLED | Default false. Explicitly enable only after real SMTP configuration is supplied |

Additional topology settings use `RabbitMQ:*` configuration (or environment `RabbitMQ__Exchange`, etc.). Defaults are in RabbitMqSettings; `RoutingKeys` can override mappings centrally. `RetryDelaysSeconds` configures bounded consumer retries. `PublisherRetryBaseSeconds` and `PublisherRetryMaxSeconds` default to 5 and 900.

Email retry settings use `Email:MaxAttempts` (default 5), `Email:RetryBaseSeconds` (30), `Email:TimeoutSeconds` (15). Missing SMTP host/sender or invalid port produces a configuration warning and leaves intents pending without spending attempts. Disabled delivery also leaves them pending. Restart after changing environment settings.

Set NotificationService `ServiceUrls:ShipmentManagementService` and `ServiceUrls:IdentityService` to reachable URLs. Internal routes are `/api/internal/notification-recipients/{shipmentId}` and `/api/internal/notification-contacts/{userId}`. Both require role NotificationService and subject notification-service. Short-lived tokens use the existing shared Jwt issuer/audience/signing configuration. HTTP configuration/authorization failures are retried and eventually surfaced in the DLQ or failed email state; they are not treated as successful processing.

Local setup from the repository root:

```powershell
# Supply RabbitMQ credentials in .env without printing them.
docker compose up -d rabbitmq
# For .NET processes launched on the host:
$env:RABBITMQ_HOST = 'localhost'
```

Management dashboard: http://localhost:15672. Use the credentials you supplied locally. Restarting a container retains its volume; changing bootstrap credentials does not automatically rotate an existing RabbitMQ user. Do not run `docker compose config` into logs because expanded output can contain secrets.

## Database deployment

Apply the generated migrations using the existing deployment process. Ticket Management's original migrations supply the outbox fields. The forward RestoreTicketMessagingTables migration repairs databases where an older migration chain removed OutboxMessages and ProcessedEvents despite retaining their original migration history. It uses CREATE TABLE IF NOT EXISTS to preserve healthy tables and existing data, and refuses automatic rollback to avoid deleting pending events or deduplication history. It does not recover events already lost when tables were removed. Do not delete migration history or reset the database to resolve this condition. Do not apply migrations automatically on application startup.

NotificationService's design-time factory loads the service `.env`, then the root `.env`, without overriding process variables. It loads appsettings and environment-specific configuration from the NotificationService directory and uses the same DatabaseSettings connection builder as runtime. Run EF commands from the solution root with `--project NotificationService`, or from inside NotificationService. Set `Database__Host`, `Database__Port` (3312 for the host-mapped local container), `Database__Name`, `Database__Username`, and `Database__Password` in the service `.env` or environment. Missing host/name/username now gives a configuration error instead of silently attempting a hardcoded passwordless connection. Neither connection strings nor passwords should be printed during verification.

TicketManagementService follows the same configuration pattern in its own factory and runtime connection builder. Its host-mapped database port is 3311. Run `dotnet ef database update --project TicketManagementService` from the solution root, or `dotnet ef database update` from the ticket service directory. Its service-local `.env` supplies the ticket database credentials; no passwordless design-time fallback is used.

```powershell
dotnet ef database update --project IdentityService
dotnet ef database update --project ShipmentManagementService
dotnet ef database update --project DeliveryAttemptService
dotnet ef database update --project NotificationService
dotnet ef database update --project TicketManagementService
```

NotificationService previously had no checked-in migration. Its initial migration creates all current notification tables. If a deployed database was previously created manually or with EnsureCreated, reconcile and baseline its schema before applying the initial migration; do not drop existing records. Generate/review migration SQL before deployment. No development database was migrated as part of this implementation.

Deploy schema before workers. Older pending instruction/attempt events are publishable with the existing payloads. Publish confirmation followed by a process crash may leave a pending outbox row and produce a duplicate: this is expected and is handled by consumer idempotency.

## Persistence, retries and recovery

- Outbox dispatch polls every five seconds in batches of 50. Atomic conditional updates claim each eligible row with a two-minute lease and owner ID. Failed or disconnected publishes remain pending. RetryCount and LastError record failures; exponential delay caps at PublisherRetryMaxSeconds. Transient outages have unlimited attempts to avoid losing committed events. Invalid payloads are quarantined using FailedAt and retained for repair.
- NotificationIntentService checks EventId and uses its primary-key constraint as the concurrency guard. ProcessedEvent, inbox notification, optional email delivery intent and configured admin notifications commit in one transaction. A duplicate insert rolls back the losing transaction. Acknowledge only after successful persistence. Keep processed IDs for at least as long as outboxes, DLQs and operational replay can contain the corresponding events.
- Event handling has no SMTP dependency. Customer email opt-out suppresses email intent, while preserving inbox history. Essential driver account mail bypasses marketing/channel preferences. Driver account links never appear in the inbox body or delivery operations API.
- Consumer dependency/database failures use delayed retries. Malformed/unsupported payloads go directly to the DLQ. Failure to confirm the retry/DLQ copy retains the original through requeue; a short delay prevents a tight loop. Connection/startup failures use a five-second reconnect loop. Cancellation leaves unfinished deliveries unacknowledged.
- EmailDeliveryWorker polls every ten seconds in batches of 25 with conditional two-minute leases. It resolves contacts, attempts delivery, records Attempts/LastAttemptAt/ProviderMessageId/status, and schedules transient retries with exponential backoff capped at one hour. Permanent failures and exhausted attempts become Failed. Expired account action links become Failed and require a new link.
- SMTP accepted + process crash before database update can send another copy on retry. There is no exactly-once email guarantee. Persistent delivery IDs and provider IDs support investigation. SMTP has no transactional commit with MySQL.

Administrator-only operations:

- `GET /api/notification-deliveries` lists the first 100 pending/failed deliveries without recipient/body/link data.
- `POST /api/notification-deliveries/{id}/retry` resets a failed, unexpired delivery to pending. Sent or expired deliveries cannot be replayed through this endpoint. It cannot issue a new activation token.

DLQ recovery: inspect metadata in the protected broker dashboard; fix the producer/configuration/handler first. Replay a reviewed message to `notification.events` through the default exchange, preserving Type, MessageId and CorrelationId and resetting `notification-retry` to zero. Confirm publication before acknowledging/removing the DLQ copy. Never bulk purge or dump account-link payloads to logs. Duplicate persisted events are harmless. Outbox quarantine recovery similarly requires inspecting/repairing the source row and clearing FailedAt/LockedUntil only after the cause is fixed.

Alert on growing outbox age/backlog, retry/DLQ depth, persistent reconnect warnings, oldest pending email age, failed delivery count and expired leases. Structured logs include EventId or OutboxId/DeliveryId plus type/status/attempts. Do not enable EF sensitive-data logging or broker payload logging in production.

## Driver account security

The LAN deployment can explicitly opt into one HTTP account-link origin with `DriverAccounts__AllowedHttpActionOrigin=http://192.168.1.8` in IdentityService and NotificationService. Both URL validators match the exact URI authority against this setting; other remote HTTP origins remain rejected. HTTPS remains the default. This LAN exception carries tokens and passwords without encryption and must not be enabled for public production use. Driver navigation uses the configured Vite base so `/driver/account` loads the account form.

Administrator driver creation now creates an inactive account with an unusable random password and a pending/unavailable profile. The admin form sends no password. The account, SHA-256 token hash and DriverCreated outbox event are saved in the same transaction. Existing active drivers retain their passwords and accounts.

Activation tokens contain 32 cryptographically random bytes and expire after 24 hours; reset tokens expire after one hour. The link carries the raw token in a URL fragment, which is removed by the Driver screen after reading it. Raw tokens are not accepted as identity credentials. Completion atomically claims an unexpired, unused token, stores the driver-defined BCrypt password, invalidates other outstanding tokens and revokes refresh tokens. Activation stages DriverActivated in the same transaction. Admin status changes cannot bypass a pending activation. Verification and availability remain separate workflows.

Public endpoints under `/api/driver-account`:

- `POST /request/activate` or `/request/reset`, body `{ "email": "..." }`. Returns the same accepted response for unknown/ineligible accounts. Recent requests are throttled per account.
- `POST /complete/activate` or `/complete/reset`, body `{ "token": "...", "password": "..." }`. Rejects expired/reused/wrong-purpose tokens.

These endpoints are limited to ten requests per five minutes per remote IP. Configure trusted proxy handling appropriately if deploying behind a reverse proxy. Reset does not activate disabled accounts. Activation and account re-enablement do not verify a driver or make them available.

Outbox and prepared email bodies necessarily contain usable links until expiration. Treat the broker, DLQ, identity outbox and delivery tables/backups as sensitive stores: restrict access, use storage encryption and define retention/cleanup appropriate to deployment. No automatic cleanup is included. Do not return payloads through public endpoints. Never email or log permanent passwords.

## Admin alerts

Set `AdminNotifications:Recipients` to explicit `{ UserId, Email }` entries using secure deployment configuration. No administrator directory is replicated. Empty configuration prepares no admin alerts. New support tickets and critical-severity ticket creation alert those recipients. Repeated delivery failures use NotificationService's persisted failed-attempt history for the shipment and a default threshold of three (`RepeatedFailureThreshold`). This is an advisory alert, not a replacement for Ticket Management's authoritative exception evaluator. It does not invent new carrier or exception events.

## Verification

### Automatic failure tickets and delivery holds

Delivery Attempt now stages a local `ShipmentDispatch.BlockingAttemptId` atomically with a failed attempt for AddressIssue, AccessBlocked, RecipientRefused or Other. This includes premises inaccessible and verification failures. RecipientUnavailable retains the normal later-attempt workflow, including unauthorized alternate recipients, locked premises and contact failures. Repeated recipient unavailability does not automatically create a ticket under this policy.

`DeliveryAttemptFailed` includes the detailed sub-reason, customer/driver IDs, attempt explanation, failed-attempt count and confirmed evidence references. Fields are additive for existing notification consumers. New hold behavior applies to attempts recorded after deployment; historical closed assignments and already-published events are not automatically rewritten or replayed.

Ticket Management uses its own durable `ticket.failure.events` queue, retries and DLQ. It receives its own copy of the failure event alongside NotificationService. Publishers provision both subscriber queues for failure events, so stopping Ticket Management does not lose its copy. Use the shared `RabbitMQ:TicketQueue` setting consistently if overriding the name. Both consumers use `Docket.Messaging/RabbitMqSubscriber`; notification handlers remain in NotificationService and ticket handlers remain in Ticket Management.

`FailureTicketHandler` runs the existing exception evaluator with the seeded BlockingDeliveryFailure rule. It commits ticket/audit/evidence records, a FailureEvaluationReceipt, a processed-event receipt, and the existing TicketCreated outbox event in one transaction. Receipt uniqueness prevents duplicate tickets for a repeated attempt. An unrecognized reason is dead-lettered; unavailable legacy recipient lookup or a disabled/missing blocking rule leaves the message retryable and the parcel held. A selected failure must produce at least one blocking ticket before its receipt is committed. Multiple matching active rules can produce multiple blocking tickets, and all must permit retry.

TicketCreated email/inbox content tells customers that further delivery attempts are on hold. TicketStatusUpdated includes the next action. Email is asynchronous and cannot guarantee immediate arrival.

Delivery hold clearance is checked through Ticket Management's authenticated `/api/internal/delivery-clearance/{shipmentId}/{attemptId}` endpoint. A pending event, any unresolved blocking ticket, any return decision, or an unavailable Ticket Management service denies reassignment. The same check runs when accepting another attempt, including offline sync. An idempotent replay of an already committed attempt retains its original result. The hold reference remains on the dispatch record so ticket reopening is checked on subsequent assignment/submission requests. This is a synchronous authoritative clearance read; ticket creation itself remains asynchronous through RabbitMQ. There is no distributed transaction between the clearance read and the subsequent assignment write; reopening immediately after a clearance read is a remaining concurrency boundary, and submission checks provide another gate before a later attempt is accepted.

Support/administrators resolve blocking tickets with both a nonempty explanation and `nextAction` equal to `RetryDelivery` or `ReturnParcel`. Direct closure of an unresolved blocking ticket is rejected. Reopening clears the decision and blocks delivery again. Retry makes the parcel eligible for the existing physical hub return, release and administrator-assignment process; it never creates an assignment automatically. Return initiates the existing Shipment Management return workflow through a restricted service endpoint and a stable per-ticket idempotency key before persisting resolution. If return confirmation fails, the ticket remains unresolved. If the return commits but ticket persistence fails, retrying the same resolution reuses that return. Full explanations remain on the ticket; the return record uses a bounded 500-character summary.

Deployment:

1. Stop the affected services before normal builds/migrations to avoid Windows executable locks.
2. Apply `dotnet ef database update --project TicketManagementService` (AutomaticFailureTickets) and `dotnet ef database update --project DeliveryAttemptService` (BlockingDeliveryHolds). The earlier ticket messaging-table repair must also be applied where required.
3. Configure Delivery Attempt `TicketService__BaseUrl=http://localhost:5003` for host-run local services. The root `.env` and `.env.example` contain this nonsecret setting. Ticket Management needs `ServiceUrls__ShipmentManagementService=http://localhost:5001` and the shared JWT settings. Container deployments must use reachable service hostnames instead.
4. Restart Shipment Management, Ticket Management, Delivery Attempt and NotificationService with compatible shared JWT configuration and RabbitMQ settings. Start the Admin client with its `/api/v1/tickets` proxy (default port 5003).

The Admin client now contains a ticket workspace for administrators and SupportAgent accounts. It shows case details, linked attempt notes/time/GPS, authorized evidence download links, audit history and the next-action resolution form. The case view can save corrected delivery addresses and destination coordinates through the existing shipment update API before choosing RetryDelivery. Recorded attempt GPS and evidence remain unchanged. Dispatch shows delivery-held rows and prevents selecting them. Server-side gates remain authoritative. After resolving a ticket, refresh dispatch to reload clearance. Existing shipment requirement flags cannot be overridden by this workflow.

Manual acceptance: fail a new assignment with IncorrectAddress, verify the hold exists before ticket consumption, then verify one automatic ticket and customer notification. Try assignment before resolution (denied), resolve with RetryDelivery and explanation, finish the hub workflow and assign explicitly (allowed). Repeat with ReturnParcel and verify a return record plus blocked reassignment. Test RecipientUnavailable (no automatic ticket), missing resolution action (400), direct closure (400), reopening (held), duplicate events (one ticket), broker/ticket outages (retained event and held parcel), and a delayed offline attempt (clearance rechecked). Never create fake production attempts or send test mail to unrelated recipients.

Validation for this extension: 34 isolated relational tests passed. Three real-broker tests also passed against a temporary isolated RabbitMQ container, including failure event fan-out, duplicate processing, automatic ticket creation, and customer notification intent. These broker tests use temporary SQLite databases and no SMTP worker. Existing lifecycle and smart-evidence MySQL test executables are compiled separately; running their database scenarios remains a distinct check. New application migrations have not been applied automatically.

```powershell
dotnet test NotificationService.Tests/NotificationService.Tests.csproj
npm --prefix driverclient run build
npm --prefix adminclient run build
```

The isolated suite uses relational SQLite and mocked SMTP: event mappings, persistent pending delivery, preferences, duplicates, HTML encoding/no internal database IDs, SMTP retry state, retry-limit policy, outbox outage/recovery, activation expiry and single-use completion. It never sends real email. Broker tests are skipped by default. To run them against an available local RabbitMQ instance, supply RABBITMQ_* credentials and host in the process environment, set DOCKET_RABBITMQ_TESTS=1, and run the suite. Tests create uniquely named durable test topology and remove only those resources; they do not touch application queues.

Existing real-MySQL driver account integration checks are in IdentityService/Tests/DriverAccounts. They now activate the invited account before login. They require the existing test database prerequisites. Lifecycle/SmartEvidence integration executables continue to require their MySQL databases. Docker engine availability is required for container-backed checks.

Implementation validation: all five affected .NET services and both clients compiled. Isolated tests passed; broker integration tests were skipped because Docker Desktop's engine was unavailable. MySQL migrations and full distributed outage behavior still require validation against running infrastructure. Real SMTP sending has not been attempted or tested. Keep EMAIL_DELIVERY_ENABLED=false until genuine credentials are supplied and a controlled provider test is explicitly authorized.
