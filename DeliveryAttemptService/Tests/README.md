# Evidence download regression checks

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
