# Docket Driver

The Docket Driver client lets drivers sign in, review today's assigned deliveries, record Delivered or Failed attempts, and upload delivery evidence. Driver disputes are intentionally handled outside this client.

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
- Record a Delivered or Failed attempt. Failed attempts require a reason.
- Review attempt history and upload evidence using the backend's signed-upload flow.
- Sign out to clear the local session and request refresh-token revocation.

The client currently requires network access to load assignments, submit attempts, and upload evidence; it does not yet queue work for offline synchronization.

## Checks

Run these from `driverclient`:

```sh
npm run test
npm run lint
npm run build
```
