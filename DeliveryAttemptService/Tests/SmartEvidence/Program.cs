using Docket.Security.Storage;
using System.ComponentModel.DataAnnotations;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using DeliveryAttemptService.Configuration;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Models.Enums;
using DeliveryAttemptService.Repositories.Implementations;
using DeliveryAttemptService.Services.Implementations;
using DeliveryAttemptService.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using MySqlConnector;
using ShipmentManagementService.Data;
using ShipmentManagementService.Services.Mapping;

var password = Environment.GetEnvironmentVariable("DOCKET_TEST_MYSQL_PASSWORD") ?? throw new Exception("Set the test DB password without printing it.");
var suffix = Guid.NewGuid().ToString("N")[..16];
var deliveryName = "docket_evidence_test_d_" + suffix;
var shipmentName = "docket_evidence_test_s_" + suffix;
string Connection(string name, uint port) => new MySqlConnectionStringBuilder { Server = "127.0.0.1", Port = port, UserID = "root", Password = password, Database = name }.ConnectionString;
var deliveryOptions = new DbContextOptionsBuilder<DeliveryAttemptDbContext>().UseMySql(Connection(deliveryName, 3309), new MySqlServerVersion(new Version(8, 4, 0))).Options;
var shipmentOptions = new DbContextOptionsBuilder<ShipmentDbContext>().UseMySql(Connection(shipmentName, 3310), new MySqlServerVersion(new Version(8, 4, 0))).Options;
var driver = Guid.NewGuid(); var other = Guid.NewGuid(); var customer = Guid.NewGuid(); var admin = Guid.NewGuid();
var checks = 0;
void Check(bool condition, string message) { if (!condition) throw new Exception("FAILED: " + message); checks++; Console.WriteLine("PASS " + message); }
async Task Denied(Func<Task> action, int status, string message) {
    try { await action(); } catch (ServiceException ex) when (ex.StatusCode == status) { Check(true, message); return; }
    throw new Exception("FAILED: " + message);
}
async Task Schema(string name, uint port, bool create) {
    if (!System.Text.RegularExpressions.Regex.IsMatch(name, "^docket_evidence_test_[ds]_[a-f0-9]{16}$")) throw new Exception("Unsafe database name");
    await using var connection = new MySqlConnection(Connection("", port)); await connection.OpenAsync();
    using var command = new MySqlCommand($"{(create ? "CREATE" : "DROP")} DATABASE IF {(create ? "NOT " : "")}EXISTS `{name}`", connection);
    await command.ExecuteNonQueryAsync();
}
RecordAttemptRequest Request(DriverAssignment a, AttemptResult result = AttemptResult.Delivered) => new() {
    AssignmentId = a.Id, ShipmentId = a.ShipmentId, Result = result, CapturedAt = DateTime.UtcNow,
    IdempotencyKey = Guid.NewGuid().ToString(), Latitude = 13.01, Longitude = 80.22,
    FailureReason = result == AttemptResult.Failed ? FailureReason.RecipientUnavailable : null,
    FailureSubReason = result == AttemptResult.Failed ? "PremisesLocked" : null,
    AttemptNote = result == AttemptResult.Failed ? "Premises locked; no handover." : null
};
DriverAssignment Assignment(bool signature = false, bool identity = false) => new() {
    ShipmentId = Guid.NewGuid(), DriverId = driver, CustomerId = customer, TrackingNumber = "DKT-" + Guid.NewGuid().ToString("N")[..10],
    RequireRecipientSignature = signature, RequireRecipientIdVerification = identity, RecipientName = "Test recipient"
};
JsonElement Element(object value) => JsonSerializer.SerializeToElement(value, AttemptPreparationService.Json);
AttemptService Attempts(DeliveryAttemptDbContext db) => new(new DeliveryAttemptRepository(db), new AssignmentRepository(db), new IdempotencyService(db), new Owner(), db, new TicketClearanceClient(new HttpClient(), new ConfigurationBuilder().Build()));
var storage = Options.Create(new EvidenceStorageSettings { CloudName = "test-cloud", ApiKey = "test-key", ApiSecret = "test-secret", Folder = "test" });
var cloud = new StorageHandler();
using var http = new HttpClient(cloud);
try {
    await Schema(deliveryName, 3309, true); await Schema(shipmentName, 3310, true);
    await using var db = new DeliveryAttemptDbContext(deliveryOptions);
    await db.Database.MigrateAsync();
    await using var sdb = new ShipmentDbContext(shipmentOptions); await sdb.Database.MigrateAsync();
    var shipmentService = new ShipmentManagementService.Services.Implementations.ShipmentService(
        new ShipmentManagementService.Repositories.Implementations.ShipmentRepository(sdb), sdb,
        new ShipmentManagementService.Services.Implementations.IdempotencyService(sdb), null!, null!);
    ShipmentManagementService.DTOs.Requests.CreateShipmentRequest Create(bool signature, bool identity) => new() {
        RecipientName = "Named recipient", RecipientPhone = "+15555550123", AddressLine1 = "Street", City = "City", State = "State", PostalCode = "12345", Country = "Country",
        ExpectedDeliveryDate = DateTime.UtcNow.AddDays(1), RequireRecipientSignature = signature, RequireRecipientIdVerification = identity, AllowAlternateRecipient = true
    };
    var signatureOnly = await shipmentService.CreateAsync(Create(true, false), customer, "Customer");
    var identityOnly = await shipmentService.CreateAsync(Create(false, true), customer, "Customer");
    var both = await shipmentService.CreateAsync(Create(true, true), customer, "Customer");
    sdb.ChangeTracker.Clear();
    var persisted = await sdb.Shipments.FindAsync(both.Id);
    Check(signatureOnly.RequireRecipientSignature && !signatureOnly.RequireRecipientIdVerification && !identityOnly.RequireRecipientSignature && identityOnly.RequireRecipientIdVerification && persisted!.RequireRecipientSignature && persisted.RequireRecipientIdVerification && persisted.CustomerId == customer, "customer requirements are independent and persist under authenticated customer");
    try { await shipmentService.CreateAsync(Create(true, true), admin, "Administrator"); throw new Exception("Staff requirement mutation accepted"); }
    catch (ShipmentManagementService.Exceptions.ServiceException ex) when (ex.StatusCode == 403) { Check(true, "staff cannot select customer requirements"); }
    var update = JsonSerializer.Deserialize<ShipmentManagementService.DTOs.Requests.UpdateShipmentRequest>("{\"requireRecipientSignature\":false}", new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
    Check(update.Validate(new ValidationContext(update)).Any(), "update DTO rejects silent requirement changes");
    var context = new HttpContextAccessor { HttpContext = new DefaultHttpContext() }; context.HttpContext.Request.Headers.Authorization = "Bearer test-admin";
    var sourceHandler = new ShipmentHandler(() => both);
    var source = new ShipmentAssignmentSource(new HttpClient(sourceHandler), new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?> { ["ShipmentService:BaseUrl"] = "https://shipment.test" }).Build(), context);
    var assignments = new AssignmentService(new AssignmentRepository(db), new DriverVerified(), db, new IdempotencyService(db), source, new TicketClearanceClient(new HttpClient(), new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build()));
    var firstAssignment = await assignments.UpsertAssignmentAsync(new CreateDriverAssignmentRequest { ShipmentId = both.Id, DriverId = driver, IdempotencyKey = Guid.NewGuid().ToString() }, admin);
    Check(firstAssignment.RequireRecipientSignature && firstAssignment.RequireRecipientIdVerification && firstAssignment.AllowAlternateRecipient, "assignment copies canonical customer requirements through service boundary");

    var plain = Assignment(); var restricted = Assignment(true, true); restricted.AllowAlternateRecipient = true;
    foreach (var group in DeliveryEvidencePolicy.Catalog) foreach (var sub in group.SubReasons) {
        var request = Request(restricted, AttemptResult.Failed); request.FailureReason = Enum.Parse<FailureReason>(group.Code); request.FailureSubReason = sub.Code;
        request.ContactAttemptMethod = "Call"; request.ContactAttemptOutcome = "NoAnswer";
        request.VerificationResult = sub.Code switch { "IdVerificationRefused" => RecipientVerification.Refused, "NoAcceptableId" => RecipientVerification.NoAcceptableId, "IdentityMismatch" => RecipientVerification.IdentityMismatch, "VerificationCouldNotComplete" => RecipientVerification.CouldNotComplete, _ => RecipientVerification.NotPerformed };
        var policy = DeliveryEvidencePolicy.Evaluate(restricted, request);
        if (policy.Errors.Length != 0 || policy.RequirePhoto || !policy.RequireGps) throw new Exception("Policy failure: " + sub.Code + " " + string.Join(" ", policy.Errors));
    }
    Check(true, "all failure situations enforce GPS and note without blanket photos");
    var unavailable = Request(plain, AttemptResult.Failed); unavailable.FailureSubReason = "NamedRecipientUnavailable";
    var unavailablePolicy = DeliveryEvidencePolicy.Evaluate(plain, unavailable);
    Check(unavailablePolicy.RequireContactAttempt && !unavailablePolicy.RequirePhoto && unavailablePolicy.Errors.Any(), "named recipient unavailable requires contact details, not a photo");
    var bypass = Request(restricted); bypass.Handover = RecipientHandover.AlternateRecipient; bypass.AlternateRecipientName = "Other person"; bypass.AlternateRecipientRelationship = "Friend";
    Check(DeliveryEvidencePolicy.Evaluate(restricted, bypass).Errors.Length >= 3, "restricted handover cannot bypass named ID and signature requirements");
    var verified = Request(restricted); verified.VerificationResult = RecipientVerification.Verified; verified.DocumentCategory = "Passport"; verified.SignatureStrokeCount = 1;
    var verifiedSignature = new Evidence { EvidenceType = EvidenceType.Signature, MediaType = "image/png", IsConfirmed = true, FileSize = 1000 };
    Check(DeliveryEvidencePolicy.Evaluate(restricted, verified).Errors.Length > 0 && DeliveryEvidencePolicy.Evaluate(restricted, verified, [verifiedSignature]).Errors.Length == 0,
        "verified ID alone cannot satisfy signature; both requirements and a confirmed signature enable delivery");
    verifiedSignature.DeletionRequested = true;
    Check(DeliveryEvidencePolicy.Evaluate(restricted, verified, [verifiedSignature]).Errors.Length > 0, "deleting required signature invalidates completion");
    var mismatch = Request(restricted, AttemptResult.Failed); mismatch.FailureReason = FailureReason.RecipientRefused; mismatch.FailureSubReason = "IdentityMismatch";
    Check(DeliveryEvidencePolicy.Evaluate(restricted, mismatch).Errors.Length > 0, "verification refusal must match recorded verification result");
    mismatch.VerificationResult = RecipientVerification.IdentityMismatch;
    Check(DeliveryEvidencePolicy.Evaluate(restricted, mismatch).Errors.Length == 0, "identity mismatch can fail without signature or irrelevant photo");

    db.DriverAssignments.AddRange(plain, restricted); await db.SaveChangesAsync();
    var preparation = new AttemptPreparationService(db, new IdempotencyService(db));
    var temp = new TemporaryEvidenceService(db, preparation, http, storage);
    var evidence = new EvidenceService(new DeliveryAttemptRepository(db), new Owner(), http, storage);
    var safeRequest = Request(plain); safeRequest.Handover = RecipientHandover.SafePlace;
    var prepared = Element(await preparation.Prepare(driver, safeRequest, default));
    var draftId = prepared.GetProperty("attemptId").GetGuid();
    Check(!prepared.GetProperty("ready").GetBoolean() && plain.Status == AssignmentStatus.Active && !await db.OutboxMessages.AnyAsync(o => o.Payload.Contains(draftId.ToString())), "preparation leaves assignment active and required photo blocks readiness");
    await Denied(() => preparation.Lock(draftId, other, default), 403, "another driver cannot modify draft evidence");
    var uploadRequest = new CreateEvidenceUploadUrlRequest { AttemptId = draftId, CaptureId = Guid.NewGuid(), FileName = "capture.png", MediaType = "image/png", FileSize = cloud.Bytes.Length, EvidenceType = EvidenceType.DeliveryPhoto };
    var ticket = await temp.Write(driver, draftId, () => evidence.CreateUploadUrlAsync(driver, uploadRequest), default);
    var sameTicket = await temp.Write(driver, draftId, () => evidence.CreateUploadUrlAsync(driver, uploadRequest), default);
    Check(ticket.EvidenceId == sameTicket.EvidenceId && ticket.UploadFormFields["type"] == "authenticated", "retries reuse one private signed upload identity");
    await Denied(() => temp.Write(driver, draftId, () => evidence.ConfirmUploadAsync(driver, new ConfirmEvidenceUploadRequest { EvidenceId = ticket.EvidenceId, UploadConfirmation = true, ContentHash = new string('0',64) }), default), 409, "confirmation verifies actual storage SHA256");
    var hash = Convert.ToHexStringLower(SHA256.HashData(cloud.Bytes));
    await temp.Write(driver, draftId, () => evidence.ConfirmUploadAsync(driver, new ConfirmEvidenceUploadRequest { EvidenceId = ticket.EvidenceId, UploadConfirmation = true, ContentHash = hash }), default);
    Check(Element(await preparation.Readiness(driver, draftId, default)).GetProperty("ready").GetBoolean(), "confirmed camera evidence enables safe-place readiness");
    await Denied(() => temp.Delete(other, ticket.EvidenceId, default), 403, "another driver cannot delete temporary evidence");
    cloud.FailDelete = true;
    try { await temp.Delete(driver, ticket.EvidenceId, default); throw new Exception("Deletion failure ignored"); } catch (ServiceException ex) when (ex.StatusCode == 502) { }
    Check(!Element(await preparation.Readiness(driver, draftId, default)).GetProperty("ready").GetBoolean() && (await db.EvidenceItems.FindAsync(ticket.EvidenceId))!.DeletionRequested, "storage deletion failure retains tombstone and blocks submission");
    cloud.FailDelete = false; await temp.Delete(driver, ticket.EvidenceId, default);
    Check(!await db.EvidenceItems.AnyAsync(e => e.Id == ticket.EvidenceId) && !Element(await preparation.Readiness(driver, draftId, default)).GetProperty("ready").GetBoolean(), "photo deletion removes remote draft asset and requires replacement");
    safeRequest.PreparedAttemptId = draftId;
    await Denied(() => Attempts(db).RecordAttemptAsync(driver, safeRequest), 400, "finalization independently rejects deleted required photo");
    // Use a fresh context after a rejected transaction, as HTTP scopes do.
    db.ChangeTracker.Clear();
    safeRequest.PreparedAttemptId = null; uploadRequest.CaptureId = Guid.NewGuid();
    var replacement = await temp.Write(driver, draftId, () => evidence.CreateUploadUrlAsync(driver, uploadRequest), default);
    await temp.Write(driver, draftId, () => evidence.ConfirmUploadAsync(driver, new ConfirmEvidenceUploadRequest { EvidenceId = replacement.EvidenceId, UploadConfirmation = true, ContentHash = hash }), default);
    safeRequest.PreparedAttemptId = draftId;
    var done = await Attempts(db).RecordAttemptAsync(driver, safeRequest);
    var replay = await Attempts(db).RecordAttemptAsync(driver, safeRequest);
    Check(replay.AlreadyProcessed && done.Response.AttemptId == replay.Response.AttemptId && (await db.DriverAssignments.FindAsync(plain.Id))!.ClosureReason == AssignmentClosureReason.Delivered, "successful finalization closes once and replays idempotently");
    await Denied(() => temp.Delete(driver, replacement.EvidenceId, default), 409, "submitted evidence cannot be deleted");
    db.ChangeTracker.Clear();
    await Denied(() => Attempts(db).RecordAttemptAsync(driver, Request(restricted)), 400, "required ID and signature cannot be bypassed by direct attempt POST");
    db.ChangeTracker.Clear();
    var failed = Request(restricted, AttemptResult.Failed); failed.FailureReason = FailureReason.RecipientRefused; failed.FailureSubReason = "SignatureRefused";
    var failureDraft = Element(await preparation.Prepare(driver, failed, default)); failed.PreparedAttemptId = failureDraft.GetProperty("attemptId").GetGuid();
    await Attempts(db).RecordAttemptAsync(driver, failed);
    Check((await db.DriverAssignments.FindAsync(restricted.Id))!.ClosureReason == AssignmentClosureReason.DeliveryFailed && (await db.ShipmentDispatches.FindAsync(restricted.ShipmentId))!.Stage == DispatchStage.AwaitingReturn && !(await new AssignmentRepository(db).GetByDriverAsync(driver)).Any(a => a.Id == restricted.Id), "failed attempt closes assignment, disappears from active deliveries and stages hub return");
    Check(await db.DeliveryAttempts.AnyAsync(a => a.Id == failed.PreparedAttemptId && a.FailureSubReason == "SignatureRefused" && a.SubmissionStatus == AttemptSubmissionStatus.Submitted), "refusal history is preserved without classifying permanent shipment failure");
    var bothAssignment = await db.DriverAssignments.FindAsync(firstAssignment.AssignmentId);
    bothAssignment!.Status = AssignmentStatus.Closed; bothAssignment.ClosureReason = AssignmentClosureReason.DeliveryFailed; bothAssignment.ClosedAt = DateTime.UtcNow;
    (await db.ShipmentDispatches.FindAsync(both.Id))!.Stage = DispatchStage.AwaitingReassignment;
    await db.SaveChangesAsync();
    var reassigned = await assignments.UpsertAssignmentAsync(new CreateDriverAssignmentRequest { ShipmentId = both.Id, DriverId = other, IdempotencyKey = Guid.NewGuid().ToString() }, admin);
    Check(reassigned.AssignmentId != firstAssignment.AssignmentId && reassigned.RequireRecipientSignature && reassigned.RequireRecipientIdVerification, "explicit reassignment retains immutable customer requirements");
    Console.WriteLine($"PASS {checks} targeted smart-evidence checks");
} finally { await Schema(deliveryName, 3309, false); await Schema(shipmentName, 3310, false); }

