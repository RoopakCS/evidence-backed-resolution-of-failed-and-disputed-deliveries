using System.Net;
using System.Security.Cryptography;
using System.Text;
using DeliveryAttemptService.Configuration;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Repositories.Interfaces;
using DeliveryAttemptService.Services.Implementations;
using DeliveryAttemptService.Services.Interfaces;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;

// No external services, credentials, packages, or database are used by these regression checks.
var checks = 0;
void Check(bool condition, string name)
{
    if (!condition) throw new Exception("FAILED: " + name);
    checks++;
}
var repo = new Repository();
var ownership = new Ownership();
var bytes = Encoding.UTF8.GetBytes("test evidence contents");
var handler = new Handler(bytes);
var service = new EvidenceService(repo, ownership, new HttpClient(handler),
    Options.Create(new EvidenceStorageSettings { CloudName = "test-cloud", ApiKey = "test-key", ApiSecret = "test-secret" }));
var publicId = $"docket/evidence/attempts/{repo.Attempt.Id:D}/proof with space";
var item = new Evidence
{
    AttemptId = repo.Attempt.Id, CreatedByDriverId = repo.Attempt.DriverId,
    ObjectKey = $"cloudinary:v1:image:png:{publicId}", MediaType = "image/jpeg",
    IsConfirmed = true, FileSize = bytes.Length,
    ContentHash = Convert.ToHexStringLower(SHA256.HashData(bytes))
};
repo.Items.Add(item);
async Task<Uri> GetUrl()
{
    var results = await service.GetEvidenceByAttemptAsync(repo.Attempt.Id, Guid.NewGuid(), "Customer");
    return new Uri(results.Single().DownloadUrl!);
}
var url = await GetUrl();
var query = QueryHelpers.ParseQuery(url.Query);
Check(query["public_id"] == publicId, "version prefix removed and public ID encoded exactly once");
Check(query["format"] == "png", "stored format wins over MIME inference");
Check(url.AbsolutePath == "/v1_1/test-cloud/image/download", "image resource route retained");
Check(query["type"] == "authenticated" && query["attachment"] == "false", "authenticated inline delivery retained");
Check(long.Parse(query["expires_at"].ToString()) > DateTimeOffset.UtcNow.ToUnixTimeSeconds(), "fresh future expiry");
var expectedSignature = Convert.ToHexStringLower(SHA1.HashData(Encoding.UTF8.GetBytes(
    $"attachment=false&expires_at={query["expires_at"]}&format=png&public_id={publicId}&timestamp={query["timestamp"]}&type=authenticatedtest-secret")));
Check(query["signature"] == expectedSignature, "signature covers corrected public ID and format");
Check(ownership.Calls == 1, "customer ownership verified before returning evidence");
Check(item.ObjectKey.StartsWith("cloudinary:v1:") && repo.Saves == 0, "retrieval never rewrites database identifiers");

foreach (var (mediaType, format) in new[] { ("image/png", "png"), ("image/jpeg", "jpg"), ("video/mp4", "mp4") })
{
    item.ObjectKey = publicId;
    item.MediaType = mediaType;
    query = QueryHelpers.ParseQuery((await GetUrl()).Query);
    Check(query["public_id"] == publicId && query["format"] == format, "plain public ID remains compatible: " + mediaType);
}
item.ObjectKey = "cloudinary:v1:video:mp4:folder/proof";
item.MediaType = "image/png";
url = await GetUrl();
Check(url.AbsolutePath.EndsWith("/video/download") && QueryHelpers.ParseQuery(url.Query)["format"] == "mp4", "stored resource type used");
item.ObjectKey = "folder/document.pdf";
item.MediaType = "application/pdf";
url = await GetUrl();
Check(url.AbsolutePath.EndsWith("/raw/download") && !QueryHelpers.ParseQuery(url.Query).ContainsKey("format"), "plain raw IDs retain file extensions without conversion");

foreach (var bad in new[] { "cloudinary:v2:image:png:folder/proof", "cloudinary:v1:image:png:", "cloudinary:v1:other:png:folder/proof" })
{
    item.ObjectKey = bad;
    try { await GetUrl(); throw new Exception("FAILED: invalid metadata accepted"); }
    catch (ServiceException ex) { Check(ex.StatusCode == 502, "invalid versioned metadata fails safely"); }
}

