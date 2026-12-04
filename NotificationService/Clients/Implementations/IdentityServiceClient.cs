using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Options;
using NotificationService.Clients.Interfaces;
using NotificationService.Configuration;

namespace NotificationService.Clients.Implementations;

public class IdentityServiceClient : IIdentityServiceClient
{
    private readonly HttpClient _httpClient;
    private readonly ServiceUrlsSettings _urls;
    private readonly ILogger<IdentityServiceClient> _logger;

    public IdentityServiceClient(
        HttpClient httpClient,
        IOptions<ServiceUrlsSettings> urls,
        ILogger<IdentityServiceClient> logger)
    {
        _httpClient = httpClient;
        _urls = urls.Value;
        _logger = logger;
    }

    public async Task<UserContactInfo?> GetUserContactAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(_urls.IdentityService))
        {
            _logger.LogWarning(
                "ServiceUrls:IdentityService is not configured; cannot resolve email for user {UserId}.",
                userId);
            return null;
        }

        var requestUri = $"{_urls.IdentityService.TrimEnd('/')}/api/internal/notification-contacts/{userId}";
        using var response = await _httpClient.GetAsync(requestUri, cancellationToken);

        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
        {
            _logger.LogWarning(
                "IdentityService returned {StatusCode} for user {UserId}.",
                response.StatusCode, userId);
            return null;
        }

        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning(
                "IdentityService returned {StatusCode} for user {UserId}.",
                response.StatusCode, userId);
            return null;
        }

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);

        if (!doc.RootElement.TryGetProperty("email", out var emailProp))
            return null;

        var email = emailProp.GetString();
        if (string.IsNullOrWhiteSpace(email))
            return null;

        string? fullName = null;
        if (doc.RootElement.TryGetProperty("fullName", out var nameProp))
        {
            fullName = nameProp.GetString();
        }
        else if (doc.RootElement.TryGetProperty("name", out var altNameProp))
        {
            fullName = altNameProp.GetString();
        }

        return new UserContactInfo(email, fullName);
    }
}