sealed class Owner : IShipmentOwnershipVerifier { public Task EnsureCustomerOwnsShipmentAsync(Guid shipmentId, Guid customerId, CancellationToken ct = default) => Task.CompletedTask; }
sealed class DriverVerified : IDriverVerificationClient { public Task EnsureDriverVerifiedAndActiveAsync(Guid driverId, CancellationToken ct = default) => Task.CompletedTask; }
sealed class ShipmentHandler(Func<object> snapshot) : HttpMessageHandler {
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) {
        if (request.Headers.Authorization?.Scheme != "Bearer") throw new Exception("Missing propagated authentication");
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(snapshot(), options: AttemptPreparationService.Json) });
    }
}
sealed class StorageHandler : HttpMessageHandler {
    public byte[] Bytes { get; } = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1cAAAAASUVORK5CYII=");
    public bool FailDelete { get; set; }
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) {
        if (request.Method == HttpMethod.Post) {
            var body = await request.Content!.ReadAsStringAsync(ct);
            if (!body.Contains("type=authenticated") || !body.Contains("signature=")) throw new Exception("Unsigned/private deletion mismatch");
            return new HttpResponseMessage(FailDelete ? HttpStatusCode.BadGateway : HttpStatusCode.OK) { Content = JsonContent.Create(new { result = "ok" }) };
        }
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Bytes) };
    }
}
