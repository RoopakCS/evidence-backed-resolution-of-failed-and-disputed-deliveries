using System.Net;

namespace TicketManagementService.Clients;

/// <summary>
/// Bounded exponential-backoff retry handler for transient HTTP failures
/// (5xx, 408, 429, network errors). Never retries non-transient 4xx responses.
/// </summary>
public class TransientHttpRetryHandler : DelegatingHandler
{
    private const int MaxRetries = 2;
    private readonly ILogger<TransientHttpRetryHandler> _logger;

    public TransientHttpRetryHandler(ILogger<TransientHttpRetryHandler> logger)
    {
        _logger = logger;
    }

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken)
    {
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                var response = await base.SendAsync(request, cancellationToken);
                if (!IsTransientStatusCode(response.StatusCode) || attempt >= MaxRetries)
                {
                    return response;
                }

                _logger.LogWarning(
                    "Transient HTTP {StatusCode} from {Method} {Host} (attempt {Attempt}/{MaxAttempts}). Retrying...",
                    (int)response.StatusCode,
                    request.Method,
                    request.RequestUri?.Host,
                    attempt + 1,
                    MaxRetries + 1);

                response.Dispose();
            }
            catch (HttpRequestException ex) when (attempt < MaxRetries && !cancellationToken.IsCancellationRequested)
            {
                _logger.LogWarning(
                    ex,
                    "HTTP request error calling {Method} {Host} (attempt {Attempt}/{MaxAttempts}). Retrying...",
                    request.Method,
                    request.RequestUri?.Host,
                    attempt + 1,
                    MaxRetries + 1);
            }
            catch (TaskCanceledException ex) when (attempt < MaxRetries && !cancellationToken.IsCancellationRequested)
            {
                _logger.LogWarning(
                    ex,
                    "HTTP timeout calling {Method} {Host} (attempt {Attempt}/{MaxAttempts}). Retrying...",
                    request.Method,
                    request.RequestUri?.Host,
                    attempt + 1,
                    MaxRetries + 1);
            }

            var delayMs = (int)(200 * Math.Pow(2, attempt)) + Random.Shared.Next(0, 100);
            await Task.Delay(delayMs, cancellationToken);
        }
    }

    private static bool IsTransientStatusCode(HttpStatusCode statusCode) =>
        statusCode == HttpStatusCode.RequestTimeout ||
        statusCode == HttpStatusCode.TooManyRequests ||
        (int)statusCode >= 500;
}
