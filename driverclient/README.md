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

Photos and submission progress are persisted in IndexedDB, scoped to the signed-in user. A saved submission can be resumed after a reload or network failure. Retry retains the original attempt/decision idempotency keys and skips confirmed photos by SHA-256. The UI reports partial success when an outcome exists but evidence is still pending. Only one unfinished submission is allowed at a time. Submission must be retried explicitly when connectivity returns.

This is not a complete offline PWA: assignments/app assets are not cached for a cold offline launch. The existing batch sync endpoint does not ingest evidence binaries; this client uses the existing individual idempotent endpoints and signed Cloudinary upload/confirm flow.

### Product decision and backend limits

The assignment/hub lifecycle is implemented in [DeliveryAttemptService/LIFECYCLE.md](../DeliveryAttemptService/LIFECYCLE.md). Attempt requests now require the active `assignmentId`. Delivered and failed outcomes close that exact assignment; My Deliveries refreshes immediately after the server records the outcome, even if proof upload is still pending. Closed work is available only in the driver's own history. The Delivered metric/view reads closed history. Failed work returns to a hub queue and cannot reappear without physical receipt, dispatch release and a newly created assignment. Both service migrations and updated services must be deployed together.

The updated dashboard uses one Assigned/Delivered statistics card without a progress bar or retry count. Active delivery details show only recipient, address, contact information and current instructions; they never fetch package-wide attempt or decision history. The History tab shows the driver's own records. DeliveryAttemptService now filters driver shipment-history and instruction-decision responses by the authenticated driver ID, after checking assignment. Direct attempt/evidence reads already require attempt ownership. Administrator, support and customer history permissions are unchanged, and no historical database records are modified. Restart/redeploy DeliveryAttemptService to activate the server-side restriction.

Final submission uses an outcome-specific slide-to-confirm control. Taps, partial slides and cancelled gestures do not submit. Keyboard users can advance with arrow keys or End and press Enter to confirm. The control is locked while processing and resets for deliberate retry after errors. A saved retry retains its original request/idempotency keys. Local validation requires the selected outcome, failure reason/note when failed, captured photos, and a valid instruction decision. GPS remains optional under the actual DTO. The gesture initiates the existing attempt → decision → signed upload → confirmation sequence; the current contract cannot verify uploads before creating the attempt. The success screen is shown only after every selected photo is confirmed. A separate finalize contract would be needed to defer outcome recording until after proof verification.

The supplied Driver Delivery Workflow implementation brief explicitly requires instruction acceptance/rejection, overriding the older no-accept/decline statement in the repository product context for this client. These actions create separate `Accepted`/`Declined` decision records at final submission. Declining does not choose or create a failed delivery outcome. Acceptance is not labeled `Followed`, because willingness alone is not execution proof.

The backend creates an attempt before it accepts evidence, so atomic attempt-plus-proof completion is unavailable. A pending submission must be resumed to finish evidence after partial success. Attempt-level location and time come from the first photo. All photo capture metadata is retained locally until confirmed; the current evidence API does not persist separate per-photo coordinates/timestamps. Missing GPS is permitted by the existing contract and clearly shown before submission. History discovers the driver's closed assignments through the dedicated history endpoint and retains access to their own attempts after reassignment. Device capability detection is a usability gate, not a security boundary; touch laptops and emulators can resemble tablets.

### Browser regression checks

`tests/workflow-smoke.cjs` uses isolated API fixtures (never production mocks) and a synthetic browser camera to exercise phone/tablet layouts, the desktop gate, instruction rejection, required failure notes, GPS, evidence upload and reload/retry recovery. Set `DOCKET_PLAYWRIGHT_MODULE` to an installed Playwright package and optionally `DOCKET_TEST_URL` to the running Vite server. Real mobile camera behavior and actual Cloudinary credentials/storage still need a device integration check.

## Checks

Run these from `driverclient`:

```sh
npm run test
npm run lint
npm run build
```
