# Assignment, hub return and dispatch lifecycle

DeliveryAttemptService owns assignments and the per-shipment dispatch aggregate. ShipmentManagementService owns shipment records and an ordered lifecycle projection. Services exchange authenticated events, never database tables. No warehouse entity or new human role is introduced: dispatch mutations use the existing Administrator role.

## State transitions

| Operation | Assignment | Dispatch stage | Shipment projection |
| --- | --- | --- | --- |
| Initial explicit assignment | New Active record | Assigned | OutForDelivery |
| Failed attempt | Closed / DeliveryFailed | AwaitingReturn | AwaitingHubReturn |
| Administrator confirms physical hub receipt | Remains Closed | ReturnedToHub | ReturnedToHub |
| Administrator releases parcel for dispatch | Remains Closed | AwaitingReassignment | AwaitingReassignment |
| Explicit reassignment, including the same driver | **New** Active record | Reassigned | OutForDelivery |
| Successful attempt | Closed / Delivered | Delivered | Delivered |

Failure never implies physical receipt, permanent shipment failure, or automatic assignment. A successful or failed assignment is closed atomically with its attempt, audit transition, idempotency response and outbox message. At most one completed attempt belongs to a new assignment; each retry after hub processing requires a fresh assignment ID. Additional proof may be appended to an owned closed attempt.

## APIs

| Method and endpoint | Authorization | Behavior |
| --- | --- | --- |
| `GET /api/driver/assignments?date=...` | Driver | Only this driver's Active assignments for that UTC date. `includeAllDates=true` removes only the date filter. |
| `GET /api/driver/assignments/history` | Driver | This driver's Closed assignments, including IDs, closure reasons and timestamps. |
| `POST /api/driver/assignments` | Administrator | Existing assignment DTO plus required `idempotencyKey`. Creates a new identity; never overwrites an old assignment. Current shipment data/instructions are fetched from ShipmentManagementService using the administrator's bearer token. |
| `POST /api/attempts` | Driver | Existing attempt DTO plus required `assignmentId`. Failure requires the existing reason and note. Closes the matching active assignment. |
| `GET /api/dispatch/shipments?stage=AwaitingReturn` | Administrator | Parcels awaiting physical return. Other stage filters include ReturnedToHub, AwaitingReassignment and Reassigned. |
| `POST /api/dispatch/shipments/{shipmentId}/confirm-return` | Administrator | Confirms actual receipt; requires `{ "assignmentId": "...", "idempotencyKey": "..." }`. |
| `POST /api/dispatch/shipments/{shipmentId}/ready-for-reassignment` | Administrator | Same request shape; only valid after physical receipt. |
| `GET /api/dispatch/shipments/{shipmentId}/history` | Administrator | Append-only dispatch transitions with assignment, actor, revision and time. |
| `POST /api/internal/delivery-lifecycle` | DeliveryService + publisher subject | Internal event receiver; ordinary user tokens cannot invoke it. |

After hub release, use the existing assignment POST with the selected verified, active driver and a new idempotency key. It validates the previous assignment is closed and no active assignment exists. A new key during an active assignment returns 409. Replaying the original request returns its original identity. Concurrent conflicts return 409; retry with the **same original key and payload** to recover the committed result.

The legacy ShipmentManagementService `POST /api/shipments/{id}/attempt-outcome` no longer accepts driver calls and returns 410 for administrators. Recording outcomes there would bypass assignment closure; all outcome writes now originate in DeliveryAttemptService.

## Privacy and offline recovery

Active-assignment lookup and shipment read authorization use Active records only. Attempt/decision history responses are scoped to the authenticated driver's own records, even after closure or reassignment. Direct attempt/evidence reads require ownership. Administrators retain complete histories. Drivers can append evidence or linked instruction decisions to their own closed attempts; they cannot start another attempt against a closed assignment.

Offline requests retain `assignmentId`, capture metadata and the original idempotency key. An old request cannot consume a new assignment, even when dispatch selects the same driver again. Already committed requests replay after closure. A draft created by a pre-lifecycle client without an assignment ID cannot be silently rebound to new work; keep its evidence and reconcile it before upgrading that device.

The Driver Client refreshes active work after completion. Failed and successful deliveries disappear from My Deliveries. Its Delivered count/view uses the driver's own closed-assignment history rather than retaining closed work in the active list. Evidence upload/confirmation still follows attempt creation; interruption leaves the recorded attempt closed and the device draft available to resume proof submission.

## Consistency and deployment

`DriverAssignments.ActiveShipmentId` is a stored nullable generated column with a unique index: Active rows contain the shipment ID; Closed rows contain NULL. Optimistic versions on assignment/dispatch records and unique attempt/assignment and dispatch/revision indexes protect concurrent requests. EF saves local changes in one transaction.

The hosted DeliveryLifecyclePublisher retries unacknowledged lifecycle outbox messages every five seconds. It uses `ShipmentService:BaseUrl` and short-lived service JWTs signed with the existing shared Jwt configuration. Driver/admin bearer tokens are not stored in outbox payloads. The receiver checks role and subject, locks its own shipment row, records an inbox receipt and applies only the highest revision. Duplicate and out-of-order events cannot roll back newer state. Physical hub actions remain available in the owning service while the shipment projection catches up. Existing cancelled/return-initiated/returned shipment states are not overwritten by delayed lifecycle events.

Apply both migrations with services stopped, shipment schema first, then restart both updated services:

```powershell
dotnet ef database update --project ShipmentManagementService --configuration Lifecycle
dotnet ef database update --project DeliveryAttemptService --configuration Lifecycle
```

Use the target environment's existing database/JWT configuration. The Lifecycle build configuration avoids DLL locks from an already running Debug service during local verification; it is not a separate database configuration.

Migrations preserve existing assignment identities and all attempt/evidence rows. Legacy Delivered/AttemptFailed projections become Closed; their close time is the last known projection update, not an invented device timestamp. Legacy failures start at AwaitingReturn, never ReturnedToHub. Legacy actor IDs remain NULL, and pre-lifecycle attempts retain nullable assignment links rather than fabricated associations. Previously overwritten assignments cannot be reconstructed from the old projection; their historical attempts remain intact. Migration downgrade is deliberately prohibited because restoring the old unique-per-shipment schema would discard assignment history. Use reviewed backups for rollback.

## Verification

The isolated integration executable uses real MySQL schemas and HTTP/JWT authorization, migrations, repositories, controllers, the outbox publisher and shipment receiver. Driver verification is a test double for two allowed drivers; shipment snapshot reads use real HTTP. It covers legacy data, failures, successful closure, physical receipt, dispatch release, explicit/same-driver reassignment, stale offline IDs, unauthorized access, concurrent requests, service outages, duplicate and out-of-order events. It creates only names matching `docket_lifecycle_test_[ds]_<16 hex characters>` on local ports 3309/3310, and removes those exact temporary schemas afterward. It does not migrate the application's development databases.

Set `DOCKET_TEST_MYSQL_PASSWORD` securely without printing it, then run:

```powershell
dotnet run --project DeliveryAttemptService/Tests/Lifecycle/LifecycleTests.csproj --configuration Lifecycle
```

Existing evidence/privacy regression checks remain in `Tests/EvidenceDownloadTests.csproj`. Driver browser tests use API fixtures only inside the test runner and verify that closed work leaves the list, proof can resume, and another delivery appears only after an explicit test dispatch action. Production clients always use the APIs above.
