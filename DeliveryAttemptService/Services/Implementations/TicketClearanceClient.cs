using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Docket.Security;
using DeliveryAttemptService.Exceptions;
namespace DeliveryAttemptService.Services.Implementations;
public sealed class TicketClearanceClient(HttpClient http, IConfiguration config)
{
    public async Task EnsureRetryAllowedAsync(Guid shipmentId, Guid attemptId, CancellationToken ct)
    {
        var result = await GetAsync(shipmentId, attemptId, ct);
        if (!result.CanRetry) throw new ServiceException(409, result.Reason);
    }
    public async Task<Clearance> GetAsync(Guid shipmentId, Guid attemptId, CancellationToken ct)
    {
        var baseUrl = config["TicketService:BaseUrl"]?.TrimEnd('/');
        if (!Uri.TryCreate($"{baseUrl}/api/internal/delivery-clearance/{shipmentId}/{attemptId}", UriKind.Absolute, out var uri))
            throw new ServiceException(503, "Ticket service is required to check this delivery hold.");
        using var request = new HttpRequestMessage(HttpMethod.Get, uri);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", ServiceJwt.Create(config, "delivery-attempt-service", "DeliveryService"));
        HttpResponseMessage response;
        try { response = await http.SendAsync(request, ct); }
        catch (HttpRequestException) { throw new ServiceException(503, "Delivery remains held while ticket clearance is unavailable."); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new ServiceException(503, "Delivery remains held while ticket clearance times out."); }
        using (response)
        {
            if (!response.IsSuccessStatusCode) throw new ServiceException(503, "Unable to verify delivery hold. Try again later.");
            Clearance? clearance;
            try { clearance = await response.Content.ReadFromJsonAsync<Clearance>(ct); }
            catch (JsonException) { throw new ServiceException(503, "Invalid ticket clearance response."); }
            return clearance ?? throw new ServiceException(503, "Invalid ticket clearance response.");
        }
    }
    public sealed record TicketReference(Guid TicketId, string TicketNumber);
    public sealed record Clearance(bool CanRetry, string Reason, string? State = null, TicketReference[]? Tickets = null);
}
