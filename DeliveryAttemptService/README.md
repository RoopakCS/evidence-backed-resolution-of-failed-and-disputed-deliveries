# Delivery Attempt Service API

The current assignment, hub-return, dispatch and reassignment workflow is documented in [LIFECYCLE.md](LIFECYCLE.md), including migration/deployment order and integration checks. Assignment creation is administrator-only, creates a new immutable identity, and requires `idempotencyKey`. Attempts require `assignmentId`; delivered and failed outcomes both close that assignment. Active work and closed history use separate endpoints.

The Delivery Attempt Service exposes APIs for driver assignments, delivery attempts, evidence, instruction decisions, and offline synchronization. Its unauthenticated `GET /health` endpoint is a liveness check: it returns HTTP `200` with `Healthy` when the service process is responding and does not probe the database.

## Base URL

Use the host and port configured for the service, for example:

```text
https://localhost:<port>
```

All API endpoints require a bearer token unless stated otherwise. The `/health` endpoint is public.

```http
Authorization: Bearer <access-token>
Content-Type: application/json
```

The token must contain the required role and user ID claims.

## Endpoint Summary

| Method | Route | Required role(s) | Purpose |
|---|---|---|---|
| `GET` | `/health` | Public | Check that the service process is responding |
| `POST` | `/api/attempts` | `Driver` | Record a delivery attempt |
| `GET` | `/api/attempts/{attemptId}` | `Driver`, `SupportAgent`, `Administrator`, `Customer` | Get one delivery attempt |
| `GET` | `/api/attempts/shipment/{shipmentId}` | `Driver`, `SupportAgent`, `Administrator`, `Customer` | Get attempts for a shipment |
| `GET` | `/api/driver/assignments` | `Driver` | Get the authenticated driver's assignments |
| `POST` | `/api/driver/assignments` | `Administrator` | Explicitly create a new assignment |
| `GET` | `/api/driver/assignments/history` | `Driver` | Get the authenticated driver's closed assignments |
| `GET` | `/api/dispatch/shipments?stage=AwaitingReturn` | `Administrator` | View the hub/dispatch queue |
| `POST` | `/api/dispatch/shipments/{shipmentId}/confirm-return` | `Administrator` | Confirm physical hub receipt |
| `POST` | `/api/dispatch/shipments/{shipmentId}/ready-for-reassignment` | `Administrator` | Release a received parcel to dispatch |
| `POST` | `/api/evidence/upload-url` | `Driver` | Create a presigned evidence upload URL |
| `POST` | `/api/evidence/confirm` | `Driver` | Confirm an evidence upload |
| `GET` | `/api/evidence/attempt/{attemptId}` | `Driver`, `SupportAgent`, `Administrator`, `Customer` | Get evidence for an attempt |
| `POST` | `/api/driver/instructions/decision` | `Driver` | Record an instruction decision |
| `GET` | `/api/driver/instructions/shipment/{shipmentId}/decisions` | `Driver`, `SupportAgent`, `Administrator`, `Customer` | Get instruction decisions for a shipment |
| `POST` | `/api/driver/sync` | `Driver` | Synchronize offline actions |

---

## 1. Record a Delivery Attempt

```http
POST /api/attempts
```

**Role:** `Driver`

### Request body

```json
{
  "assignmentId": "880e8400-e29b-41d4-a716-446655440003",
  "shipmentId": "550e8400-e29b-41d4-a716-446655440000",
  "result": "Delivered",
  "failureReason": null,
  "attemptNote": "Delivered to recipient",
  "latitude": 40.7128,
  "longitude": -74.006,
  "capturedAt": "2026-11-29T10:30:00Z",
  "idempotencyKey": "attempt-2026-11-29-001"
}
```

For a failed attempt, `failureReason` and `attemptNote` are required:

```json
{
  "assignmentId": "880e8400-e29b-41d4-a716-446655440003",
  "shipmentId": "550e8400-e29b-41d4-a716-446655440000",
  "result": "Failed",
  "failureReason": "RecipientUnavailable",
  "attemptNote": "Recipient was not available at the delivery address",
  "latitude": 40.7128,
  "longitude": -74.006,
  "capturedAt": "2026-11-29T10:30:00Z",
  "idempotencyKey": "attempt-2026-11-29-002"
}
```

A new attempt returns `201 Created`. Repeating a request with the same idempotency key and payload returns the previously created result with `200 OK`.

### Response example