item.IsConfirmed = false;
var unconfirmed = await service.GetEvidenceByAttemptAsync(repo.Attempt.Id, Guid.NewGuid(), "Customer");
Check(unconfirmed.Single().DownloadUrl is null, "unconfirmed evidence never receives a URL");
item.ObjectKey = $"cloudinary:v1:image:png:{publicId}";
item.MediaType = "image/png";
var confirmation = await service.ConfirmUploadAsync(repo.Attempt.DriverId, new ConfirmEvidenceUploadRequest
{
    EvidenceId = item.Id, ContentHash = item.ContentHash, UploadConfirmation = true
});
query = QueryHelpers.ParseQuery(handler.LastUri!.Query);
Check(query["public_id"] == publicId && query["format"] == "png", "upload verification uses corrected download URL");
Check(item.IsConfirmed && item.ConfirmedAt.HasValue && repo.Saves == 1, "hash and size verification still confirm upload");
Check(confirmation.DownloadUrl is not null, "confirmation returns fresh signed URL");
var requests = handler.Calls;
await service.ConfirmUploadAsync(repo.Attempt.DriverId, new ConfirmEvidenceUploadRequest { EvidenceId = item.Id, ContentHash = item.ContentHash });
Check(handler.Calls == requests, "idempotent confirmation does not re-download evidence");

var upload = await service.CreateUploadUrlAsync(repo.Attempt.DriverId, new CreateEvidenceUploadUrlRequest
{
    AttemptId = repo.Attempt.Id, FileName = "photo.png", MediaType = "image/png", FileSize = bytes.Length
});
Check(upload.UploadFormFields["public_id"] == upload.ObjectKey && !upload.ObjectKey.StartsWith("cloudinary:"), "existing upload contract unchanged");
var fields = upload.UploadFormFields;
Check(fields["allowed_formats"] == "png" && fields["overwrite"] == "false", "upload returns both optional fields used by Postman");
var canonicalUpload = $"allowed_formats=png&overwrite=false&public_id={upload.ObjectKey}&timestamp={fields["timestamp"]}&type=authenticated";
var uploadSignature = Convert.ToHexStringLower(SHA1.HashData(Encoding.UTF8.GetBytes(canonicalUpload + "test-secret")));
Check(fields["signature"] == uploadSignature, "upload signature matches independently constructed Cloudinary canonical string");
Check(fields.Keys.Order(StringComparer.Ordinal).SequenceEqual(new[] { "allowed_formats", "api_key", "overwrite", "public_id", "signature", "timestamp", "type" }), "no returned upload parameters omitted from signing");
var withoutOptions = $"public_id={upload.ObjectKey}&timestamp={fields["timestamp"]}&type=authenticatedtest-secret";
Check(fields["signature"] != Convert.ToHexStringLower(SHA1.HashData(Encoding.UTF8.GetBytes(withoutOptions))), "regression: unsigned optional fields change the signature");
Console.WriteLine($"Passed {checks} evidence download regression checks.");

sealed class Handler(byte[] bytes) : HttpMessageHandler
{
    public Uri? LastUri { get; private set; }
    public int Calls { get; private set; }
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        LastUri = request.RequestUri;
        Calls++;
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) });
    }
}
sealed class Ownership : IShipmentOwnershipVerifier
{
    public int Calls { get; private set; }
    public Task EnsureCustomerOwnsShipmentAsync(Guid shipmentId, Guid customerId, CancellationToken ct = default)
    { Calls++; return Task.CompletedTask; }
}
sealed class Repository : IDeliveryAttemptRepository
{
    public DeliveryAttempt Attempt { get; } = new() { DriverId = Guid.NewGuid(), ShipmentId = Guid.NewGuid() };
    public List<Evidence> Items { get; } = [];
    public int Saves { get; private set; }
    public Task<DeliveryAttempt?> GetAttemptByIdAsync(Guid id, bool includeEvidence = true, CancellationToken ct = default) => Task.FromResult<DeliveryAttempt?>(Attempt);
    public Task<Evidence?> GetEvidenceByIdAsync(Guid id, CancellationToken ct = default) => Task.FromResult(Items.FirstOrDefault(e => e.Id == id));
    public Task<List<Evidence>> GetEvidenceByAttemptIdAsync(Guid id, CancellationToken ct = default) => Task.FromResult(Items.Where(e => e.AttemptId == id).ToList());
    public Task AddEvidenceAsync(Evidence evidence, CancellationToken ct = default) { Items.Add(evidence); return Task.CompletedTask; }
    public Task SaveChangesAsync(CancellationToken ct = default) { Saves++; return Task.CompletedTask; }
    public Task<List<DeliveryAttempt>> GetAttemptsByShipmentAsync(Guid id, CancellationToken ct = default) => throw new NotSupportedException();
    public Task AddAttemptAsync(DeliveryAttempt attempt, CancellationToken ct = default) => throw new NotSupportedException();
    public Task AddInstructionDecisionAsync(InstructionDecision decision, CancellationToken ct = default) => throw new NotSupportedException();
    public Task<List<InstructionDecision>> GetDecisionsByShipmentAsync(Guid id, CancellationToken ct = default) => throw new NotSupportedException();
    public Task AddOutboxMessageAsync(OutboxMessage message, CancellationToken ct = default) => throw new NotSupportedException();
}
