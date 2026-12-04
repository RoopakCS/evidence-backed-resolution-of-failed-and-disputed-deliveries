using System.Net.Http.Headers;
using Docket.Security;
using TicketManagementService.Models;
using TicketManagementService.Exceptions;
namespace TicketManagementService.Services.Implementations;
public sealed class TicketReturnClient(HttpClient http, IConfiguration config)
{
    public async Task InitiateAsync(Ticket ticket, Guid actorId, string explanation, CancellationToken ct)
    {
        var baseUrl = config["ServiceUrls:ShipmentManagementService"]?.TrimEnd('/');
        if (!Uri.TryCreate($"{baseUrl}/api/internal/ticket-returns/{ticket.ShipmentId}", UriKind.Absolute, out var uri))
            throw new ServiceException(503, "Shipment service must be configured before initiating a return.");
        using var message = new HttpRequestMessage(HttpMethod.Post, uri);
        message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", ServiceJwt.Create(config, "ticket-management-service", "TicketService"));
        var returnReason = $"{ticket.TicketNumber}: {explanation}";
        if (returnReason.Length > 500) returnReason = returnReason[..497] + "...";
        message.Content = JsonContent.Create(new { ticketId = ticket.Id, actorId, explanation = returnReason });
        try
        {
            using var response = await http.SendAsync(message, ct);
            if (!response.IsSuccessStatusCode) throw new ServiceException(503, "Return could not be confirmed. Ticket remains unresolved; retry after checking shipment service.");
        }
        catch (HttpRequestException) { throw new ServiceException(503, "Return could not be confirmed. Ticket remains unresolved."); }
    }
}
