# Docket Driver

The Docket Driver client supports touch-capable phones and tablets. Drivers can review today's deliveries, inspect history, manage availability, and complete a guided delivery workflow with camera evidence. Desktop browsers receive an unsupported-device screen before the app mounts.

## Run locally

Prerequisites: Node.js and npm, plus the IdentityService and DeliveryAttemptService configured for local development.

1. From the repository root, start the services in separate terminals:

   ```sh
   dotnet run --project IdentityService --launch-profile http
   dotnet run --project DeliveryAttemptService --launch-profile http
   ```

   The Vite development proxy expects IdentityService on port `5000` and DeliveryAttemptService on port `5002`.
2. In another terminal, install dependencies and start the client:

   ```sh
   cd driverclient
   npm ci
   npm run dev
   ```

3. Sign in with an active Driver account. The driver must have assignments scheduled for the current UTC date to see deliveries.

The development server listens on port `55478`. Vite proxies `/identity` and `/delivery` to the local services, so browser requests remain same-origin. For a different deployment, set `VITE_IDENTITY_API_BASE_URL` and `VITE_DELIVERY_API_BASE_URL` to the respective service base URLs.

## Driver workflow

- View and filter assigned deliveries, then open a stop for its recipient and address details.
- Review instructions, record willingness or an obstacle, then select Delivered or Failed. Failed attempts require a reason and a written note.
- Capture one or more photos using the live rear camera. No gallery or file-picker upload is available. Camera access requires HTTPS (or localhost); allow camera and location permissions.
- Review evidence, outcome, instruction decision, timestamp and GPS before submission. Location failures are shown explicitly; missing coordinates are never invented.
- Review complete attempt timelines and request fresh authorized evidence download links.
- Use My Profile to inspect driver verification/vehicle information and change availability.
- Sign out to clear the local session and request refresh-token revocation.

Photos, signatures and submission progress are persisted in IndexedDB, scoped to the signed-in user. Resume after a reload/network failure with the original attempt/decision keys and capture identities. Preparation verifies evidence while the assignment stays active. Only final submission closes it. One unfinished submission is retained at a time; retry explicitly when connectivity returns.

This is not a complete offline PWA: assignments/app assets are not cached for a cold offline launch. The existing batch sync endpoint does not ingest evidence binaries; this client uses the existing individual idempotent endpoints and signed Cloudinary upload/confirm flow.

### Product decision and backend limits

The assignment/hub lifecycle is implemented in [DeliveryAttemptService/LIFECYCLE.md](../DeliveryAttemptService/LIFECYCLE.md). Attempt requests now require the active `assignmentId`. Delivered and failed outcomes close that exact assignment; My Deliveries refreshes after final submission, once applicable evidence is verified. Closed work is available only in the driver's own history. The Delivered metric/view reads closed history. Failed work returns to a hub queue and cannot reappear without physical receipt, dispatch release and a newly created assignment. Both service migrations and updated services must be deployed together.

The updated dashboard uses one Assigned/Delivered statistics card without a progress bar or retry count. Active delivery details show only recipient, address, contact information and current instructions; they never fetch package-wide attempt or decision history. The History tab shows the driver's own records. DeliveryAttemptService now filters driver shipment-history and instruction-decision responses by the authenticated driver ID, after checking assignment. Direct attempt/evidence reads already require attempt ownership. Administrator, support and customer history permissions are unchanged, and no historical database records are modified. Restart/redeploy DeliveryAttemptService to activate the server-side restriction.

Final submission uses an outcome-specific slide-to-confirm control after server readiness checks. Taps, partial slides and cancelled gestures do not submit. Keyboard users can advance with arrow keys or End and press Enter. The server independently rechecks policy and confirmed evidence at finalization. Failed attempts require a valid reason/sub-reason, note and GPS; unavailable named recipients also require contact details. Photos are conditional, rather than mandatory for every failure.

The supplied Driver Delivery Workflow implementation brief explicitly requires instruction acceptance/rejection, overriding the older no-accept/decline statement in the repository product context for this client. These actions create separate `Accepted`/`Declined` decision records at final submission. Declining does not choose or create a failed delivery outcome. Acceptance is not labeled `Followed`, because willingness alone is not execution proof.

Customer-selected ID/signature requirements are shown only when applicable. ID checking records a driver attestation and document category, never a document number or ID photo. Touch signatures use private Cloudinary storage and become immutable with submitted evidence. See [SMART-EVIDENCE.md](../DeliveryAttemptService/SMART-EVIDENCE.md) for draft/finalization APIs, retention, migrations and deployment notes. History continues to expose only the authenticated driver’s records.

### Browser regression checks

`tests/smart-evidence-smoke.cjs` uses isolated API fixtures and a synthetic browser camera to check failed delivery without a photo, deletion/replacement of required evidence, recipient ID/signature capture, server readiness, and deliberate final confirmation. Set `DOCKET_PLAYWRIGHT_MODULE` to an installed Playwright package and `DOCKET_TEST_URL` to the running Vite origin. The focused MySQL suite exercises the real backend; real mobile hardware and production Cloudinary credentials still need a deployment integration check.

## Checks

Run these from `driverclient`:

```sh
npm run test
npm run lint
npm run build
```
