# Shipment Management Service

Shipment Management Service provides shipment lifecycle and tracking APIs, including customer delivery instructions, reschedule requests, and returns. Public tracking is available by tracking number and returns a limited, non-PII status response.

## Run locally

Prerequisites: .NET 10 SDK and a MySQL 8.4 database.

1. Configure the `Database` and `Jwt` settings in `appsettings.Development.json` or with environment variables. Use the same JWT issuer, audience, and signing key as Identity Service so its access tokens can be validated. Keep secret values out of source control.
2. Start the Shipment Management database from the repository root if using Docker Compose:

   ```sh
   docker compose up -d shipment-management-db
   ```

   The compose service is configured for database `docket_shipment_management` on host port `3310`. Set `DB_ROOT_PASSWORD` for Compose and configure the service's database credentials to match your local setup.
3. Apply the EF Core migrations, then start the API:

   ```sh
   dotnet ef database update --project ShipmentManagementService --startup-project ShipmentManagementService
   dotnet run --project ShipmentManagementService --launch-profile http
   ```

The HTTP launch profile listens at `http://localhost:5001`. The examples below use this base URL and access tokens issued by Identity Service.

The unauthenticated `GET /health` endpoint returns HTTP `200` with `Healthy` when the service process is responding. It is a liveness check and does not probe the database.

### Configuration

| Setting | Purpose |
|---|---|
| `Database:Host` | MySQL hostname |
| `Database:Port` | MySQL port |
| `Database:Name` | Database name |
| `Database:Username` | Database user |
| `Database:Password` | Database password |
| `Jwt:SecretKey` | Signing key used to validate access tokens |
| `Jwt:Issuer` | Expected token issuer |
| `Jwt:Audience` | Expected token audience |

ASP.NET Core environment variables can override configuration, for example `Database__Host` and `Jwt__SecretKey`.

## API

All routes require a bearer access token unless marked **Public**:

```http
Authorization: Bearer <access-token>
```

| Method | Route | Access | Purpose |
|---|---|---|---|
| `GET` | `/health` | Public | Check that the service process is responding |
| `GET` | `/api/shipments/track/{trackingNumber}` | Public | Look up limited shipment status by tracking number |
| `GET` | `/api/shipments?page=1&pageSize=20` | Authenticated | List shipments visible to the caller |
| `GET` | `/api/shipments/{id}` | Authenticated | Read shipment details |
| `POST` | `/api/shipments` | Customer, SupportAgent, Administrator | Create a shipment |
| `PUT` | `/api/shipments/{id}` | Customer, SupportAgent, Administrator | Update shipment details |
| `GET` | `/api/shipments/{id}/history` | Authenticated | Read shipment status history |
| `POST` | `/api/shipments/{id}/tracking` | SupportAgent, Administrator | Record a tracking status update |
| `GET` | `/api/shipments/{shipmentId}/instructions` | Authenticated | List delivery instructions |
| `POST` | `/api/shipments/{shipmentId}/instructions` | Customer, SupportAgent, Administrator | Create an instruction |
| `PUT` | `/api/shipments/{shipmentId}/instructions/{instructionId}` | Customer, SupportAgent, Administrator | Update an instruction |
| `GET` | `/api/shipments/{shipmentId}/reschedules` | Authenticated | List reschedule requests |
| `POST` | `/api/shipments/{shipmentId}/reschedules` | Customer, SupportAgent, Administrator | Request a reschedule |
| `POST` | `/api/shipments/{shipmentId}/reschedules/{requestId}/process` | SupportAgent, Administrator | Approve or reject a reschedule |
| `GET` | `/api/shipments/{shipmentId}/returns` | Authenticated | List return requests |
| `POST` | `/api/shipments/{shipmentId}/returns` | Customer, SupportAgent, Administrator | Initiate a return |
| `PATCH` | `/api/shipments/{shipmentId}/returns/{returnId}/status` | SupportAgent, Administrator | Update a return status |

Authenticated access is also checked against shipment ownership and role where applicable; having a valid token alone does not grant access to every shipment.

### Shipment lifecycle and tracking

Create a shipment as a Customer. `expectedDeliveryDate` is required; coordinates and `initialInstructions` are optional.

