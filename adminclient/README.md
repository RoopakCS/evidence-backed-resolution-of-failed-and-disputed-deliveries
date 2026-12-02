# Docket Admin Client

The admin-facing delivery operations interface, built with React, TypeScript, Vite, Tailwind CSS v4, and shadcn/ui (Base UI).

## Development

From this directory:

```sh
npm install
npm run dev
```

Use `npm run build` for a production build and `npm run lint` for ESLint.

The admin client signs in through IdentityService and loads shipment pages, shipment history, public tracking, returns, reschedules, and delivery instructions from ShipmentManagementService. It also reads attempts, evidence, driver instruction decisions, and creates driver assignments through DeliveryAttemptService. The account sheet reads and updates the signed-in profile and can update driver verification through IdentityService. Sign in with an account whose role is `Administrator`. Metrics are derived only from the loaded shipment pages and attempt responses; ticket/dispute data is not shown because the backend does not expose an admin ticket endpoint.

Shipment creation and driver assignment require existing IdentityService IDs. The backend does not expose an administrator customer or driver directory, so those IDs must be obtained from the existing identity records.

The Vite development server proxies API requests to local services using these defaults:

| Service | Default URL | Override |
| --- | --- | --- |
| IdentityService | `http://localhost:5000` | `VITE_IDENTITY_API_URL` |
| ShipmentManagementService | `http://localhost:5001` | `VITE_SHIPMENT_API_URL` |
| DeliveryAttemptService | `http://localhost:5002` | `VITE_DELIVERY_ATTEMPT_API_URL` |

Set overrides in the shell or an `adminclient/.env.local` file when services use different URLs. A production deployment must provide equivalent same-origin routes: `/api/auth`, `/api/users`, and `/api/drivers` to IdentityService; `/api/shipments` to ShipmentManagementService; and `/api/driver`, `/api/attempts`, and `/api/evidence` to DeliveryAttemptService.

shadcn configuration lives in `components.json`; reusable UI primitives are in `src/components/ui`.