```json
{
  "attemptId": "660e8400-e29b-41d4-a716-446655440001",
  "assignmentId": "880e8400-e29b-41d4-a716-446655440003",
  "shipmentId": "550e8400-e29b-41d4-a716-446655440000",
  "driverId": "770e8400-e29b-41d4-a716-446655440002",
  "result": "Delivered",
  "failureReason": null,
  "attemptNote": "Delivered to recipient",
  "latitude": 40.7128,
  "longitude": -74.006,
  "capturedAt": "2026-11-29T10:30:00Z",
  "receivedAt": "2026-11-29T10:30:15Z",
  "createdAt": "2026-11-29T10:30:15Z",
  "evidence": []
}
```

## 2. Get a Delivery Attempt

```http
GET /api/attempts/{attemptId}
```

**Roles:** `Driver`, `SupportAgent`, `Administrator`, `Customer`

Example:

```http
GET /api/attempts/660e8400-e29b-41d4-a716-446655440001
```

No request body is accepted.

## 3. Get Attempts for a Shipment

```http
GET /api/attempts/shipment/{shipmentId}
```

**Roles:** `Driver`, `SupportAgent`, `Administrator`, `Customer`

Example:

```http
GET /api/attempts/shipment/550e8400-e29b-41d4-a716-446655440000
```

No request body is accepted. The response is an array of `AttemptResponse` objects.

## 4. Get Driver Assignments

```http
GET /api/driver/assignments?date=2026-11-29T00:00:00Z
```

**Role:** `Driver`

The `date` query parameter is optional. No request body is accepted.

### Response example

```json
[
  {
	"shipmentId": "550e8400-e29b-41d4-a716-446655440000",
	"trackingNumber": "1Z999AA10123456784",
	"recipientName": "John Doe",
	"recipientPhone": "+1-555-123-4567",
	"addressLine1": "123 Main St",
	"addressLine2": "Apt 4B",
	"city": "New York",
	"state": "NY",
	"postalCode": "10001",
	"country": "USA",
	"latitude": 40.7128,
	"longitude": -74.006,
	"deliveryState": "Pending",
	"instructions": []
  }
]
```

## 5. Create or Update a Driver Assignment

```http
POST /api/driver/assignments
```

**Role:** `Administrator`

### Request body

```json
{
  "shipmentId": "550e8400-e29b-41d4-a716-446655440000",
  "idempotencyKey": "new-assignment-request-001",
  "driverId": "770e8400-e29b-41d4-a716-446655440002",
  "customerId": "bb0e8400-e29b-41d4-a716-446655440006",
  "trackingNumber": "1Z999AA10123456784",
  "recipientName": "John Doe",
  "recipientPhone": "+1-555-123-4567",
  "addressLine1": "123 Main St",
  "addressLine2": "Apt 4B",
  "city": "New York",
  "state": "NY",
  "postalCode": "10001",
  "country": "USA",
  "latitude": 40.7128,
  "longitude": -74.006,
  "scheduledDate": "2026-11-29T14:00:00Z",
  "instructions": [
	{
	  "id": "990e8400-e29b-41d4-a716-446655440004",
	  "instructionType": "SpecialHandling",
	  "instructionText": "Ring doorbell twice",
	  "status": "Pending"
	}
  ]
}
```

## 6. Create an Evidence Upload URL

```http
POST /api/evidence/upload-url
```

**Role:** `Driver`

The service accepts files up to 100 MB. The response contains a presigned URL. Upload the file directly to that URL using the returned headers before confirming the upload.

### Request body

```json
{
  "attemptId": "660e8400-e29b-41d4-a716-446655440001",
  "fileName": "delivery-photo-001.jpg",
  "mediaType": "image/jpeg",
  "fileSize": 2097152,
  "evidenceType": "DeliveryPhoto"
}
```

### Response example

```json
{
  "evidenceId": "880e8400-e29b-41d4-a716-446655440003",
  "uploadUrl": "https://example-bucket.s3.amazonaws.com/presigned-upload-url",
  "objectKey": "delivery-attempts/660e8400-e29b-41d4-a716-446655440001/delivery-photo-001.jpg",
  "expiration": "2026-11-29T11:30:00Z",
  "requiredUploadHeaders": {}
}
```

## 7. Confirm an Evidence Upload

```http
POST /api/evidence/confirm
```

**Role:** `Driver`

### Request body

```json
{
  "evidenceId": "880e8400-e29b-41d4-a716-446655440003",
  "contentHash": "abc123def4567890",
  "metadata": {
	"width": "1920",
	"height": "1080"
  },
  "uploadConfirmation": true
}
```

## 8. Get Evidence for an Attempt

```http
GET /api/evidence/attempt/{attemptId}
```

**Roles:** `Driver`, `SupportAgent`, `Administrator`, `Customer`

Example:

```http
GET /api/evidence/attempt/660e8400-e29b-41d4-a716-446655440001
```

No request body is accepted.

### Response example

