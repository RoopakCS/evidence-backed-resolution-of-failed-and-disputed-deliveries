# Driver applications

Applications are separate from identity users. Pending and rejected applications cannot authenticate. Approval atomically records the administrator's decision and creates an inactive Driver, a verified profile, an activation token, and the existing DriverCreated outbox event. RabbitMQ and NotificationService deliver the existing activation email. Activation establishes the password and enables login. Existing drivers remain supported.

## Applicant APIs

- POST /api/driver-applications: multipart personal, licence and vehicle details, licence and Aadhaar files. PDF, JPEG and PNG; maximum 5 MB per file. Supply X-Application-Key, a client-generated 32-byte random hexadecimal receipt. Reuse the same key for retries.
- GET /api/driver-applications/{id}/status: supply the matching private receipt in X-Application-Key. Returns the decision, timestamps and any rejection reason, never documents or other applicants' details.

The receipt is hashed at rest. DriverClient keeps it locally and provides a private tracking link with the key in a URL fragment. Losing the receipt does not permit a second application under the same email, phone or licence.

## Administrator APIs

All require an Administrator JWT.

- GET /api/driver-applications?status=Pending&page=1: paged applications, also supports Approved and Rejected.
- GET /api/driver-applications/{id}: application details without storage keys or delivery URLs.
- GET /api/driver-applications/{id}/documents/licence or /aadhaar: authenticated document bytes, no-store, with no exposed Cloudinary delivery URL.
- POST /api/driver-applications/{id}/decision: approve, rejectionReason, licenceVerified, aadhaarVerified. Approval requires both verification flags. Rejection requires a reason of at most 2000 characters. Decisions are final. A conditional Pending update inside a transaction prevents conflicting decisions.

Unique email, phone, licence and receipt indexes prevent duplicate applications, including rejected applications. Driver account creation through existing admin provisioning and generic self-registration is blocked. Approval failure rolls back the decision and all identity/outbox changes.

## Storage and deployment

EvidenceStorage configuration and Cloudinary signing are shared in Docket.Security/Storage. Configure credentials once in the repository-root .env; do not copy them to IdentityService. Existing delivery evidence continues using the same settings. Application documents use a separate driver-applications object prefix and authenticated raw storage. Only IdentityService fetches short-lived signed downloads. Public permanent document URLs are never returned.

Apply migration 20261208103318_DriverApplications through the normal deployment process. Nginx's /identity/ proxy must allow an 11 MB request body. No new broker topology, provider or event contract is needed. SMTP, RabbitMQ and DRIVER_ACCOUNT_URL remain the existing settings.

## Verification

Run IdentityService/Tests/Onboarding with DOCKET_TEST_MYSQL_PASSWORD supplied securely. It creates and drops its own isolated test database. The --cloudinary option verifies an actual authenticated upload, expiring download and denial of unsigned delivery, then removes its synthetic document. Run from the repository root so this option reads the shared storage configuration.

DriverAccounts tests cover existing invited-account compatibility. NotificationService.Tests covers activation, persistence, retry and broker behavior. DOCKET_RABBITMQ_TESTS=1 enables isolated real-broker checks; each uses its own temporary topology.
