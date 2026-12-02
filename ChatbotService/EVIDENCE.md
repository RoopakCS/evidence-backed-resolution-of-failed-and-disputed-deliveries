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
Message persistence remains text-only; history responses have empty attachments.
No temporary signed URLs or attachment metadata are stored in the database.

## Frontend contract (not implemented in this folder)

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

There is no React application inside ChatbotService. CustomerClient is outside the
authorized scope and has not been modified. To display images it must retain this
array from both response paths and render it separately from formatted message text,
using a responsive grid, `img` elements with `max-width: 100%`, `object-fit: contain`,
useful alt text and an image-load failure state. Do not attach the JWT to Cloudinary
image requests or persist these URLs in browser conversation storage. Reloading old
messages currently does not rehydrate images; obtaining fresh signed URLs would
require a separately scoped history/attachment-reference design.

## Verification

Build the service first, then run the dependency-free executable regression checks:

```powershell
dotnet build ChatbotService/ChatbotService.csproj --no-restore -p:BuildProjectReferences=false
dotnet run --project ChatbotService/Tests/EvidenceTests.csproj
```

These commands assume the existing referenced Docket.Security assembly is already
built. Building project references is disabled to avoid writing into sibling services.
Tests use in-memory HTTP responses, never live evidence or LLM requests.
