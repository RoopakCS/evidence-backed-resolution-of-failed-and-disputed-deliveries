<div align="center">

<h1 align="center">
  <img src="./adminclient/public/favicon.svg" alt="" height="36" align="absmiddle" />
  Docket
</h1>

**Evidence-backed resolution of failed and disputed deliveries**

[Live demo: home.arbasil.me](https://home.arbasil.me/)

![.NET](https://img.shields.io/badge/.NET-10-512bd4?style=flat-square&logo=dotnet&logoColor=white)
![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?style=flat-square&logo=typescript&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.4-4479a1?style=flat-square&logo=mysql&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-4-ff6600?style=flat-square&logo=rabbitmq&logoColor=white)

[Overview](#overview) • [Features](#features) • [Architecture](#architecture) • [Getting started](#getting-started) • [Tests](#tests) • [Documentation](#documentation)

</div>

## Overview

When a delivery fails or is disputed, the customer says one thing, the driver remembers another, and the last scan shows neither. Docket keeps one shared **delivery case** per parcel, holding the customer's instructions, every delivery attempt and the driver's proof, so disputes are settled on evidence instead of recollection.

It is a set of ASP.NET Core services, each owning its own MySQL database, connected by authenticated HTTP and RabbitMQ events. Three React PWAs serve customers, drivers and administrators.

## Features

**Customers**
- Free-form delivery instructions with an optional drop-off photo and voice input.
- Public tracking, reschedules, returns and shareable receiver invite links.
- An AI assistant that answers from the signed-in customer's own shipments, attempts, instructions, evidence and tickets, using their access token.
- Email and in-app notifications with per-user preferences.

**Drivers**
- Proof of delivery from the live camera, touch signature, GPS and device time. There is no gallery or file upload.
- Per-shipment requirements for recipient signature, ID verification and alternate recipients.
- Resumable submissions: captures and idempotency keys stay in IndexedDB until the server confirms them.
- Self-service application with licence documents, followed by admin approval and an emailed activation link.

**Support and administration**
- Dispatch, hub-return lifecycle and customer and driver management.
- Ticket workspace and configurable exception rules. A failed delivery attempt opens a ticket automatically.
- Operations overview with charts.

## Architecture

```mermaid
flowchart LR
    Customer[Customer client] --> Identity
    Customer --> Shipment
    Customer --> Attempt
    Customer --> Chat
    Customer --> Notification
    Driver[Driver client] --> Identity
    Driver --> Attempt
    Admin[Admin client] --> Identity
    Admin --> Shipment
    Admin --> Attempt
    Admin --> Ticket

    Identity[Identity Service]
    Shipment[Shipment Management Service]
    Attempt[Delivery Attempt Service]
    Chat[Chatbot Service]
    Ticket[Ticket Management Service]
    Notification[Notification Service]
    MQ{{RabbitMQ}}

    Chat --> Shipment
    Chat --> Attempt
    Chat --> Ticket
    Chat --> Groq[(Groq)]
    Attempt <--> Shipment
    Attempt --> Identity
    Shipment --> Identity
    Attempt --> Media[(Cloudinary)]
    Shipment --> Media
    Identity --> Media

    Identity -. events .-> MQ
    Shipment -. events .-> MQ
    Attempt -. events .-> MQ
    Ticket -. events .-> MQ
    MQ -. failed attempts .-> Ticket
    MQ -. all events .-> Notification
    Notification --> SMTP[(SMTP)]
```

Services write events to a local outbox in the same transaction as their data, and a background worker publishes them to RabbitMQ. Consumers deduplicate by event ID, so delivery is at least once.

| Component | Folder | Local port | Database port |
| --- | --- | --- | --- |
| Identity: accounts, JWTs, driver applications | `IdentityService` | 5000 | 3308 |
| Shipments: tracking, instructions, reschedules, returns | `ShipmentManagementService` | 5001 | 3310 |
| Delivery attempts: assignments, evidence, dispatch | `DeliveryAttemptService` | 5002 | 3309 |
| Tickets and exception rules | `TicketManagementService` | 5003 | 3311 |
| Chat assistant | `ChatbotService` | 5004 | 3307 |
| Notifications: inbox, preferences, email | `NotificationService` | 5005 | 3312 |
| Customer portal | `customerclient` | 55434 | |
| Driver app (phones and tablets) | `driverclient` | 55478 | |
| Admin console | `adminclient` | 55776 | |

Shared libraries: `Docket.Security` (JWT and storage signing), `Docket.Messaging` (RabbitMQ publisher, subscriber and outbox worker) and `Contracts` (event shapes). The clients share design tokens from `design-system/tokens.css`.

## Getting started

### Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js](https://nodejs.org/) 22.12 or later
- [Docker](https://www.docker.com/) with Compose
- EF Core CLI: `dotnet tool install --global dotnet-ef`
- A [Cloudinary](https://cloudinary.com/) account for evidence, instruction photos, profile photos and driver documents
- A [Groq](https://console.groq.com/) API key for the assistant
- An SMTP account, if you want real emails (optional)

### 1. Clone and configure

```sh
git clone https://github.com/RoopakCS/evidence-backed-resolution-of-failed-and-disputed-deliveries.git
cd evidence-backed-resolution-of-failed-and-disputed-deliveries
cp .env.example .env
```

Edit the root `.env`. Docker Compose and every .NET service read it, and a service's own `.env` takes precedence. Add the values below, which are shared by all services:

```ini
DB_ROOT_PASSWORD=<choose-a-password>

RABBITMQ_DEFAULT_USER=<user>
RABBITMQ_DEFAULT_PASS=<password>
RABBITMQ_HOST=localhost

Jwt__SecretKey=<long-random-secret>
Jwt__Issuer=<issuer>
Jwt__Audience=<audience>

EvidenceStorage__CloudName=<cloudinary-cloud-name>
EvidenceStorage__ApiKey=<cloudinary-api-key>
EvidenceStorage__ApiSecret=<cloudinary-api-secret>
InstructionPhotoStorage__CloudName=<cloudinary-cloud-name>
InstructionPhotoStorage__ApiKey=<cloudinary-api-key>
InstructionPhotoStorage__ApiSecret=<cloudinary-api-secret>

GROQ_API_KEY=<groq-api-key>
```

Each service also needs its own database settings. Put them in the service's `.env`:

```ini
Database__Host=localhost
Database__Port=<database-port-from-the-table>
Database__Name=<database-name>
Database__Username=root
Database__Password=<DB_ROOT_PASSWORD>
```

Database names are `docket_identity`, `docket_shipment_management`, `docket_delivery_attempt`, `docket_ticket_management`, `docket_notification` and `docket_chatbot`.

Two services need a few more values:

| Service | Settings |
| --- | --- |
| Tickets | `ServiceUrls__ShipmentManagementService=http://localhost:5001`, `ServiceUrls__DeliveryAttemptService=http://localhost:5002` |
| Notifications | `ServiceUrls__ShipmentManagementService=http://localhost:5001`, `ServiceUrls__IdentityService=http://localhost:5000` |

Email is off by default. To send it, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL` and `EMAIL_DELIVERY_ENABLED=true`. Without it, notifications still appear in the inbox, but **driver activation links are not delivered**, so new drivers cannot activate.

> [!IMPORTANT]
> `.env` files are ignored by Git. Never commit secrets.

### 2. Start the infrastructure

```sh
docker compose up -d
```

This starts RabbitMQ (AMQP on 5672, management UI on `localhost:15672`) and one MySQL container per service.

### 3. Apply database migrations

From the repository root:

```sh
dotnet ef database update --project IdentityService
dotnet ef database update --project ShipmentManagementService
dotnet ef database update --project DeliveryAttemptService
dotnet ef database update --project TicketManagementService
dotnet ef database update --project NotificationService
dotnet ef database update --project ChatbotService
```

Migrations are never applied on startup. Apply Shipment and Delivery Attempt migrations together; they depend on each other.

### 4. Create the first administrator

```sh
dotnet run --project IdentityService --launch-profile http -- --bootstrap-admin
```

The command prompts for account details. It only runs in Development and only when no administrator exists.

### 5. Run the services and clients

Start each service in its own terminal:

```sh
dotnet run --project IdentityService --launch-profile http
# repeat for ShipmentManagementService, DeliveryAttemptService,
# TicketManagementService, ChatbotService and NotificationService
```

Then each client:

```sh
cd customerclient   # or driverclient, adminclient
npm ci
npm run dev
```

Open the customer portal at `http://localhost:55434`, the driver app at `http://localhost:55478/driver/` and the admin console at `http://localhost:55776/admin/`.

### 6. Try the delivery flow

1. Register a customer in the customer portal, create a shipment and add delivery instructions.
2. In the driver app, open **Apply to become a driver** and submit an application.
3. In the admin console, approve the application. The driver receives an activation email and sets a password.
4. Sign in to the driver app and set availability to **Available**.
5. In the admin console, assign the shipment to the driver.
6. In the driver app, record a failed attempt with its evidence.
7. A ticket opens automatically in the admin ticket workspace, and the customer is notified. Ask the assistant about it in the customer portal.

> [!TIP]
> The driver app blocks desktop browsers, so use a touch device or your browser's device emulation. Camera access requires HTTPS or `localhost`, so opening the dev server from a phone over plain HTTP will not allow capture.

## Progressive web apps

Each client is installable and has its own manifest, service worker scope and precache: customer at `/`, driver at `/driver/` and admin at `/admin/`. Only the app shell is cached. API responses, evidence and chat are never cached, and offline delivery records live in the driver's IndexedDB outbox. See [pwa/README.md](./pwa/README.md) for deployment and testing.

> [!NOTE]
> Offline support is partial. In-progress driver work is saved and synced later, but authenticated actions still need a connection.

## Tests

```sh
cd customerclient && npm test
cd driverclient && npm test
dotnet test NotificationService.Tests
```

RabbitMQ integration tests are skipped unless `DOCKET_RABBITMQ_TESTS=1` is set with a running broker. Each client also provides `npm run lint` and `npm run build`. The remaining .NET suites are plain executables that need MySQL, and the Playwright browser checks are described in the documents below.

## Documentation

| Topic | Document |
| --- | --- |
| Product context and principles | [AGENTS.md](./AGENTS.md) |
| Design system | [DESIGN.md](./DESIGN.md) |
| Identity API | [IdentityService/README.md](./IdentityService/README.md) |
| Driver applications | [IdentityService/Onboarding/README.md](./IdentityService/Onboarding/README.md) |
| Customer profile photos | [IdentityService/ProfilePhotos/README.md](./IdentityService/ProfilePhotos/README.md) |
| Shipment API | [ShipmentManagementService/README.md](./ShipmentManagementService/README.md) |
| Delivery attempt API | [DeliveryAttemptService/README.md](./DeliveryAttemptService/README.md) |
| Assignment and dispatch lifecycle | [DeliveryAttemptService/LIFECYCLE.md](./DeliveryAttemptService/LIFECYCLE.md) |
| Evidence capture and verification | [DeliveryAttemptService/SMART-EVIDENCE.md](./DeliveryAttemptService/SMART-EVIDENCE.md) |
| Chat service | [ChatbotService/README.md](./ChatbotService/README.md) |
| Chat evidence attachments | [ChatbotService/EVIDENCE.md](./ChatbotService/EVIDENCE.md) |
| Notifications, messaging and email | [NotificationService/AGENTS.md](./NotificationService/AGENTS.md) |
| PWA build and testing | [pwa/README.md](./pwa/README.md), [pwa/TESTING.md](./pwa/TESTING.md) |
| Clients | [customerclient](./customerclient/README.md), [driverclient](./driverclient/README.md), [adminclient](./adminclient/README.md) |
