using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Contracts;
using DeliveryAttemptService.Controllers;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.DTOs.Common;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.DTOs.Responses;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Repositories.Implementations;
using DeliveryAttemptService.Repositories.Interfaces;
using DeliveryAttemptService.Services.Implementations;
using DeliveryAttemptService.Services.Interfaces;
using Docket.Security.Extensions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ApplicationParts;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.IdentityModel.Tokens;
using MySqlConnector;
using ShipmentManagementService.Data;
using ShipmentManagementService.Models;
using ShipmentManagementService.Models.Enums;

// Isolated real MySQL schemas. Never creates, migrates, or deletes a developer's application database.
var password = Environment.GetEnvironmentVariable("DOCKET_TEST_MYSQL_PASSWORD")
    ?? throw new InvalidOperationException("Set DOCKET_TEST_MYSQL_PASSWORD without printing it.");
var suffix = Guid.NewGuid().ToString("N")[..16];
var deliveryName = "docket_lifecycle_test_d_" + suffix;
var shipmentName = "docket_lifecycle_test_s_" + suffix;
string Connection(string database, uint port) => new MySqlConnectionStringBuilder
{ Server = "127.0.0.1", Port = port, UserID = "root", Password = password, Database = database }.ConnectionString;
var deliveryConnection = Connection(deliveryName, 3309);
var shipmentConnection = Connection(shipmentName, 3310);
var deliveryOptions = new DbContextOptionsBuilder<DeliveryAttemptDbContext>().UseMySql(deliveryConnection, new MySqlServerVersion(new Version(8, 4, 0))).Options;
var shipmentOptions = new DbContextOptionsBuilder<ShipmentDbContext>().UseMySql(shipmentConnection, new MySqlServerVersion(new Version(8, 4, 0))).Options;
var driverA = Guid.NewGuid(); var driverB = Guid.NewGuid(); var admin = Guid.NewGuid();
var shipmentId = Guid.NewGuid(); var customerId = Guid.NewGuid();
var legacyDriver = Guid.NewGuid();
var legacy = new[] { (Id: Guid.NewGuid(), ShipmentId: Guid.NewGuid(), State: "Assigned"), (Id: Guid.NewGuid(), ShipmentId: Guid.NewGuid(), State: "AttemptFailed"), (Id: Guid.NewGuid(), ShipmentId: Guid.NewGuid(), State: "Delivered") };
var secret = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
var json = new JsonSerializerOptions(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
var checks = 0;
void Check(bool condition, string name) { if (!condition) throw new Exception("FAILED: " + name); checks++; Console.WriteLine("PASS " + name); }
async Task Schema(string name, uint port, bool create)
{
    if (!System.Text.RegularExpressions.Regex.IsMatch(name, "^docket_lifecycle_test_[ds]_[a-f0-9]{16}$")) throw new InvalidOperationException("Unsafe test database name.");
    await using var connection = new MySqlConnection(Connection("", port)); await connection.OpenAsync();
    using var command = new MySqlCommand($"{(create ? "CREATE" : "DROP")} DATABASE `{name}`", connection); await command.ExecuteNonQueryAsync();
}
WebApplicationBuilder Builder()
{
    var builder = WebApplication.CreateBuilder(); builder.Logging.ClearProviders(); builder.Logging.AddConsole().SetMinimumLevel(LogLevel.Error).AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Critical); builder.WebHost.UseUrls("http://127.0.0.1:0");
    builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
    { ["Jwt:SecretKey"] = secret, ["Jwt:Issuer"] = "lifecycle-test", ["Jwt:Audience"] = "lifecycle-test" });
    builder.Services.AddDocketSecurity(builder.Configuration); return builder;
}
string Token(string subject, string role) => new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
    issuer: "lifecycle-test", audience: "lifecycle-test", claims: [new Claim("sub", subject), new Claim("role", role)],
    expires: DateTime.UtcNow.AddMinutes(20), signingCredentials: new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)), SecurityAlgorithms.HmacSha256)));
