using System.Net;
using System.Security.Claims;
using System.Text.Json;
using ChatbotService.AI;
using ChatbotService.Configuration;
using ChatbotService.Data;
using ChatbotService.DTOs;
using ChatbotService.Repositories.Implementations;
using ChatbotService.Services.Implementations;
using ChatbotService.Tools;
using ChatbotService.Tools.Interfaces;
using ChatbotService.Tools.TicketTools;
using DeliveryAttemptService.Controllers;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.Services.Implementations;
using DeliveryAttemptService.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using TicketManagementService.Controllers;
using TicketManagementService.Data;
using TicketManagementService.Models;
using TicketManagementService.Models.Enums;
using Xunit;

namespace ChatbotTicketTests;

public sealed class TicketToolsTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static IConfiguration Config => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
        ["TicketService:BaseUrl"] = "https://ticket.example", ["ShipmentService:BaseUrl"] = "https://shipment.example",
        ["DeliveryAttemptService:BaseUrl"] = "https://delivery.example", ["Jwt:SecretKey"] = new string('t', 48) }).Build();
    private static ControllerContext Context(Guid user) => new() { HttpContext = new DefaultHttpContext {
        User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", user.ToString()), new Claim("role", "Customer")], "test")) } };
    private static JsonElement Args(object value) => JsonSerializer.SerializeToElement(value, Web);
    private static HttpResponseMessage Response(object value, HttpStatusCode status = HttpStatusCode.OK) => new(status) {
        Content = new StringContent(JsonSerializer.Serialize(value, Web)) };
    private static object TicketRecord(Guid id) => new { ticketId = id, ticketNumber = "TKT-TEST-01", shipmentId = Guid.NewGuid(), status = "Open", blocksDelivery = true };

    [Fact]
    public async Task CustomerProjectionScopesOwnershipAndExcludesCommentsAndInternalMetadata()
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        await using var db = new TicketDbContext(new DbContextOptionsBuilder<TicketDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var owner = Guid.NewGuid();
        var ticket = new Ticket { TicketNumber = "TKT-OWN", CustomerId = owner, ShipmentId = Guid.NewGuid(), Source = TicketSource.AutomaticRule,
            Title = "Internal rule name", Description = "private description", BlocksDelivery = true };
        db.Tickets.Add(ticket);
        db.Tickets.Add(new Ticket { TicketNumber = "TKT-OTHER", CustomerId = Guid.NewGuid(), ShipmentId = Guid.NewGuid() });
        db.TicketEvents.Add(new TicketEvent { TicketId = ticket.Id, EventType = TicketEventType.CommentAdded, Description = "PRIVATE COMMENT" });
        db.TicketEvents.Add(new TicketEvent { TicketId = ticket.Id, EventType = TicketEventType.Created,
            Description = "INTERNAL DESCRIPTION", Metadata = "{\"failureReason\":\"AddressIssue\",\"private\":\"SECRET METADATA\"}" });
        db.TicketEvents.Add(new TicketEvent { TicketId = ticket.Id, EventType = TicketEventType.StatusChanged,
            Description = "INTERNAL STAFF REASON", Metadata = "{\"previousStatus\":\"Open\",\"newStatus\":\"UnderReview\",\"private\":\"SECRET METADATA\"}" });
        await db.SaveChangesAsync();
        var controller = new CustomerTicketReadsController(db) { ControllerContext = Context(owner) };
        var list = Assert.IsType<OkObjectResult>(await controller.List(null, null, ct: default));
        Assert.Single(JsonSerializer.SerializeToElement(list.Value, Web).GetProperty("items").EnumerateArray());
        Assert.IsType<NotFoundResult>(await controller.Detail("TKT-OTHER", default));
        var detail = Assert.IsType<OkObjectResult>(await controller.Detail("TKT-OWN", default));
        var json = JsonSerializer.Serialize(detail.Value, Web);
        foreach (var secret in new[] { "PRIVATE COMMENT", "INTERNAL", "SECRET METADATA", "actorId", "matchingRuleId", "Internal rule name" }) Assert.DoesNotContain(secret, json);
        Assert.Contains("AddressIssue", json); Assert.Contains("UnderReview", json);
        Assert.Equal(2, JsonSerializer.SerializeToElement(detail.Value, Web).GetProperty("history").GetArrayLength());
    }

    [Fact]
    public async Task TicketReadsForwardCustomerTokenAndRejectIdentityArguments()
    {
        var id = Guid.NewGuid();
        var calls = 0;
        var http = new FakeHttp(request => {
            calls++; Assert.Equal("Bearer", request.Headers.Authorization?.Scheme); Assert.Equal("customer-token", request.Headers.Authorization?.Parameter);
            return Response(new { items = new[] { TicketRecord(id) }, hasMore = true, totalCount = 30, page = 2, retrievedAt = DateTime.UtcNow });
        });
        var tool = new GetMyTicketsTool(new HttpClient(http), Config, NullLogger<GetMyTicketsTool>.Instance);
        var result = await tool.ExecuteAsync(Args(new { page = 2 }), Guid.NewGuid(), "customer-token");
        Assert.True(JsonDocument.Parse(result).RootElement.GetProperty("hasMore").GetBoolean());
        Assert.Single(tool.Citations); Assert.NotNull(tool.Citations[0].RetrievedAt);
        var invalid = await tool.ExecuteAsync(Args(new { customerId = Guid.NewGuid() }), Guid.NewGuid(), "customer-token");
        Assert.Contains("invalid", invalid); Assert.Equal(1, calls);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.Forbidden)]
    [InlineData(HttpStatusCode.ServiceUnavailable)]
    public async Task FailedReadDoesNotInventNoTicketsOrAttachSources(HttpStatusCode status)
    {
        var tool = new GetTicketDetailsTool(new HttpClient(new FakeHttp(_ => Response(new { }, status))), Config, NullLogger<GetTicketDetailsTool>.Instance);
        var result = await tool.ExecuteAsync(Args(new { ticketNumber = "TKT-TEST" }), Guid.NewGuid(), "token");
        Assert.True(JsonDocument.Parse(result).RootElement.TryGetProperty("error", out _)); Assert.Empty(tool.Citations);
    }

    [Fact]
    public async Task DeliveryLookupChecksShipmentOwnerBeforeCallingHoldEndpoint()
    {
        var calls = 0;
        var tool = new GetDeliveryTicketStatusTool(new HttpClient(new FakeHttp(_ => {
            calls++; return Response(new { customerId = Guid.NewGuid(), status = "AwaitingReassignment" });
        })), Config, NullLogger<GetDeliveryTicketStatusTool>.Instance);
        Assert.Contains("not_found_or_not_accessible", await tool.ExecuteAsync(Args(new { shipmentId = Guid.NewGuid() }), Guid.NewGuid(), "token"));
        Assert.Equal(1, calls); Assert.Empty(tool.Citations);
    }

    [Fact]
    public async Task DeliveryObservationKeepsRetryPermissionSeparateFromDispatchState()
    {
        var owner = Guid.NewGuid();
        var tool = new GetDeliveryTicketStatusTool(new HttpClient(new FakeHttp(request => request.RequestUri!.Host == "shipment.example"
            ? Response(new { customerId = owner, status = "ReturnedToHub", trackingNumber = "DKT-TEST", updatedAt = DateTime.UtcNow })
            : Response(new { holdState = "retry_permitted", dispatchStage = "ReturnedToHub", retrievedAt = DateTime.UtcNow }))), Config, NullLogger<GetDeliveryTicketStatusTool>.Instance);
        var result = await tool.ExecuteAsync(Args(new { shipmentId = Guid.NewGuid() }), owner, "token");
        Assert.Contains("retry_permitted", result); Assert.Contains("ReturnedToHub", result); Assert.Single(tool.Citations);
    }

    [Fact]
    public async Task CustomerHoldReadVerifiesOwnershipBeforeLookingUpDispatch()
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        await using var db = new DeliveryAttemptDbContext(new DbContextOptionsBuilder<DeliveryAttemptDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var owner = new Mock<IShipmentOwnershipVerifier>(); owner.Setup(v => v.EnsureCustomerOwnsShipmentAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DeliveryAttemptService.Exceptions.ServiceException(403, "Forbidden"));
        var controller = new CustomerDeliveryStatusController(db, owner.Object, null!) { ControllerContext = Context(Guid.NewGuid()) };
        await Assert.ThrowsAsync<DeliveryAttemptService.Exceptions.ServiceException>(() => controller.Get(Guid.NewGuid(), default));
    }

    [Theory]
    [InlineData("ticket_pending")]
    [InlineData("blocked_by_ticket")]
    [InlineData("return_selected")]
    public async Task CustomerHoldReadReturnsAuthoritativeState(string state)
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        await using var db = new DeliveryAttemptDbContext(new DbContextOptionsBuilder<DeliveryAttemptDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var shipment = Guid.NewGuid();
        db.ShipmentDispatches.Add(new() { ShipmentId = shipment, BlockingAttemptId = Guid.NewGuid() }); await db.SaveChangesAsync();
        var client = new TicketClearanceClient(new HttpClient(new FakeHttp(_ => Response(new { canRetry = false, reason = "Held", state, tickets = Array.Empty<object>() }))), Config);
        var controller = new CustomerDeliveryStatusController(db, Mock.Of<IShipmentOwnershipVerifier>(), client) { ControllerContext = Context(Guid.NewGuid()) };
        var response = Assert.IsType<OkObjectResult>(await controller.Get(shipment, default));
        Assert.Equal(state, JsonSerializer.SerializeToElement(response.Value, Web).GetProperty("holdState").GetString());
    }

    [Fact]
    public async Task SourcesArePersistedAndRestoredWithoutLeakingIntoTheNextTurn()
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        await using var db = new ChatbotDbContext(new DbContextOptionsBuilder<ChatbotDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var ticketId = Guid.NewGuid(); var observed = DateTime.UtcNow;
        var tool = new GetTicketDetailsTool(new HttpClient(new FakeHttp(_ => Response(new { ticket = TicketRecord(ticketId), history = Array.Empty<object>(), historyTruncated = false, retrievedAt = observed }))), Config, NullLogger<GetTicketDetailsTool>.Instance);
        var registry = new ToolRegistry([tool]); var calls = 0;
        var groqHttp = new HttpClient(new FakeHttp(_ => ++calls == 1 ? Response(new { choices = new[] { new { message = new { role = "assistant", content = (string?)null,
            tool_calls = new[] { new { id = "ticket-read", type = "function", function = new { name = "get_ticket_details", arguments = "{\"ticketNumber\":\"TKT-TEST-01\"}" } } } } } } })
            : Response(new { choices = new[] { new { message = new { role = "assistant", content = "Ticket TKT-TEST-01 is open." } } } })));
        var settings = Options.Create(new GroqSettings { BaseUrl = "https://groq.example/", ApiKey = "test-only", Model = "test", MaxRetries = 0 });
        var service = new ChatService(new ConversationRepository(db), new MessageRepository(db), new GroqClient(groqHttp, settings, NullLogger<GroqClient>.Instance),
            new PromptLoader(), registry, new ToolExecutor(registry, NullLogger<ToolExecutor>.Instance), Options.Create(new ChatbotSettings()), settings, NullLogger<ChatService>.Instance);
        var owner = Guid.NewGuid(); var sent = await service.SendMessageAsync(owner, new() { Message = "Explain TKT-TEST-01" }, "token");
        Assert.Equal(ticketId, Assert.Single(sent.AssistantMessage.Citations).SourceId);
        db.ChangeTracker.Clear();
        var history = await service.GetHistoryAsync(owner, "token");
        var restored = Assert.Single(history.Messages, m => m.Id == sent.AssistantMessage.Id);
        Assert.Equal(observed, Assert.Single(restored.Citations).RetrievedAt);
        var second = await service.SendMessageAsync(owner, new() { Message = "Thanks" }, "token");
        Assert.Empty(second.AssistantMessage.Citations);
    }

    [Fact]
    public async Task ClearanceRequiresEvaluationAndEveryBlockingTicketToPermitRetry()
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        await using var db = new TicketDbContext(new DbContextOptionsBuilder<TicketDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var shipment = Guid.NewGuid(); var attempt = Guid.NewGuid();
        var first = new Ticket { TicketNumber = "TKT-ONE", ShipmentId = shipment, DeliveryAttemptId = attempt,
            BlocksDelivery = true, Status = TicketStatus.Resolved, NextAction = DeliveryResolutionAction.RetryDelivery };
        var second = new Ticket { TicketNumber = "TKT-TWO", ShipmentId = shipment, DeliveryAttemptId = Guid.NewGuid(), BlocksDelivery = true };
        db.Tickets.AddRange(first, second); await db.SaveChangesAsync();
        var controller = new DeliveryClearanceController(db) { ControllerContext = new() { HttpContext = new DefaultHttpContext {
            User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", "delivery-attempt-service")], "test")) } } };
        async Task<JsonElement> Read() => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await controller.Get(shipment, attempt, default)).Value, Web);
        Assert.Equal("ticket_pending", (await Read()).GetProperty("state").GetString());
        db.FailureEvaluationReceipts.Add(new() { AttemptId = attempt, ShipmentId = shipment, EventId = Guid.NewGuid() }); await db.SaveChangesAsync();
        Assert.Equal("blocked_by_ticket", (await Read()).GetProperty("state").GetString());
        second.Status = TicketStatus.Closed; second.NextAction = DeliveryResolutionAction.RetryDelivery; await db.SaveChangesAsync();
        Assert.True((await Read()).GetProperty("canRetry").GetBoolean());
        second.NextAction = DeliveryResolutionAction.ReturnParcel; await db.SaveChangesAsync();
        var returned = await Read(); Assert.False(returned.GetProperty("canRetry").GetBoolean());
        Assert.Equal("return_selected", returned.GetProperty("state").GetString());
    }

    [Fact]
    public async Task MalformedClearanceRemainsUnknownInsteadOfReleasingHold()
    {
        using var connection = new SqliteConnection("Data Source=:memory:"); connection.Open();
        await using var db = new DeliveryAttemptDbContext(new DbContextOptionsBuilder<DeliveryAttemptDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        var shipment = Guid.NewGuid(); db.ShipmentDispatches.Add(new() { ShipmentId = shipment, BlockingAttemptId = Guid.NewGuid() }); await db.SaveChangesAsync();
        var client = new TicketClearanceClient(new HttpClient(new FakeHttp(_ => new(HttpStatusCode.OK) { Content = new StringContent("invalid json") })), Config);
        var controller = new CustomerDeliveryStatusController(db, Mock.Of<IShipmentOwnershipVerifier>(), client) { ControllerContext = Context(Guid.NewGuid()) };
        var response = Assert.IsType<OkObjectResult>(await controller.Get(shipment, default));
        Assert.Equal("unavailable", JsonSerializer.SerializeToElement(response.Value, Web).GetProperty("holdState").GetString());
    }

    private sealed class FakeHttp(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        { ct.ThrowIfCancellationRequested(); return Task.FromResult(respond(request)); }
    }
}
