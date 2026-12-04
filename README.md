<div align="center">
  
# Docket

**Evidence-backed resolution of failed and disputed deliveries**

![.NET](https://img.shields.io/badge/.NET-10-512bd4?style=flat-square&logo=dotnet&logoColor=white)
![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?style=flat-square&logo=typescript&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.4-4479a1?style=flat-square&logo=mysql&logoColor=white)

[Overview](#overview) • [Features](#features) • [Architecture](#architecture) • [Getting started](#getting-started) • [Tests](#tests) • [Documentation](#documentation)

</div>

## Overview

When a delivery fails or is disputed, the customer says one thing, the driver remembers another, and the last scan shows neither. Docket keeps one shared **delivery case** per parcel, holding the customer's instructions, every delivery attempt and the driver's proof, so disputes are settled on evidence instead of recollection.

It is built as a set of ASP.NET Core services, each owning its own MySQL database, with separate React clients for customers, drivers and administrators.

## Features

- **Free-form delivery instructions**, with an optional photo of the drop-off spot.
- **In-app proof of delivery**: live camera photos, touch signatures, GPS and device time. There is no gallery or file upload for driver evidence.
- **Per-shipment requirements** for recipient signature, ID verification and alternate recipients.
- **Resumable driver submissions**: captures and idempotency keys are kept in IndexedDB until the server confirms them.
- **Hub return lifecycle**: failed parcels must be physically received and released before they can be reassigned.
- **AI assistant** that looks up the signed-in customer's shipments, attempts, instructions and evidence using their own access token.
- **Public tracking**, reschedules and returns.
- **Ticketing API** with configurable exception rules, agent assignment and an audit timeline.

## Architecture

```mermaid
flowchart LR
    Customer[Customer client] --> Identity
    Customer --> Shipment
    Customer --> Attempt
    Customer --> Chat
    Driver[Driver client] --> Identity
    Driver --> Attempt
    Admin[Admin client] --> Identity
    Admin --> Shipment
    Admin --> Attempt

    Identity[Identity Service]
    Shipment[Shipment Management Service]
    Attempt[Delivery Attempt Service]
    Chat[Chatbot Service]
    Ticket[Ticket Management Service]

    Chat --> Shipment
    Chat --> Attempt
    Chat --> Groq[(Groq)]
    Attempt <--> Shipment
    Attempt --> Identity
    Shipment --> Identity
    Attempt --> Media[(Cloudinary)]
    Shipment --> Media
    Ticket --> Shipment
    Ticket --> Attempt
```

| Component | Folder | Local port | Database port |
| --- | --- | --- | --- |
| Identity: accounts, JWTs, driver verification | `IdentityService` | 5000 | 3308 |
| Shipments: tracking, instructions, reschedules, returns | `ShipmentManagementService` | 5001 | 3310 |
| Delivery attempts: assignments, evidence, dispatch | `DeliveryAttemptService` | 5002 | 3309 |
| Tickets and exception rules | `TicketManagementService` | 5003 | 3311 |
| Chat assistant | `ChatbotService` | 5004 | 3307 |
| Notifications (placeholder) | `NotificationService` | 5005 | 3312 |
| Customer portal | `customerclient` | 55434 | |
| Driver app (phones and tablets) | `driverclient` | 55478 | |
| Admin dispatch screen | `adminclient` | 55776 | |

Shared code lives in `Docket.Security` (JWT authentication) and `Contracts` (event shapes). The clients share design tokens from `design-system/tokens.css`.

## Getting started

### Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js](https://nodejs.org/) 22.12 or later
- [Docker](https://www.docker.com/) with Compose
- EF Core CLI: `dotnet tool install --global dotnet-ef`
- A [Cloudinary](https://cloudinary.com/) account for evidence and instruction photos
- A [Groq](https://console.groq.com/) API key for the assistant

### 1. Clone and start the databases

```sh
git clone https://github.com/RoopakCS/evidence-backed-resolution-of-failed-and-disputed-deliveries.git
cd evidence-backed-resolution-of-failed-and-disputed-deliveries
```

Create a `.env` file in the repository root:

```ini
DB_ROOT_PASSWORD=<choose-a-password>
```

```sh
docker compose up -d
```

### 2. Configure the services

Create a `.env` file inside each service folder. All services need the same JWT values and their own database settings:

```ini
Jwt__SecretKey=<long-random-secret>
Jwt__Issuer=<issuer>
Jwt__Audience=<audience>

Database__Host=localhost
Database__Port=<database-port-from-the-table>
Database__Name=<database-name>
Database__Username=root
Database__Password=<DB_ROOT_PASSWORD>
```

Database names are `docket_identity`, `docket_shipment_management`, `docket_delivery_attempt`, `docket_ticket_management` and `docket_chatbot`.

Then add the service-specific settings:

| Service | Settings |
| --- | --- |
| Shipments | `InstructionPhotoStorage__CloudName`, `InstructionPhotoStorage__ApiKey`, `InstructionPhotoStorage__ApiSecret` |
| Delivery attempts | `EvidenceStorage__CloudName`, `EvidenceStorage__ApiKey`, `EvidenceStorage__ApiSecret` |
| Chat assistant | `GROQ_API_KEY` |
| Tickets | `ServiceUrls__ShipmentManagementService=http://localhost:5001`, `ServiceUrls__DeliveryAttemptService=http://localhost:5002` |

> [!IMPORTANT]
> `.env` files are ignored by Git. Never commit secrets.

### 3. Apply database migrations

Run from each service folder:

```sh
cd IdentityService && dotnet ef database update && cd ..
cd ShipmentManagementService && dotnet ef database update && cd ..
cd DeliveryAttemptService && dotnet ef database update && cd ..
cd ChatbotService && dotnet ef database update --project ChatbotService.csproj && cd ..
```

The ticket service uses a design-time factory with a fixed connection string, so pass yours explicitly:

```sh
cd TicketManagementService
dotnet ef database update --connection "Server=localhost;Port=3311;Database=docket_ticket_management;User=root;Password=<DB_ROOT_PASSWORD>"
cd ..
```

### 4. Create the first administrator

```sh
cd IdentityService
dotnet run --launch-profile http -- --bootstrap-admin
```

The command prompts for account details. It only runs in Development and only when no administrator exists.

### 5. Run the services and clients

Start each service in its own terminal, from its folder:

```sh
dotnet run --launch-profile http
```

Start each client the same way:

```sh
cd customerclient   # or driverclient, adminclient
npm ci
npm run dev
```

### 6. Try the delivery flow

1. Register a customer in the customer portal, create a shipment and add delivery instructions.
2. In the admin screen, create a driver account and verify it.
3. Sign in to the driver app and set availability to **Available**.
4. In the admin screen, assign the shipment to the driver.
5. In the driver app, record the attempt with its evidence.
6. Back in the customer portal, view the attempt or ask the assistant about it.

> [!TIP]
> The driver app blocks desktop browsers, so use a touch device or your browser's device emulation. Camera access requires HTTPS or `localhost`, which means opening the dev server from a phone over plain HTTP will not allow capture.

## Tests

```sh
cd customerclient && npm test
cd driverclient && npm test
```

Each client also provides `npm run lint` and `npm run build`. The .NET test programs are plain executables; for example:

```sh
dotnet build ChatbotService
dotnet run --project ChatbotService/Tests/EvidenceTests.csproj
```

Integration suites that need MySQL, and the Playwright browser checks, are described in the documents below.

## Documentation

| Topic | Document |
| --- | --- |
| Identity API | [IdentityService/README.md](./IdentityService/README.md) |
| Shipment API | [ShipmentManagementService/README.md](./ShipmentManagementService/README.md) |
| Delivery attempt API | [DeliveryAttemptService/README.md](./DeliveryAttemptService/README.md) |
| Assignment and dispatch lifecycle | [DeliveryAttemptService/LIFECYCLE.md](./DeliveryAttemptService/LIFECYCLE.md) |
| Evidence capture and verification | [DeliveryAttemptService/SMART-EVIDENCE.md](./DeliveryAttemptService/SMART-EVIDENCE.md) |
| Chat service | [ChatbotService/README.md](./ChatbotService/README.md) |
| Chat evidence attachments | [ChatbotService/EVIDENCE.md](./ChatbotService/EVIDENCE.md) |
| Clients | [customerclient](./customerclient/README.md), [driverclient](./driverclient/README.md), [adminclient](./adminclient/README.md) |
