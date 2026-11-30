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

The HTTP launch profile listens at `http://localhost:5001`. The sample requests in [ShipmentManagementService.http](ShipmentManagementService.http) use this URL and tokens issued by Identity Service.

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

### Create a shipment

```http
POST /api/shipments
Authorization: Bearer <customer-access-token>
Content-Type: application/json

{
  "recipientName": "Alice Johnson",
  "recipientPhone": "+15550101001",
  "addressLine1": "742 Evergreen Terrace",
  "city": "Springfield",
  "state": "IL",
  "postalCode": "62704",
  "country": "USA",
  "latitude": 39.7817,
  "longitude": -89.6501,
  "expectedDeliveryDate": "2026-12-05T18:00:00Z"
}
```

The API returns the created shipment, including its generated shipment ID and tracking number. Use the tracking number with the public tracking endpoint, or the shipment ID for authenticated operations. Optional create, update, and tracking request properties are shown in the DTOs and sample requests.

Instruction, reschedule, and return write operations accept an `Idempotency-Key` header so clients can safely retry requests:

```http
Idempotency-Key: client-operation-unique-key
```

For full request examples and workflows, see [ShipmentManagementService.http](ShipmentManagementService.http).
