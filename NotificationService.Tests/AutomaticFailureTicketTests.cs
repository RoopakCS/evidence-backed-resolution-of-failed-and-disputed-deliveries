using System.Net;
using System.Security.Claims;
using System.Text.Json;
using Contracts;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using TicketManagementService.Clients.Interfaces;
using TicketManagementService.Controllers;
using TicketManagementService.Data;
using TicketManagementService.DTOs.Requests;
using TicketManagementService.Exceptions;
using TicketManagementService.Messaging;
using TicketManagementService.Models.Enums;
using TicketManagementService.Repositories.Implementations;
using TicketManagementService.Services.Implementations;
using Xunit;

namespace NotificationService.Tests;

public sealed class AutomaticFailureTicketTests : IDisposable
{
    private readonly SqliteConnection connection = new("Data Source=:memory:");
    private readonly TicketDbContext db;
    private readonly TicketRepository repository;
    private readonly Mock<IShipmentServiceClient> shipments = new();
    private readonly FailureTicketHandler handler;
    private readonly Guid customer = Guid.NewGuid();
    public AutomaticFailureTicketTests()
    {
        connection.Open();
        db = new TicketDbContext(new DbContextOptionsBuilder<TicketDbContext>().UseSqlite(connection).Options);
        db.Database.EnsureCreated(); repository = new(db);
        handler = new(db, new ExceptionRuleEvaluator(new ExceptionRuleRepository(db), repository,
            NullLogger<ExceptionRuleEvaluator>.Instance), shipments.Object);
    }
    private DeliveryAttemptFailed Failure(string reason) => new() { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow,
        ShipmentId = Guid.NewGuid(), AttemptId = Guid.NewGuid(), CustomerId = customer, DriverId = Guid.NewGuid(),
        Reason = reason, FailureSubReason = "test-subreason", AttemptNote = "Recorded test explanation" };
    private Task Consume(DeliveryAttemptFailed evt) => handler.HandleAsync(nameof(DeliveryAttemptFailed),
        JsonSerializer.SerializeToUtf8Bytes(evt), evt.EventId.ToString(), default);
    [Theory]
    [InlineData("AddressIssue")]
    [InlineData("AccessBlocked")]
    [InlineData("RecipientRefused")]
    [InlineData("Other")]
    public async Task SelectedReasonCreatesOneBlockingTicketAndNotificationEvent(string reason)
    {
        var evt = Failure(reason); await Consume(evt); await Consume(evt);
        var ticket = await db.Tickets.SingleAsync();
        Assert.True(ticket.BlocksDelivery); Assert.Equal(TicketSource.AutomaticRule, ticket.Source);
        Assert.Equal(evt.AttemptId, ticket.DeliveryAttemptId); Assert.Equal(customer, ticket.CustomerId);
        Assert.Single(await db.FailureEvaluationReceipts.ToListAsync());
        Assert.Single(await db.Set<TicketManagementService.Models.ProcessedEvent>().ToListAsync());
        var outgoing = await db.OutboxMessages.SingleAsync(); Assert.Equal(nameof(TicketCreated), outgoing.EventType);
        Assert.True(JsonSerializer.Deserialize<TicketCreated>(outgoing.Payload)!.BlocksDelivery);
    }
    [Fact]
    public async Task UnavailableRecipientDoesNotCreateTicket()
    {
        await Consume(Failure("RecipientUnavailable"));
        Assert.Empty(await db.Tickets.ToListAsync()); Assert.Empty(await db.OutboxMessages.ToListAsync());
    }
    private async Task<bool> CanRetry(DeliveryAttemptFailed evt)
    {
        var controller = new DeliveryClearanceController(db) { ControllerContext = new ControllerContext {
            HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([
                new Claim("sub", "delivery-attempt-service"), new Claim("role", "DeliveryService")], "test")) } } };
        var response = Assert.IsType<OkObjectResult>(await controller.Get(evt.ShipmentId, evt.AttemptId, default));
        return JsonSerializer.SerializeToElement(response.Value).GetProperty("canRetry").GetBoolean();
    }
    private TicketService Service(RecordingHttp? http = null)
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["ServiceUrls:ShipmentManagementService"] = "https://shipment.example", ["Jwt:SecretKey"] = new string('t', 48),
            ["Jwt:Issuer"] = "test", ["Jwt:Audience"] = "test" }).Build();
        return new TicketService(new TicketReturnClient(new HttpClient(http ?? new RecordingHttp()), config), repository,
            shipments.Object, Mock.Of<IDeliveryAttemptServiceClient>(), NullLogger<TicketService>.Instance);
    }
    [Fact]
    public async Task HoldStartsBeforeEventProcessingAndOnlyRetryResolutionReleasesIt()
    {
        var evt = Failure("AddressIssue"); Assert.False(await CanRetry(evt));
        await Consume(evt); Assert.False(await CanRetry(evt));
        var ticket = await db.Tickets.SingleAsync();
        await Assert.ThrowsAsync<ServiceException>(() => Service().UpdateStatusAsync(ticket.Id,
            new() { TargetStatus = TicketStatus.Resolved, Resolution = "Address corrected" }, Guid.NewGuid(), "Administrator"));
        await Service().UpdateStatusAsync(ticket.Id, new() { TargetStatus = TicketStatus.Resolved,
            Resolution = "Address corrected", NextAction = DeliveryResolutionAction.RetryDelivery }, Guid.NewGuid(), "Administrator");
        Assert.True(await CanRetry(evt));
        await Service().ReopenTicketAsync(ticket.Id, new ReopenTicketRequest { Reason = "Correction needs another review" }, customer, "Customer");
        Assert.False(await CanRetry(evt));
    }
    [Fact]
    public async Task ClosingUnresolvedBlockingTicketIsRejected()
    {
        var evt = Failure("Other"); await Consume(evt); var ticket = await db.Tickets.SingleAsync();
        await Assert.ThrowsAsync<ServiceException>(() => Service().UpdateStatusAsync(ticket.Id,
            new() { TargetStatus = TicketStatus.Closed }, Guid.NewGuid(), "Administrator"));
        Assert.False(await CanRetry(evt));
    }
    [Fact]
    public async Task ReturnResolutionCallsShipmentWorkflowAndNeverPermitsRetry()
    {
        var evt = Failure("RecipientRefused"); await Consume(evt); var ticket = await db.Tickets.SingleAsync();
        var http = new RecordingHttp();
        await Service(http).UpdateStatusAsync(ticket.Id, new() { TargetStatus = TicketStatus.Resolved,
            Resolution = "Customer confirmed return", NextAction = DeliveryResolutionAction.ReturnParcel }, Guid.NewGuid(), "Administrator");
        Assert.Equal(1, http.Calls); Assert.False(await CanRetry(evt));
    }
    [Fact]
    public async Task UnconfirmedReturnKeepsTicketUnresolvedInDatabase()
    {
        var evt = Failure("Other"); await Consume(evt); var ticket = await db.Tickets.SingleAsync();
        await Assert.ThrowsAsync<ServiceException>(() => Service(new RecordingHttp(HttpStatusCode.ServiceUnavailable)).UpdateStatusAsync(ticket.Id,
            new() { TargetStatus = TicketStatus.Resolved, Resolution = "Return requested", NextAction = DeliveryResolutionAction.ReturnParcel }, Guid.NewGuid(), "Administrator"));
        db.ChangeTracker.Clear(); Assert.Equal(TicketStatus.Open, (await db.Tickets.SingleAsync()).Status); Assert.False(await CanRetry(evt));
    }
    [Fact]
    public async Task EveryBlockingTicketMustPermitRetry()
    {
        var evt = Failure("AddressIssue"); await Consume(evt); var ticket = await db.Tickets.SingleAsync();
        await Service().UpdateStatusAsync(ticket.Id, new() { TargetStatus = TicketStatus.Resolved,
            Resolution = "Address corrected", NextAction = DeliveryResolutionAction.RetryDelivery }, Guid.NewGuid(), "Administrator");
        db.Tickets.Add(new TicketManagementService.Models.Ticket { TicketNumber = "TKT-SECOND-TEST", ShipmentId = evt.ShipmentId,
            CustomerId = customer, BlocksDelivery = true, Status = TicketStatus.Open, Title = "Another blocking issue", Description = "Needs review" });
        await db.SaveChangesAsync();
        Assert.False(await CanRetry(evt));
    }
    private sealed class RecordingHttp(HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public int Calls { get; private set; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        { Calls++; return Task.FromResult(new HttpResponseMessage(status)); }
    }
    public void Dispose() { db.Dispose(); connection.Dispose(); }
}
