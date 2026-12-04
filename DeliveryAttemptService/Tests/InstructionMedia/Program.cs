using System.ComponentModel.DataAnnotations;
using System.Net;
using System.Net.Http.Json;
using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.Services.Implementations;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using ShipmentManagementService.DTOs.Requests;

void Check(bool condition, string name)
{
    if (!condition) throw new Exception(name);
    Console.WriteLine("PASS " + name);
}

foreach (var request in new[] {
    new CreateInstructionRequest { PhotoUrl = "https://media.example/photo.jpg" },
    new CreateInstructionRequest { AudioUrl = "https://media.example/audio.webm" },
    new CreateInstructionRequest { VideoUrl = "https://media.example/video.mp4" }
})
    Check(Validator.TryValidateObject(request, new ValidationContext(request), [], true), "Media-only instruction is accepted");
var empty = new CreateInstructionRequest();
Check(!Validator.TryValidateObject(empty, new ValidationContext(empty), [], true), "Empty instruction is rejected");
var invalid = new CreateInstructionRequest { AudioUrl = "invalid-url" };
Check(!Validator.TryValidateObject(invalid, new ValidationContext(invalid), [], true), "Invalid media URL is rejected");

var shipmentId = Guid.NewGuid();
var instruction = new ShipmentAssignmentSource.SourceInstruction {
    Id = Guid.NewGuid(), Type = "DeliveryLocation", Text = "Leave at reception", Status = "Pending",
    PhotoUrl = "https://media.example/photo.jpg", AudioUrl = "https://media.example/audio.webm", VideoUrl = "https://media.example/video.mp4"
};
var handler = new MediaHandler(shipmentId, instruction);
using var http = new HttpClient(handler);
var context = new DefaultHttpContext();
context.Request.Headers.Authorization = "Bearer instruction-media-test";
var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["ShipmentService:BaseUrl"] = "https://shipment.example" }).Build();
var source = new ShipmentAssignmentSource(http, configuration, new HttpContextAccessor { HttpContext = context });
var snapshot = await source.GetAsync(new CreateDriverAssignmentRequest { ShipmentId = shipmentId }, default);
var refreshed = await source.GetInstructionsAsync(shipmentId, default);
foreach (var item in new[] { snapshot.Instructions.Single(), refreshed.Single() })
    Check(item.PhotoUrl == instruction.PhotoUrl && item.AudioUrl == instruction.AudioUrl && item.VideoUrl == instruction.VideoUrl
        && item.InstructionText == instruction.Text, "Assignment and live refresh preserve text and every media URL");
Check(handler.AuthorizedRequests == 2, "Both shipment requests forward the caller authorization");

sealed class MediaHandler(Guid shipmentId, ShipmentAssignmentSource.SourceInstruction instruction) : HttpMessageHandler
{
    public int AuthorizedRequests { get; private set; }
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        if (request.Headers.Authorization?.ToString() == "Bearer instruction-media-test") AuthorizedRequests++;
        var content = request.RequestUri!.AbsolutePath.EndsWith("/instructions")
            ? JsonContent.Create(new[] { instruction })
            : JsonContent.Create(new { id = shipmentId, status = "Created", instructions = new[] { instruction } });
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = content });
    }
}