```http
POST http://localhost:5001/api/shipments
Authorization: Bearer <customer-access-token>
Content-Type: application/json

{
  "customerId": null,
  "recipientName": "Alice Johnson",
  "recipientPhone": "+15550101001",
  "addressLine1": "742 Evergreen Terrace",
  "addressLine2": "Apt 4B",
  "city": "Springfield",
  "state": "IL",
  "postalCode": "62704",
  "country": "USA",
  "latitude": 39.7817,
  "longitude": -89.6501,
  "expectedDeliveryDate": "2026-12-05T18:00:00Z",
  "initialInstructions": [
    {
      "instructionType": "DeliveryLocation",
      "dropOffPlace": "Front porch",
      "gateOrAccessCode": "4421#",
      "floor": "2",
      "door": "4B",
      "instructionText": "Leave behind the planter if no one answers.",
      "photoUrl": "https://example.com/instructions/porch.jpg"
    }
  ]
}
```

The service responds with `201 Created` and a shipment object containing its generated `id` and `trackingNumber`. Use the shipment ID for authenticated operations and the tracking number for public tracking.

List shipments visible to the caller. Pagination defaults to page 1 with 20 results:

```http
GET http://localhost:5001/api/shipments?page=1&pageSize=20
Authorization: Bearer <access-token>
```

Fetch one shipment by ID:

```http
GET http://localhost:5001/api/shipments/<shipment-guid>
Authorization: Bearer <access-token>
```

Update shipment properties by sending only the fields to change:

```http
PUT http://localhost:5001/api/shipments/<shipment-guid>
Authorization: Bearer <customer-access-token>
Content-Type: application/json

{
  "recipientPhone": "+15550109999",
  "addressLine2": "Apt 4C",
  "expectedDeliveryDate": "2026-12-06T18:00:00Z"
}
```

Anyone with the tracking number can retrieve a public, non-PII status summary:

```http
GET http://localhost:5001/api/shipments/track/<tracking-number>
```

The response includes tracking number, status, status update time and age, expected delivery date, city, state, country, and status history. It does not expose customer contact details.

An authenticated user can read status history:

```http
GET http://localhost:5001/api/shipments/<shipment-guid>/history
Authorization: Bearer <access-token>
```

Support Agents and Administrators can add a tracking update:

```http
POST http://localhost:5001/api/shipments/<shipment-guid>/tracking
Authorization: Bearer <support-or-administrator-access-token>
Content-Type: application/json

{
  "status": "InTransit",
  "note": "Arrived at regional sorting facility.",
  "location": "Chicago, IL",
  "occurredAt": "2026-12-02T09:30:00Z"
}
```

Valid shipment statuses are `Created`, `Pending`, `InTransit`, `OutForDelivery`, `Delivered`, `DeliveryFailed`, `Rescheduled`, `ReturnInitiated`, `Returned`, and `Cancelled`.

### Delivery instructions

List instructions for a shipment:

```http
GET http://localhost:5001/api/shipments/<shipment-guid>/instructions
Authorization: Bearer <access-token>
```

Create an instruction. Write operations accept an optional `Idempotency-Key` header; reuse the same key and payload when retrying the same operation.

```http
POST http://localhost:5001/api/shipments/<shipment-guid>/instructions
Authorization: Bearer <customer-access-token>
Idempotency-Key: instruction-create-001
Content-Type: application/json

{
  "instructionType": "DeliveryLocation",
  "dropOffPlace": "Mailroom",
  "gateOrAccessCode": "1234*",
  "floor": "1",
  "door": "Mailroom A",
  "instructionText": "Ring bell #102 on arrival.",
  "photoUrl": "https://example.com/instructions/mailroom.jpg"
}
```

Allowed instruction types are `DeliveryLocation`, `ContactPreference`, `DeliveryTime`, `SpecialHandling`, and `Other`.

Instructions also accept optional `audioUrl` and `videoUrl` fields alongside `photoUrl` (valid URLs, up to 2048 characters each). An instruction can contain text, a drop-off place, or media alone. These URLs are included in instruction responses and new driver assignment snapshots. Existing active assignments can fetch the current instruction list through the driver-authorized `GET /api/driver/assignments/{shipmentId}/instructions` endpoint in DeliveryAttemptService.

