# Docket Admin — Dispatch

A small assignment screen built with native forms, a table and minimal CSS using the shared Docket tokens. Existing Base UI components remain in the repository; the dispatch screen needs no new UI dependencies.

## Use

1. Sign in with an existing Administrator account.
2. Search by tracking number, recipient or city and select a shipment.
3. Choose an available, verified, active driver by name/email.
4. Choose the delivery date (UTC), then click **Assign shipment**.

Only eligible shipments appear by default. Uncheck the filter to inspect other shipments. Existing active assignments and delivered shipments cannot be selected. Customer signature/ID requirements are visible and remain unchanged.

If no drivers appear, the driver should open **Driver app → Profile → Set available**, then refresh the admin screen. Administrators do not silently change a driver's availability here.

## Create driver accounts

Expand **Create driver / Manage drivers**, enter the driver's name, email, phone, licence and vehicle details, then submit. The admin-only `POST /api/drivers/accounts` creates an inactive Driver login and its pending, unavailable profile atomically. IdentityService stages an activation email with a single-use link. The driver chooses their own password in the Driver app; the account becomes active after activation. No administrator-supplied password is sent. The form clears after success.

Review the licence/vehicle details in the driver table and click **Verify reviewed driver**. The driver can then log in and mark themselves Available. Verification alone does not change availability. Duplicate email, phone or licence values are rejected.

Deploy/restart the updated **IdentityService** along with this client before using account creation. This feature uses the existing tables and needs no migration. The new dedicated route returns 404 on an older service, avoiding creation of an incomplete account by a service that ignores the profile fields.

Expand **Hub returns** for failed deliveries. Confirm receipt only after physical return, then release the parcel for reassignment. It becomes selectable above. Each step uses the existing backend workflow; no automatic return confirmation or reassignment occurs.

Retries reuse the original action key, and the backend remains authoritative for conflicts and assignment eligibility. Driver availability is rechecked immediately before assignment. The screen does not provide a manual database or user-ID entry workflow.

## Development

Run `npm install`, then `npm run dev` from this directory. The default port is **55776**.
Run `npm run build` and `npm run lint` for verification.

| Service | Default URL | Environment override |
| --- | --- | --- |
| IdentityService | http://localhost:5000 | VITE_IDENTITY_API_URL |
| ShipmentManagementService | http://localhost:5001 | VITE_SHIPMENT_API_URL |
| DeliveryAttemptService | http://localhost:5002 | VITE_DELIVERY_ATTEMPT_API_URL |

Vite forwards `/api/auth`, `/api/users`, `/api/drivers` to IdentityService; `/api/shipments` to ShipmentManagementService; and `/api/driver`, `/api/dispatch`, `/api/attempts`, `/api/evidence` to DeliveryAttemptService. Production hosting needs the same proxy routes. Restart the dev server if its proxy routes have not reloaded.

The screen reads shipment pages and the existing user, driver and dispatch directories. Assignment/hub mutations use authenticated backend APIs exclusively. All required backend endpoints already exist; this change needs no database migration.

## Focused browser check

`tests/dispatch-smoke.cjs` uses isolated API fixtures to check login, pagination, availability, existing-assignment exclusions, retry keys, physical hub receipt/release, immutable customer requirements and phone layout. Set `DOCKET_PLAYWRIGHT_MODULE` to an installed Playwright package, and `DOCKET_TEST_URL` to a running admin Vite origin, then run:

```sh
node tests/dispatch-smoke.cjs
```

Fixtures are confined to the test; the application uses real services.
