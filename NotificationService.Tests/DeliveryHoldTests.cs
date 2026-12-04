using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.Exceptions;
using DeliveryAttemptService.Models;
using DeliveryAttemptService.Repositories.Interfaces;
using DeliveryAttemptService.Services.Implementations;
using DeliveryAttemptService.Services.Interfaces;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using Xunit;

namespace NotificationService.Tests;
public sealed class DeliveryHoldTests
{
    [Theory]
    [InlineData(HttpStatusCode.OK, false)]
    [InlineData(HttpStatusCode.ServiceUnavailable, false)]
    public async Task BackendRefusesAssignmentWhenClearanceIsBlockedOrUnavailable(HttpStatusCode status, bool allowed)
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        await using var db = new DeliveryAttemptDbContext(new DbContextOptionsBuilder<DeliveryAttemptDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var shipment = Guid.NewGuid();
        var assignment = new DriverAssignment { ShipmentId = shipment, DriverId = Guid.NewGuid(), Status = AssignmentStatus.Closed };
        db.DriverAssignments.Add(assignment);
        db.ShipmentDispatches.Add(new() { ShipmentId = shipment, LatestAssignmentId = assignment.Id,
            Stage = DispatchStage.AwaitingReassignment, BlockingAttemptId = Guid.NewGuid() });
        await db.SaveChangesAsync();
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["TicketService:BaseUrl"] = "https://ticket.example", ["Jwt:SecretKey"] = new string('t', 48), ["Jwt:Issuer"] = "test", ["Jwt:Audience"] = "test" }).Build();
        var clearance = new TicketClearanceClient(new HttpClient(new Reply(status, allowed)), config);
        var verification = new Mock<IDriverVerificationClient>();
        var idempotency = new Mock<IIdempotencyService>(); idempotency.Setup(i => i.ComputeHash(It.IsAny<CreateDriverAssignmentRequest>())).Returns("test");
        var service = new AssignmentService(Mock.Of<IAssignmentRepository>(), verification.Object, db, idempotency.Object, null!, clearance);
        await Assert.ThrowsAsync<ServiceException>(() => service.UpsertAssignmentAsync(new CreateDriverAssignmentRequest {
            ShipmentId = shipment, DriverId = Guid.NewGuid(), IdempotencyKey = "held-assignment" }, Guid.NewGuid()));
        verification.Verify(v => v.EnsureDriverVerifiedAndActiveAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(1, await db.DriverAssignments.CountAsync());
    }
    [Fact]
    public async Task ExplicitRetryClearanceIsAcceptedByClient()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["TicketService:BaseUrl"] = "https://ticket.example", ["Jwt:SecretKey"] = new string('t', 48) }).Build();
        await new TicketClearanceClient(new HttpClient(new Reply(HttpStatusCode.OK, true)), config)
            .EnsureRetryAllowedAsync(Guid.NewGuid(), Guid.NewGuid(), default);
    }
    private sealed class Reply(HttpStatusCode status, bool allowed) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            Task.FromResult(new HttpResponseMessage(status) { Content = JsonContent.Create(new { canRetry = allowed, reason = "Test clearance" }) });
    }
}