HttpClient Client(WebApplication app, Guid user, string role)
{
    var client = new HttpClient { BaseAddress = new Uri(app.Urls.Single()) };
    client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Token(user.ToString(), role)); return client;
}
WebApplication? shipmentApp = null, deliveryApp = null;
try
{
    await Schema(deliveryName, 3309, true); await Schema(shipmentName, 3310, true);
    await using (var db = new DeliveryAttemptDbContext(deliveryOptions))
    {
        await db.GetService<IMigrator>().MigrateAsync("20261127103956_InitialCreate");
        foreach (var row in legacy)
        {
            var tracking = "DKT-LEGACY-" + row.State;
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO DriverAssignments (Id,ShipmentId,DriverId,CustomerId,TrackingNumber,RecipientName,RecipientPhone,AddressLine1,City,State,PostalCode,Country,DeliveryState,ScheduledDate,InstructionsJson,CreatedAt,UpdatedAt) VALUES ({row.Id},{row.ShipmentId},{legacyDriver},{customerId},{tracking},{"Legacy recipient"},{"+15555550123"},{"Street"},{"City"},{"State"},{"12345"},{"Country"},{row.State},{DateTime.UtcNow.Date},{"[]"},{DateTime.UtcNow},{DateTime.UtcNow})");
        }
        await db.Database.MigrateAsync();
        Check((await db.DriverAssignments.FindAsync(legacy[0].Id))!.Status == AssignmentStatus.Active, "migration keeps existing active assignment identity");
        Check((await db.DriverAssignments.FindAsync(legacy[1].Id))!.ClosureReason == AssignmentClosureReason.DeliveryFailed && (await db.ShipmentDispatches.FindAsync(legacy[1].ShipmentId))!.Stage == DispatchStage.AwaitingReturn, "migration closes legacy failure without inventing physical return");
        Check((await db.DriverAssignments.FindAsync(legacy[2].Id))!.ClosureReason == AssignmentClosureReason.Delivered, "migration closes legacy delivered projection");
    }
    await using (var db = new ShipmentDbContext(shipmentOptions))
    {
        await db.Database.MigrateAsync();
        db.Shipments.Add(new Shipment
        {
            Id = shipmentId, CustomerId = customerId, TrackingNumber = "DKT-LIFECYCLE-TEST", RecipientName = "Lifecycle recipient", RecipientPhone = "+15555550123",
            AddressLine1 = "Delivery street", City = "Test city", State = "Test state", PostalCode = "12345", Country = "Test country"
        });
        foreach (var row in legacy) db.Shipments.Add(new Shipment { Id = row.ShipmentId, CustomerId = customerId, TrackingNumber = "DKT-LEGACY-" + row.State, RecipientName = "Legacy", RecipientPhone = "phone", AddressLine1 = "street", City = "city", State = "state", PostalCode = "zip", Country = "country" });
        db.DeliveryInstructions.Add(new DeliveryInstruction { ShipmentId = shipmentId, InstructionText = "Leave at the staffed reception desk." });
        await db.SaveChangesAsync();
    }
    var unavailable = false;
    var sb = Builder(); sb.Services.AddDbContext<ShipmentDbContext>(options => options.UseMySql(shipmentConnection, new MySqlServerVersion(new Version(8, 4, 0))));
    sb.Services.AddScoped<ShipmentManagementService.Controllers.DeliveryLifecycleController>();
    shipmentApp = sb.Build(); shipmentApp.UseAuthentication(); shipmentApp.UseAuthorization();
    shipmentApp.MapGet("/api/shipments/{id:guid}", async (Guid id, ShipmentDbContext db) =>
    {
        var s = await db.Shipments.AsNoTracking().Include(s => s.Instructions).SingleAsync(s => s.Id == id);
        return Results.Json(new { s.Id, s.CustomerId, s.TrackingNumber, s.RecipientName, s.RecipientPhone, s.AddressLine1, s.AddressLine2, s.City, s.State, s.PostalCode, s.Country, status = s.Status.ToString(), instructions = s.Instructions.Select(i => new { i.Id, type = i.InstructionType.ToString(), text = i.InstructionText, i.DropOffPlace, status = i.Status.ToString() }) });
    }).RequireAuthorization(policy => policy.RequireRole("Administrator"));
    shipmentApp.MapPost("/api/internal/delivery-lifecycle", async (HttpContext context, ShipmentManagementService.Controllers.DeliveryLifecycleController controller, CancellationToken ct) =>
    {
        if (unavailable) return Results.StatusCode(503);
        controller.ControllerContext = new ControllerContext { HttpContext = context };
        var message = await context.Request.ReadFromJsonAsync<DeliveryLifecycleChanged>(json, ct);
        var result = await controller.Apply(message!, ct);
        return result is OkResult ? Results.Ok() : Results.StatusCode(403);
    }).RequireAuthorization(policy => policy.RequireRole("DeliveryService"));
    await shipmentApp.StartAsync();
    var builder = Builder();
    builder.Configuration["ShipmentService:BaseUrl"] = shipmentApp.Urls.Single();
    builder.Services.AddDbContext<DeliveryAttemptDbContext>(options => options.UseMySql(deliveryConnection, new MySqlServerVersion(new Version(8, 4, 0))));
    builder.Services.AddScoped<IAssignmentRepository, AssignmentRepository>();
    builder.Services.AddScoped<IDeliveryAttemptRepository, DeliveryAttemptRepository>();
    builder.Services.AddScoped<IIdempotencyService, IdempotencyService>();
    builder.Services.AddHttpClient<TicketClearanceClient>();
    builder.Services.AddScoped<IAssignmentService, AssignmentService>();
    builder.Services.AddScoped<IAttemptService, AttemptService>();
    builder.Services.AddScoped<IInstructionDecisionService, InstructionDecisionService>();
    builder.Services.AddSingleton<IDriverVerificationClient>(new VerifiedDrivers(driverA, driverB));
    builder.Services.AddSingleton<IShipmentOwnershipVerifier, NoCustomerAccess>();
    builder.Services.AddHttpContextAccessor(); builder.Services.AddHttpClient<ShipmentAssignmentSource>();
    var mvc = builder.Services.AddControllers().AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
    mvc.PartManager.ApplicationParts.Clear(); mvc.PartManager.ApplicationParts.Add(new AssemblyPart(typeof(AssignmentsController).Assembly));
    deliveryApp = builder.Build(); deliveryApp.UseMiddleware<DeliveryAttemptService.Middleware.ExceptionHandlingMiddleware>();
    deliveryApp.UseAuthentication(); deliveryApp.UseAuthorization(); deliveryApp.MapControllers(); await deliveryApp.StartAsync();
    using var staff = Client(deliveryApp, admin, "Administrator"); using var a = Client(deliveryApp, driverA, "Driver"); using var b = Client(deliveryApp, driverB, "Driver");
    var publisher = new DeliveryLifecyclePublisher(deliveryApp.Services.GetRequiredService<IServiceScopeFactory>(),
        deliveryApp.Services.GetRequiredService<IHttpClientFactory>(), builder.Configuration, NullLogger<DeliveryLifecyclePublisher>.Instance);
    CreateDriverAssignmentRequest Assignment(Guid driver, string key) => new()
    {
        ShipmentId = shipmentId, DriverId = driver, IdempotencyKey = key, CustomerId = customerId, TrackingNumber = "untrusted-client-copy",
        RecipientName = "copy", RecipientPhone = "copy", AddressLine1 = "copy", City = "copy", State = "copy", PostalCode = "copy", Country = "copy"
    };
    async Task<DriverAssignmentResponse> Assign(Guid driver, string key)
    {
        using var response = await staff.PostAsJsonAsync("/api/driver/assignments", Assignment(driver, key), json);
        var body = await response.Content.ReadAsStringAsync(); if (!response.IsSuccessStatusCode) throw new Exception("Assign failed: " + body);
        return JsonSerializer.Deserialize<DriverAssignmentResponse>(body, json)!;
    }
    async Task<int> Active(HttpClient client) => (await client.GetFromJsonAsync<List<DriverAssignmentResponse>>("/api/driver/assignments?includeAllDates=true", json))!.Count;
    var first = await Assign(driverA, "first");
    Check(first.TrackingNumber == "DKT-LIFECYCLE-TEST", "assignment snapshot comes from shipment service, not client-supplied PII");
    Check(first.Instructions.Single().InstructionText == "Leave at the staffed reception desk.", "current canonical instructions are included in the new assignment snapshot");
    using (var impostor = new HttpClient { BaseAddress = new Uri(shipmentApp.Urls.Single()) })
    {
        var forgedEvent = new DeliveryLifecycleChanged { EventId = Guid.NewGuid(), ShipmentId = shipmentId, AssignmentId = first.AssignmentId, Revision = 99, Stage = "Delivered", OccurredAt = DateTime.UtcNow };
        impostor.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Token(driverA.ToString(), "Driver"));
        using var deniedRole = await impostor.PostAsJsonAsync("/api/internal/delivery-lifecycle", forgedEvent, json);
        Check(deniedRole.StatusCode == HttpStatusCode.Forbidden, "driver JWT cannot publish internal shipment lifecycle events");
        impostor.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Token(driverA.ToString(), "DeliveryService"));
        using var deniedSubject = await impostor.PostAsJsonAsync("/api/internal/delivery-lifecycle", forgedEvent, json);
        Check(deniedSubject.StatusCode == HttpStatusCode.Forbidden, "internal lifecycle endpoint also validates the publisher identity");
    }
    Check((await Assign(driverA, "first")).AssignmentId == first.AssignmentId, "assignment request replay returns original identity");
    Check(await Active(a) == 1 && await Active(b) == 0, "only assigned driver receives active work");
    using (var unauthorized = await a.PostAsJsonAsync("/api/driver/assignments", Assignment(driverA, "unauthorized"), json)) Check(unauthorized.StatusCode == HttpStatusCode.Forbidden, "drivers cannot assign themselves");
    using (var duplicate = await staff.PostAsJsonAsync("/api/driver/assignments", Assignment(driverB, "duplicate"), json)) Check(duplicate.StatusCode == HttpStatusCode.Conflict, "second active assignment rejected");
    var failed = new RecordAttemptRequest { AssignmentId = first.AssignmentId, ShipmentId = shipmentId, Result = DeliveryAttemptService.Models.Enums.AttemptResult.Failed,
        FailureReason = DeliveryAttemptService.Models.Enums.FailureReason.AccessBlocked, FailureSubReason = "PremisesInaccessible", Latitude = 13.01, Longitude = 80.22, AttemptNote = "Gate locked.", CapturedAt = DateTime.UtcNow, IdempotencyKey = "failed-attempt" };
    using (var invalid = await a.PostAsJsonAsync("/api/attempts", new RecordAttemptRequest { AssignmentId = first.AssignmentId, ShipmentId = shipmentId,
        Result = DeliveryAttemptService.Models.Enums.AttemptResult.Failed, CapturedAt = DateTime.UtcNow, IdempotencyKey = "incomplete" }, json))
        Check(invalid.StatusCode == HttpStatusCode.BadRequest && await Active(a) == 1, "invalid failed attempt cannot close an assignment");
    using (var wrongDriver = await b.PostAsJsonAsync("/api/attempts", failed, json)) Check(wrongDriver.StatusCode == HttpStatusCode.Forbidden, "another driver cannot complete this assignment");
    unavailable = true;
    using var failResponse = await a.PostAsJsonAsync("/api/attempts", failed, json);
    Check(failResponse.StatusCode == HttpStatusCode.Created, "failed attempt persists while shipment service is unavailable");
    var attempt = await failResponse.Content.ReadFromJsonAsync<AttemptResponse>(json);
    Check(await Active(a) == 0, "failed attempt immediately disappears from active assignments");
    var awaitingReturn = await staff.GetFromJsonAsync<JsonElement[]>("/api/dispatch/shipments?stage=AwaitingReturn", json);
    Check(awaitingReturn!.Any(item => item.GetProperty("shipmentId").GetGuid() == shipmentId && item.GetProperty("latestAssignmentId").GetGuid() == first.AssignmentId), "hub return queue identifies the failed closed assignment");
    using (var queueDenied = await a.GetAsync("/api/dispatch/shipments?stage=AwaitingReturn")) Check(queueDenied.StatusCode == HttpStatusCode.Forbidden, "drivers cannot access the dispatch queue");
    await publisher.PublishBatch(default);
    await using (var db = new DeliveryAttemptDbContext(deliveryOptions))
    {
        var closed = await db.DriverAssignments.FindAsync(first.AssignmentId);
        Check(closed!.Status == AssignmentStatus.Closed && closed.ClosureReason == AssignmentClosureReason.DeliveryFailed && closed.ClosedAt.HasValue, "failure closes assignment with reason and timestamp");
        Check((await db.ShipmentDispatches.FindAsync(shipmentId))!.Stage == DispatchStage.AwaitingReturn, "failed delivery awaits physical return, not returned automatically");
        Check(await db.OutboxMessages.CountAsync(m => m.EventType == nameof(DeliveryLifecycleChanged) && m.ProcessedAt == null && m.Payload.Contains(shipmentId.ToString())) == 2, "unacknowledged assignment and failure events are retained");
    }
    // Force a distinct older event to arrive AFTER the failure, not just a duplicate replay.
    await using (var db = new DeliveryAttemptDbContext(deliveryOptions))
    {
        var older = await db.OutboxMessages.SingleAsync(m => m.EventType == nameof(DeliveryLifecycleChanged) && m.Payload.Contains(shipmentId.ToString()) && m.Payload.Contains("\"stage\":\"Assigned\""));
        older.OccurredAt = DateTime.UtcNow.AddMinutes(1); await db.SaveChangesAsync();
    }
    unavailable = false; await publisher.PublishBatch(default);
    await using (var db = new ShipmentDbContext(shipmentOptions)) Check((await db.Shipments.FindAsync(shipmentId))!.Status == ShipmentStatus.AwaitingHubReturn, "durable retry projects AwaitingHubReturn, not permanent shipment failure");
    await using (var db = new ShipmentDbContext(shipmentOptions)) Check(await db.DeliveryLifecycleReceipts.CountAsync(r => r.ShipmentId == shipmentId) == 2, "out-of-order distinct assignment event is acknowledged without reversing hub-return state");
    using (var replay = await a.PostAsJsonAsync("/api/attempts", failed, json)) Check(replay.StatusCode == HttpStatusCode.OK && (await replay.Content.ReadFromJsonAsync<AttemptResponse>(json))!.AttemptId == attempt!.AttemptId, "attempt replay works after assignment closure");
    using (var extra = await a.PostAsJsonAsync("/api/attempts", new RecordAttemptRequest { AssignmentId = first.AssignmentId, ShipmentId = shipmentId, Result = DeliveryAttemptService.Models.Enums.AttemptResult.Delivered, CapturedAt = DateTime.UtcNow, IdempotencyKey = "extra" }, json)) Check(extra.StatusCode == HttpStatusCode.Forbidden, "closed assignment cannot produce another attempt");
    using (var tooSoon = await staff.PostAsJsonAsync("/api/driver/assignments", Assignment(driverB, "too-soon"), json)) Check(tooSoon.StatusCode == HttpStatusCode.Conflict, "reassignment before hub return is forbidden");
    var instruction = new InstructionDecisionRequest { InstructionId = first.Instructions.Single().Id, ShipmentId = shipmentId, DeliveryAttemptId = attempt!.AttemptId,
        Decision = DeliveryAttemptService.Models.Enums.DriverInstructionDecision.Declined, Reason = "Access blocked", DecidedAt = DateTime.UtcNow, IdempotencyKey = "decision-after-close" };
    using (var decision = await a.PostAsJsonAsync("/api/driver/instructions/decision", instruction, json)) Check(decision.StatusCode == HttpStatusCode.Created, "late evidence-linked decision allowed for own closed attempt");
    async Task<HttpStatusCode> Hub(string action, Guid assignmentId, string key, HttpClient? client = null)
    { using var response = await (client ?? staff).PostAsJsonAsync($"/api/dispatch/shipments/{shipmentId}/{action}", new HubActionRequest { AssignmentId = assignmentId, IdempotencyKey = key }, json); return response.StatusCode; }
    Check(await Hub("confirm-return", first.AssignmentId, "driver-confirm", a) == HttpStatusCode.Forbidden, "driver cannot confirm physical hub receipt");
    Check(await Hub("ready-for-reassignment", first.AssignmentId, "skip-return") == HttpStatusCode.Conflict, "dispatch readiness requires confirmed physical return");
    Check(await Hub("confirm-return", first.AssignmentId, "received") == HttpStatusCode.OK, "hub explicitly confirms physical return");
    Check(await Hub("confirm-return", first.AssignmentId, "received") == HttpStatusCode.OK, "physical receipt replay is idempotent");
    using (var beforeReady = await staff.PostAsJsonAsync("/api/driver/assignments", Assignment(driverB, "before-ready"), json)) Check(beforeReady.StatusCode == HttpStatusCode.Conflict, "physical receipt alone does not permit reassignment");
    Check(await Hub("ready-for-reassignment", first.AssignmentId, "ready") == HttpStatusCode.OK, "hub explicitly releases parcel to dispatch");
    var readyQueue = await staff.GetFromJsonAsync<JsonElement[]>("/api/dispatch/shipments?stage=AwaitingReassignment", json);
    Check(readyQueue!.Any(item => item.GetProperty("shipmentId").GetGuid() == shipmentId), "dispatch can list shipments eligible for explicit reassignment");
    using (var invalidDriver = await staff.PostAsJsonAsync("/api/driver/assignments", Assignment(Guid.NewGuid(), "invalid-driver"), json))
        Check(invalidDriver.StatusCode == HttpStatusCode.BadRequest, "unverified target driver is rejected");
    var assignmentRaces = await Task.WhenAll(staff.PostAsJsonAsync("/api/driver/assignments", Assignment(driverB, "reassign-b"), json),
        staff.PostAsJsonAsync("/api/driver/assignments", Assignment(driverB, "reassign-b"), json));
    Check(assignmentRaces.Any(r => r.StatusCode == HttpStatusCode.Created) && assignmentRaces.All(r => r.StatusCode is HttpStatusCode.Created or HttpStatusCode.Conflict), "concurrent reassignment creates at most one active record");
    foreach (var result in assignmentRaces) result.Dispose();
    var second = await Assign(driverB, "reassign-b");
    Check(second.AssignmentId != first.AssignmentId && await Active(a) == 0 && await Active(b) == 1, "explicit reassignment creates new identity and exposes work only to driver B");
    var bHistory = await b.GetFromJsonAsync<List<AttemptResponse>>($"/api/attempts/shipment/{shipmentId}", json);
    Check(bHistory!.Count == 0, "new driver cannot see previous driver's attempts");
    using (var oldDirect = await b.GetAsync($"/api/attempts/{attempt.AttemptId}")) Check(oldDirect.StatusCode == HttpStatusCode.Forbidden, "previous driver's direct attempt URL denied");
    Check((await a.GetFromJsonAsync<List<DriverAssignmentResponse>>("/api/driver/assignments/history", json))!.Single().AssignmentId == first.AssignmentId, "closed assignment remains in own history");
    Check((await staff.GetFromJsonAsync<List<AttemptResponse>>($"/api/attempts/shipment/{shipmentId}", json))!.Count == 1, "administrator retains failed attempt");
    Check(await Hub("confirm-return", first.AssignmentId, "stale-cycle") == HttpStatusCode.Conflict, "old assignment cannot confirm a later cycle");
    var secondFailure = new RecordAttemptRequest { AssignmentId = second.AssignmentId, ShipmentId = shipmentId, Result = DeliveryAttemptService.Models.Enums.AttemptResult.Failed,
        FailureReason = DeliveryAttemptService.Models.Enums.FailureReason.RecipientUnavailable, FailureSubReason = "PremisesLocked", Latitude = 13.01, Longitude = 80.22, AttemptNote = "Nobody present.", CapturedAt = DateTime.UtcNow, IdempotencyKey = "b-failure" };
    using (var result = await b.PostAsJsonAsync("/api/attempts", secondFailure, json)) Check(result.StatusCode == HttpStatusCode.Created, "second driver failure closes second assignment");
    await Hub("confirm-return", second.AssignmentId, "b-received"); await Hub("ready-for-reassignment", second.AssignmentId, "b-ready");
    var third = await Assign(driverB, "explicit-same-driver");
    Check(third.AssignmentId != second.AssignmentId, "same driver may be selected again only with a new explicit assignment");
    using (var stale = await b.PostAsJsonAsync("/api/attempts", new RecordAttemptRequest { AssignmentId = second.AssignmentId, ShipmentId = shipmentId, Result = DeliveryAttemptService.Models.Enums.AttemptResult.Delivered, CapturedAt = DateTime.UtcNow, IdempotencyKey = "stale-offline" }, json)) Check(stale.StatusCode == HttpStatusCode.Conflict, "stale offline action cannot consume a new same-driver assignment");
    var delivered = new RecordAttemptRequest { AssignmentId = third.AssignmentId, ShipmentId = shipmentId, Result = DeliveryAttemptService.Models.Enums.AttemptResult.Delivered, CapturedAt = DateTime.UtcNow, IdempotencyKey = "delivered" };
    var races = await Task.WhenAll(b.PostAsJsonAsync("/api/attempts", delivered, json), b.PostAsJsonAsync("/api/attempts", delivered, json));
    Check(races.Any(r => r.StatusCode == HttpStatusCode.Created) && races.All(r => r.StatusCode is HttpStatusCode.Created or HttpStatusCode.OK or HttpStatusCode.Conflict), "concurrent attempt replay safely produces one result");
    foreach (var result in races) result.Dispose();
    Check(await Active(b) == 0, "successful delivery also leaves active work");
    await publisher.PublishBatch(default); await publisher.PublishBatch(default);
    await using (var db = new DeliveryAttemptDbContext(deliveryOptions))
    {
        Check(await db.DriverAssignments.CountAsync(a => a.ShipmentId == shipmentId) == 3 && await db.DeliveryAttempts.CountAsync(a => a.ShipmentId == shipmentId) == 3, "all original assignments and attempts retained, no duplicates");
        var transitions = await db.DispatchTransitions.Where(t => t.ShipmentId == shipmentId).OrderBy(t => t.Revision).ToListAsync();
        Check(transitions.Count == 10 && transitions.Select(t => t.Revision).SequenceEqual(Enumerable.Range(1, 10).Select(i => (long)i)), "audit contains every distinct hub and assignment transition");
        // Rewind a delivery marker to simulate a crash after HTTP acknowledgement but before local marking.
        var oldest = await db.OutboxMessages.FirstAsync(m => m.EventType == nameof(DeliveryLifecycleChanged) && m.Payload.Contains(shipmentId.ToString())); oldest.ProcessedAt = null; await db.SaveChangesAsync();
    }
    await publisher.PublishBatch(default);
    await using (var db = new ShipmentDbContext(shipmentOptions))
    {
        var shipment = await db.Shipments.FindAsync(shipmentId);
        Check(shipment!.Status == ShipmentStatus.Delivered && shipment.DeliveryLifecycleRevision == 10, "delayed duplicate cannot roll back final delivered projection");
        Check(await db.DeliveryLifecycleReceipts.CountAsync(r => r.ShipmentId == shipmentId) == 10 && await db.ShipmentStatusHistories.CountAsync(h => h.ShipmentId == shipmentId) == 10, "inbox prevents duplicate history across publisher retries");
    }
    Console.WriteLine($"Passed {checks} real-MySQL lifecycle integration checks.");
}
finally
{
    if (deliveryApp is not null) await deliveryApp.DisposeAsync(); if (shipmentApp is not null) await shipmentApp.DisposeAsync();
    MySqlConnection.ClearAllPools();
    await Schema(deliveryName, 3309, false); await Schema(shipmentName, 3310, false);
}

sealed class VerifiedDrivers(Guid a, Guid b) : IDriverVerificationClient
{
    public Task EnsureDriverVerifiedAndActiveAsync(Guid driverId, CancellationToken ct = default)
    { if (driverId != a && driverId != b) throw new DeliveryAttemptService.Exceptions.ServiceException(400, "Driver is not verified."); return Task.CompletedTask; }
}
sealed class NoCustomerAccess : IShipmentOwnershipVerifier
{
    public Task EnsureCustomerOwnsShipmentAsync(Guid shipmentId, Guid customerId, CancellationToken ct = default) => throw new NotSupportedException();
}