```json
[
  {
	"evidenceId": "880e8400-e29b-41d4-a716-446655440003",
	"attemptId": "660e8400-e29b-41d4-a716-446655440001",
	"evidenceType": "DeliveryPhoto",
	"mediaType": "image/jpeg",
	"contentHash": "abc123def4567890",
	"uploadedAt": "2026-11-29T10:30:20Z",
	"downloadUrl": null
  }
]
```

## 9. Record an Instruction Decision

```http
POST /api/driver/instructions/decision
```

**Role:** `Driver`

### Request body

```json
{
  "instructionId": "990e8400-e29b-41d4-a716-446655440004",
  "shipmentId": "550e8400-e29b-41d4-a716-446655440000",
  "decision": "Accepted",
  "reason": "Instruction acknowledged and will be followed",
  "decidedAt": "2026-11-29T09:00:00Z",
  "idempotencyKey": "decision-2026-11-29-001"
}
```

`decision` can be `Accepted` or `Declined`. A new decision returns `201 Created`; a previously processed idempotent request returns `200 OK`.

## 10. Get Instruction Decisions for a Shipment

```http
GET /api/driver/instructions/shipment/{shipmentId}/decisions
```

**Roles:** `Driver`, `SupportAgent`, `Administrator`, `Customer`

Example:

```http
GET /api/driver/instructions/shipment/550e8400-e29b-41d4-a716-446655440000/decisions
```

No request body is accepted.

## 11. Synchronize Offline Actions

```http
POST /api/driver/sync
```

**Role:** `Driver`

### Request body

```json
{
  "actions": [
	{
	  "actionId": "offline-001",
	  "actionType": "RecordAttempt",
	  "idempotencyKey": "attempt-offline-2026-11-29-001",
	  "capturedAt": "2026-11-29T08:00:00Z",
	  "payloadJson": "{\"assignmentId\":\"880e8400-e29b-41d4-a716-446655440003\",\"shipmentId\":\"550e8400-e29b-41d4-a716-446655440000\",\"result\":\"Delivered\",\"attemptNote\":\"Left with doorman\",\"capturedAt\":\"2026-11-29T08:00:00Z\",\"idempotencyKey\":\"attempt-offline-2026-11-29-001\"}"
	},
	{
	  "actionId": "offline-002",
	  "actionType": "RecordDecision",
	  "idempotencyKey": "decision-offline-2026-11-29-001",
	  "capturedAt": "2026-11-29T08:15:00Z",
	  "payloadJson": "{\"instructionId\":\"990e8400-e29b-41d4-a716-446655440004\",\"shipmentId\":\"550e8400-e29b-41d4-a716-446655440000\",\"decision\":\"Accepted\",\"decidedAt\":\"2026-11-29T08:15:00Z\",\"idempotencyKey\":\"decision-offline-2026-11-29-001\"}"
	}
  ]
}
```

`actions` must contain at least one item. `payloadJson` is a JSON string, not a nested JSON object.

### Response example

```json
{
  "results": [
	{
	  "actionId": "offline-001",
	  "idempotencyKey": "attempt-offline-2026-11-29-001",
	  "status": "Accepted",
	  "serverEntityId": "660e8400-e29b-41d4-a716-446655440001",
	  "errorCode": null,
	  "message": null
	},
	{
	  "actionId": "offline-002",
	  "idempotencyKey": "decision-offline-2026-11-29-001",
	  "status": "Accepted",
	  "serverEntityId": "aa0e8400-e29b-41d4-a716-446655440005",
	  "errorCode": null,
	  "message": null
	}
  ]
}
```

## Enum Values

### `AttemptResult`

- `Delivered`
- `Failed`

### `FailureReason`

- `RecipientUnavailable`
- `AddressIssue`
- `AccessBlocked`
- `RecipientRefused`
- `Other`

### `EvidenceType`

- `DeliveryPhoto`
- `Signature`
- `Audio`

### `DriverInstructionDecision`

- `Accepted`
- `Declined`
- `Followed`
- `NotFollowed`

## Validation and Authorization Notes

- All routes require authentication.
- Driver-only routes use the authenticated driver's ID from the token; the driver ID is not supplied in the request body for those operations.
- A failed delivery attempt must include `failureReason` and `attemptNote`.
- `shipmentId`, `attemptId`, `evidenceId`, and related identifiers must be valid, non-empty GUIDs.
- `latitude` must be between `-90` and `90`; `longitude` must be between `-180` and `180`.
- `fileSize` must be between 1 byte and 100 MB.
- Idempotency keys prevent duplicate delivery attempts and instruction decisions.
- Authorization also checks ownership or assignment where applicable; having a permitted role alone may not grant access to every resource.
