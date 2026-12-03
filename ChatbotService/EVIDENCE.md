# Delivery evidence attachments

`get_delivery_evidence` uses the existing delivery tool base, `DeliveryAttemptService:BaseUrl`,
and the caller's original bearer JWT for every downstream request:

1. `GET /api/attempts/shipment/{shipmentId}` returns an array with each attempt's `id`
   (or `attemptId`) UUID.
2. `GET /api/evidence/attempt/{attemptId}` returns an array of **confirmed-only** records:
   `evidenceId`, `attemptId`, `mediaType`, `downloadUrl`.

The confirmed-only guarantee is required of the evidence endpoint. Its existing
contract does not require a confirmation flag. If a deployment returns pending
records, it must filter them server-side or add `isConfirmed: true`; it is unsafe
to infer confirmation from a URL alone. Explicit false `isConfirmed` or non-confirmed
`status` values are always rejected. No downstream code is changed here.

Only supported raster images with HTTPS Cloudinary URLs and matching attempt IDs
become attachments. Null URLs (including legacy evidence), other media types and
malformed records are omitted. Duplicate evidence IDs are collapsed. Downstream
failures are reported as unavailable attempts rather than silently claiming absence.

After successful nonempty attempt-history retrieval, ChatService automatically
executes the evidence tool through ToolExecutor, including status events and the
existing per-turn cache. The model receives metadata and counts, never image URLs.
The request-local tool instance holds URLs only until the response is returned.
`Messages.EvidenceReferencesJson` stores only EvidenceId/AttemptId pairs. Both history
paths refresh URLs through the existing tool with the current caller's JWT, once per
distinct attempt per page, then match exact saved IDs back to their original messages.
No temporary signed URLs are stored in the database or included in the model context.
Access-denied, missing or unavailable evidence is omitted while message text survives.

## Frontend contract

Both the normal chat response and SSE `final_response` now include an additive
`assistantMessage.attachments` array:

```json
{
  "attachments": [
    {
      "evidenceId": "UUID",
      "attemptId": "UUID",
      "mediaType": "image/jpeg",
      "url": "HTTPS Cloudinary URL returned by the evidence service"
    }
  ]
}
```

CustomerClient already retains history message attachments and renders a responsive
image grid. No frontend change is needed for history restoration. Do not attach the
JWT to Cloudinary image requests or persist signed URLs in browser conversation storage.
Messages created before this migration have null references and cannot be backfilled
automatically: request the evidence again to create a message with saved references.

## Deployment

Migration `20261202180000_PersistEvidenceReferences` adds one nullable `longtext`
column to Messages. Apply it to the ChatbotService database before starting the updated
service. No DeliveryAttemptService migration or frontend rebuild is needed for this change.
From the repository root (with the normal database configuration available):

```powershell
dotnet ef database update --project ChatbotService/ChatbotService.csproj
dotnet build ChatbotService/ChatbotService.csproj
```

Restart ChatbotService after deployment. The migration has not been applied automatically.

## Verification

Build the service first, then run the dependency-free executable regression checks:

```powershell
dotnet build ChatbotService/ChatbotService.csproj --no-restore -p:BuildProjectReferences=false --output ChatbotService/bin/EvidenceVerification
dotnet run --project ChatbotService/Tests/EvidenceTests.csproj
```

These commands assume the existing referenced Docket.Security assembly is already
built. Building project references is disabled to avoid writing into sibling services.
Tests use in-memory HTTP responses, never live evidence or LLM requests.