Customers can record a voice instruction in the instruction form, preview or remove it, then save. The frontend requests `POST /api/shipments/{shipmentId}/instructions/audio-upload-url` with `fileName` and `mediaType` (`audio/webm`, `audio/mp4`, or `audio/ogg`). The endpoint checks shipment ownership and editability and returns a signed upload ticket with `audioUrl`. It uses the existing `InstructionPhotoStorage` configuration and Cloudinary's audio-capable `video` resource type. The recording is uploaded before its URL is saved on the instruction; a failed save keeps the local recording for retry. Recording requires microphone permission and a secure browser origin. No additional migration is needed if `InstructionAudioVideo` is already applied. Video recording in the customer form is not included.

Apply the `20261204060457_InstructionAudioVideo` migration before deploying this change. The migration adds nullable audio and video URL columns and does not change existing photos or text. The driver displays saved assignment instructions if the refresh fails; media playback still requires an available media URL and connection.

Update an instruction:

```http
PUT http://localhost:5001/api/shipments/<shipment-guid>/instructions/<instruction-guid>
Authorization: Bearer <customer-access-token>
Idempotency-Key: instruction-update-001
Content-Type: application/json

{
  "dropOffPlace": "Reception desk",
  "gateOrAccessCode": "9876#",
  "instructionText": "Hand over to concierge if unavailable."
}
```

Instruction responses contain IDs, type, drop-off details, status, and created/updated timestamps.

### Reschedule requests

Customers, Support Agents, and Administrators can request a reschedule:

```http
POST http://localhost:5001/api/shipments/<shipment-guid>/reschedules
Authorization: Bearer <customer-access-token>
Idempotency-Key: reschedule-create-001
Content-Type: application/json

{
  "requestedDeliveryDate": "2026-12-10T15:00:00Z",
  "reason": "Will be away on the original delivery date."
}
```

List requests for the shipment:

```http
GET http://localhost:5001/api/shipments/<shipment-guid>/reschedules
Authorization: Bearer <access-token>
```

Support Agents and Administrators process a request with `Approve` or `Reject`:

```http
POST http://localhost:5001/api/shipments/<shipment-guid>/reschedules/<request-guid>/process
Authorization: Bearer <support-or-administrator-access-token>
Idempotency-Key: reschedule-process-001
Content-Type: application/json

{
  "decision": "Approve",
  "reason": "Confirmed with the carrier."
}
```

Reschedule responses include request ID, requested date, reason, status, request time, and processing details. Status values are `Pending`, `Approved`, `Rejected`, and `Cancelled`.

### Returns

Initiate a return:

```http
POST http://localhost:5001/api/shipments/<shipment-guid>/returns
Authorization: Bearer <customer-access-token>
Idempotency-Key: return-initiate-001
Content-Type: application/json

{
  "returnReason": "No longer needed."
}
```

List returns for a shipment:

```http
GET http://localhost:5001/api/shipments/<shipment-guid>/returns
Authorization: Bearer <access-token>
```

Support Agents and Administrators can update the return status:

```http
PATCH http://localhost:5001/api/shipments/<shipment-guid>/returns/<return-guid>/status
Authorization: Bearer <support-or-administrator-access-token>
Content-Type: application/json

{
  "status": "ReturnedToSender"
}
```

Return statuses are `Initiated`, `Approved`, `InTransit`, `ReturnedToSender`, and `Cancelled`. Return responses contain the return and shipment IDs, reason, status, and timestamps.

### Validation and errors

- Protected endpoints return `401 Unauthorized` when the access token is missing or invalid.
- A valid role does not bypass shipment ownership checks; unauthorized resource access may return `403 Forbidden` or `404 Not Found`.
- Create and update requests are validated. For example, recipient name, phone, address, city, state, postal code, country, and expected delivery date are required when creating a shipment.
- Longitude must be between `-180` and `180`; latitude must be between `-90` and `90`.
- `Idempotency-Key` is optional and is supported on instruction, reschedule, and return writes; use a unique key per operation and reuse it only to retry that same operation.
