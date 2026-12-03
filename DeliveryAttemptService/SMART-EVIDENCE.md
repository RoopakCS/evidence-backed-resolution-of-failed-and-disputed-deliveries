# Smart delivery evidence

Customer shipment creation accepts independent `requireRecipientSignature` and `requireRecipientIdVerification` flags, plus `allowAlternateRecipient`. All default to false. Staff can view these values; staff creation cannot enable them and shipment updates reject these fields. Assignment creation and explicit reassignment read the canonical shipment over the existing authenticated service boundary and snapshot the flags.

## Prepare, verify, submit

All routes use the existing Driver JWT and enforce the authenticated driver's assignment/evidence ownership.

- `POST /api/attempts/evidence-policy`: assignment ID, outcome, failure reason/sub-reason and handover selection; returns policy flags, structured options and validation errors. Incomplete selections naturally have errors.
- `POST /api/attempts/drafts`: validates selected metadata and creates a draft without closing the assignment.
- `PUT /api/attempts/{id}/draft`: updates unsubmitted metadata using `draftVersion`. Reload readiness on a version conflict.
- `GET /api/attempts/{id}/readiness`: current version, policy, confirmed capture identities and readiness.
- Existing signed upload/confirm routes now accept only drafts. `captureId` reuses upload identity on retry; each capture stores its own device time/location. SHA-256 and byte size are verified against private storage.
- `DELETE /api/evidence/{id}`: deletes an owned draft asset through a signed Cloudinary destroy request. It first commits a deletion marker; failed deletion remains retryable and prevents finalization.
- `POST /api/attempts/{id}/submit`: locks assignment and draft, rechecks metadata and confirmed artifacts, then atomically submits the attempt, closes the assignment and stages the existing dispatch/outbox lifecycle. Replays return the same result. The direct attempt endpoint also enforces policy and cannot bypass required artifacts.

Every failure requires GPS, device timestamp and a note. Failure reason and sub-reason combinations are centralized in `DeliveryEvidencePolicy`. Named-recipient unavailable/uncontactable additionally requires contact method/outcome; no failure requires a blanket photograph. Photos are recommended for locked premises, address issues and access obstacles. Safe-place successful handover requires a confirmed photo and GPS, and is unavailable for ID/signature-restricted shipments.

ID verification is the authenticated driver's attestation against the named recipient, not an automated document authenticity check. Only result, supported document category, server verification time and driver ID are stored. No document number or ID-document image field exists. Verification refusal/mismatch maps to a corresponding failed attempt. ID-restricted shipments cannot be handed to an alternate recipient even when alternates are generally permitted.

Required signatures are PNGs captured with the touch canvas and confirmed through the same private Cloudinary evidence pipeline. The client rejects an empty drawing; the server requires a confirmed PNG artifact, minimum size and stroke metadata. These checks establish captured evidence, not a certified identity or cryptographic signature.

## Privacy, recovery and retention

Existing case ownership checks protect short-lived signed downloads. New drafts are private to their recording driver and administrators. Submitted records retain the existing case-access rules; another driver's attempt history remains unavailable to drivers. Submitted evidence cannot be replaced, confirmed again, or deleted by a driver.

IndexedDB retains device files, metadata and original idempotency keys through network failures. Review uploads and verifies evidence; the final slider performs submission. The local draft is removed only after submission and linked instruction-decision acknowledgments. Failed finalization never clears local files.

An hourly cleanup worker removes only drafts inactive for seven days, using the same storage deletion marker and row lock. Storage failures leave a retryable draft; submitted evidence is excluded. Device copies survive server draft expiry and can recreate an active-assignment draft. Submitted evidence has no automatic purge here: authorized administrative retention procedures remain an operational responsibility.

The existing app does not cache assignments/assets for a cold offline launch. Captured work can be retained offline and explicitly resumed when connected. Real mobile permissions/camera behavior and production Cloudinary credentials require a deployment integration check.

## Deployment

Apply both service migrations and deploy both services plus clients together:

1. ShipmentManagementService: `20261203133348_CustomerRecipientRequirements`.
2. DeliveryAttemptService: `20261203133333_SmartDeliveryEvidence`.

Legacy requirements default to false; existing attempts are migrated as Submitted with NamedRecipient / NotPerformed defaults, retaining their evidence/history. Existing submitted attempts no longer accept appended driver evidence. Finish older in-flight client submissions before switching clients.

Run from the repository root with the normal configured service connection strings:

```powershell
dotnet ef database update --project ShipmentManagementService
dotnet ef database update --project DeliveryAttemptService
```

The focused suite migrates disposable Docker MySQL schemas only; it does not update development databases:

```powershell
$testDbPassword = docker exec docket-delivery-attempt-db sh -c 'printf %s "$MYSQL_ROOT_PASSWORD"'
$env:DOCKET_TEST_MYSQL_PASSWORD = $testDbPassword
dotnet run --project DeliveryAttemptService/Tests/SmartEvidence/SmartEvidenceTests.csproj --configuration EvidencePolicy
```

The browser fixture suite is `driverclient/tests/smart-evidence-smoke.cjs`; set `DOCKET_PLAYWRIGHT_MODULE` to an installed Playwright package and `DOCKET_TEST_URL` to the local Vite origin. Fixtures exist only in the tests. It exercises a real browser camera/canvas, local and uploaded deletion, conditional verification, readiness, and final confirmation. The MySQL suite separately exercises real services/migrations with an isolated storage HTTP handler.
