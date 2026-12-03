using System.IdentityModel.Tokens.Jwt;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text;
using Contracts;
using DeliveryAttemptService.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace DeliveryAttemptService.Services.Implementations;

/// <summary>At-least-once delivery from the transactional outbox. Never persists a driver's bearer token.</summary>
public class DeliveryLifecyclePublisher(IServiceScopeFactory scopes, IHttpClientFactory clients,
    IConfiguration configuration, ILogger<DeliveryLifecyclePublisher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        do
        {
            try { await PublishBatch(stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogWarning(ex, "Delivery lifecycle outbox retry deferred."); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public async Task PublishBatch(CancellationToken ct)
    {
        var baseUrl = configuration["ShipmentService:BaseUrl"]?.TrimEnd('/');
        if (!Uri.TryCreate($"{baseUrl}/api/internal/delivery-lifecycle", UriKind.Absolute, out var endpoint) || endpoint.Scheme is not ("http" or "https"))
            throw new InvalidOperationException("ShipmentService:BaseUrl must be configured for delivery lifecycle synchronization.");
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<DeliveryAttemptDbContext>();
        var pending = await db.OutboxMessages.Where(m => m.EventType == nameof(DeliveryLifecycleChanged) && m.ProcessedAt == null)
            .OrderBy(m => m.OccurredAt).Take(100).ToListAsync(ct);
        if (pending.Count == 0) return;
        var jwt = configuration.GetSection("Jwt");
        var secret = jwt["SecretKey"] ?? throw new InvalidOperationException("JWT signing configuration is missing.");
        using var http = clients.CreateClient();
        http.Timeout = TimeSpan.FromSeconds(15);
        foreach (var message in pending)
        {
            var token = new JwtSecurityToken(issuer: jwt["Issuer"], audience: jwt["Audience"],
                claims: [new Claim("sub", "delivery-attempt-service"), new Claim("role", "DeliveryService")],
                notBefore: DateTime.UtcNow.AddSeconds(-5), expires: DateTime.UtcNow.AddMinutes(2),
                signingCredentials: new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)), SecurityAlgorithms.HmacSha256));
            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", new JwtSecurityTokenHandler().WriteToken(token));
            request.Content = new StringContent(message.Payload, Encoding.UTF8, "application/json");
            using var response = await http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Delivery event {EventId} not acknowledged (HTTP {StatusCode}); retained for retry.", message.Id, (int)response.StatusCode);
                continue;
            }
            message.ProcessedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
        }
    }
}
