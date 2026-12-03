# Evidence download regression checks

For the current draft/verify/finalize workflow, the focused MySQL suite is
`SmartEvidence/SmartEvidenceTests.csproj`. See [SMART-EVIDENCE.md](../SMART-EVIDENCE.md)
for the isolated Docker command, covered scenarios, browser checks and migration notes.

Run from the repository root:

```powershell
dotnet build DeliveryAttemptService/DeliveryAttemptService.csproj --no-restore -p:BuildProjectReferences=false --output DeliveryAttemptService/bin/EvidenceVerification
dotnet run --project DeliveryAttemptService/Tests/EvidenceDownloadTests.csproj
```

The isolated output avoids locking conflicts with a running development service.
Existing Contracts and Docket.Security build outputs must already be available.
The dependency-free executable checks versioned and plain public IDs, format and
resource selection, signatures, expiry, ownership, unconfirmed evidence, upload
verification, idempotent confirmation and the existing upload response contract.
All HTTP responses and repository operations are in memory; no live storage or
database is contacted.

Driver privacy checks also cover reassignment: the newly assigned driver receives
only their own attempts and instruction decisions, direct access to another
driver's attempt/evidence is forbidden, and administrators retain complete history.
Historical records remain intact. These checks require rebuilding the service
output above before running the executable.
