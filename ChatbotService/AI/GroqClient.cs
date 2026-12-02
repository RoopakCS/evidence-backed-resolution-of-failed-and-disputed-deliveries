using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using ChatbotService.Configuration;
using ChatbotService.DTOs.Groq;
using ChatbotService.Exceptions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace ChatbotService.AI;

public partial class GroqClient
{
    private const string RateLimitedUserMessage =
        "I'm currently experiencing high demand and couldn't complete your request right now. Please try again in a few moments.";

    private const string ServiceUnavailableUserMessage =
        "I'm temporarily unable to reach the assistant service. Please try again shortly.";

    private const string GeneralFailureUserMessage =
        "I'm temporarily unable to process your request. Please try again later.";

    private readonly HttpClient _httpClient;
    private readonly GroqSettings _settings;
    private readonly ILogger<GroqClient> _logger;
    private readonly TimeProvider _timeProvider;
    private readonly Func<TimeSpan, CancellationToken, Task> _delayAsync;

    [ActivatorUtilitiesConstructor]
    public GroqClient(
        HttpClient httpClient,
        IOptions<GroqSettings> settings,
        ILogger<GroqClient> logger)
        : this(httpClient, settings, logger, TimeProvider.System, Task.Delay)
    {
    }

    public GroqClient(
        HttpClient httpClient,
        IOptions<GroqSettings> settings,
        ILogger<GroqClient> logger,
        TimeProvider timeProvider,
        Func<TimeSpan, CancellationToken, Task> delayAsync)
    {
        _httpClient = httpClient;
        _settings = settings.Value;
        _logger = logger;
        _timeProvider = timeProvider;
        _delayAsync = delayAsync;
    }

    public async Task<GroqChatResponseDto> GetChatCompletionAsync(
        GroqChatRequestDto request,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        if (string.IsNullOrWhiteSpace(_settings.BaseUrl))
        {
            throw new InvalidOperationException("The Groq BaseUrl is not configured.");
        }

        if (string.IsNullOrWhiteSpace(_settings.ApiKey))
        {
            throw new InvalidOperationException("The Groq API key is not configured.");
        }

        var endpoint = $"{_settings.BaseUrl.TrimEnd('/')}/chat/completions";
        var json = JsonSerializer.Serialize(request);
        var maxRetries = Math.Max(0, _settings.MaxRetries);
        var totalAttempts = maxRetries + 1;

        for (var attempt = 1; attempt <= totalAttempts; attempt++)
        {
            cancellationToken.ThrowIfCancellationRequested();

            var sw = Stopwatch.StartNew();
            using var attemptTimeoutCts = CreateAttemptTimeoutCts(cancellationToken);

            try
            {
                using var httpRequest = new HttpRequestMessage(HttpMethod.Post, endpoint);
                httpRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _settings.ApiKey);
                httpRequest.Content = new StringContent(json, Encoding.UTF8, "application/json");

                using var response = await _httpClient.SendAsync(
                    httpRequest,
                    HttpCompletionOption.ResponseHeadersRead,
                    attemptTimeoutCts.Token);

                var responseBody = await response.Content.ReadAsStringAsync(attemptTimeoutCts.Token);
                sw.Stop();

                if (response.IsSuccessStatusCode)
                {
                    var chatResponse = ParseSuccessfulResponse(responseBody);

                    _logger.LogInformation(
                        "Groq completion succeeded for model {Model} in {ElapsedMs}ms (attempt {Attempt}/{MaxAttempts}, promptTokens={PromptTokens}, completionTokens={CompletionTokens})",
                        request.Model,
                        sw.ElapsedMilliseconds,
                        attempt,
                        totalAttempts,
                        chatResponse.Usage?.PromptTokens,
                        chatResponse.Usage?.CompletionTokens);

                    return chatResponse;
                }

                var statusCode = (int)response.StatusCode;
                var safeBody = SanitizeResponseBody(responseBody);

                if (response.StatusCode == HttpStatusCode.TooManyRequests)
                {
                    var retryDelay = ComputeRateLimitDelay(response, attempt);

                    _logger.LogWarning(
                        "Groq rate limit (HTTP 429) for model {Model} on attempt {Attempt}/{MaxAttempts}. RetryAfterPresent={HasRetryAfter}, DelayMs={DelayMs}. Details: {Details}",
                        request.Model,
                        attempt,
                        totalAttempts,
                        response.Headers.RetryAfter is not null,
                        (int)retryDelay.TotalMilliseconds,
                        safeBody);

                    if (attempt < totalAttempts)
                    {
                        await _delayAsync(retryDelay, cancellationToken);
                        continue;
                    }

                    throw new GroqServiceException(
                        statusCode,
                        isRateLimited: true,
                        isTransient: true,
                        RateLimitedUserMessage,
                        $"Groq returned HTTP 429 (TooManyRequests) after {totalAttempts} attempts. {safeBody}");
                }

                if (IsTransientStatusCode(response.StatusCode))
                {
                    var retryDelay = ComputeExponentialBackoff(attempt);

                    _logger.LogWarning(
                        "Groq transient HTTP {StatusCode} for model {Model} on attempt {Attempt}/{MaxAttempts} after {ElapsedMs}ms. DelayMs={DelayMs}. Details: {Details}",
                        statusCode,
                        request.Model,
                        attempt,
                        totalAttempts,
                        sw.ElapsedMilliseconds,
                        (int)retryDelay.TotalMilliseconds,
                        safeBody);

                    if (attempt < totalAttempts)
                    {
                        await _delayAsync(retryDelay, cancellationToken);
                        continue;
                    }

                    throw new GroqServiceException(
                        statusCode,
                        isRateLimited: false,
                        isTransient: true,
                        ServiceUnavailableUserMessage,
                        $"Groq returned HTTP {statusCode} ({response.StatusCode}) after {totalAttempts} attempts. {safeBody}");
                }

                _logger.LogError(
                    "Groq non-transient error HTTP {StatusCode} for model {Model} after {ElapsedMs}ms. Details: {Details}",
                    statusCode,
                    request.Model,
                    sw.ElapsedMilliseconds,
                    safeBody);

                throw new GroqServiceException(
                    statusCode,
                    isRateLimited: false,
                    isTransient: false,
                    GeneralFailureUserMessage,
                    $"Groq returned HTTP {statusCode} ({response.StatusCode}). {safeBody}");
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (OperationCanceledException ex)
            {
                sw.Stop();
                var retryDelay = ComputeExponentialBackoff(attempt);

                _logger.LogWarning(
                    ex,
                    "Groq request timed out for model {Model} on attempt {Attempt}/{MaxAttempts} after {ElapsedMs}ms",
                    request.Model,
                    attempt,
                    totalAttempts,
                    sw.ElapsedMilliseconds);

                if (attempt < totalAttempts)
                {
                    await _delayAsync(retryDelay, cancellationToken);
                    continue;
                }

                throw new GroqServiceException(
                    StatusCodes.Status504GatewayTimeout,
                    isRateLimited: false,
                    isTransient: true,
                    ServiceUnavailableUserMessage,
                    $"Groq request timed out after {totalAttempts} attempts.",
                    ex);
            }
            catch (HttpRequestException ex)
            {
                sw.Stop();
                var retryDelay = ComputeExponentialBackoff(attempt);

                _logger.LogWarning(
                    ex,
                    "Groq transport error for model {Model} on attempt {Attempt}/{MaxAttempts} after {ElapsedMs}ms",
                    request.Model,
                    attempt,
                    totalAttempts,
                    sw.ElapsedMilliseconds);

                if (attempt < totalAttempts)
                {
                    await _delayAsync(retryDelay, cancellationToken);
                    continue;
                }

                throw new GroqServiceException(
                    (int)(ex.StatusCode ?? HttpStatusCode.ServiceUnavailable),
                    isRateLimited: ex.StatusCode == HttpStatusCode.TooManyRequests,
                    isTransient: true,
                    ServiceUnavailableUserMessage,
                    $"Groq transport failure after {totalAttempts} attempts: {SanitizeText(ex.Message)}",
                    ex);
            }
        }

        throw new GroqServiceException(
            StatusCodes.Status503ServiceUnavailable,
            isRateLimited: false,
            isTransient: true,
            ServiceUnavailableUserMessage,
            "Groq request failed after exhausting retry attempts.");
    }

    private CancellationTokenSource CreateAttemptTimeoutCts(CancellationToken callerToken)
    {
        var timeoutSeconds = Math.Max(1, _settings.RequestTimeoutSeconds);
        var cts = CancellationTokenSource.CreateLinkedTokenSource(callerToken);
        cts.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));
        return cts;
    }

    private GroqChatResponseDto ParseSuccessfulResponse(string responseBody)
    {
        if (string.IsNullOrWhiteSpace(responseBody))
        {
            throw new GroqServiceException(
                StatusCodes.Status502BadGateway,
                isRateLimited: false,
                isTransient: true,
                ServiceUnavailableUserMessage,
                "Groq returned an empty response.");
        }

        GroqChatResponseDto? chatResponse;
        try
        {
            chatResponse = JsonSerializer.Deserialize<GroqChatResponseDto>(responseBody);
        }
        catch (JsonException ex)
        {
            throw new GroqServiceException(
                StatusCodes.Status502BadGateway,
                isRateLimited: false,
                isTransient: false,
                GeneralFailureUserMessage,
                "Failed to deserialize Groq response JSON.",
                ex);
        }

        if (chatResponse is null || chatResponse.Choices is null || chatResponse.Choices.Count == 0)
        {
            throw new GroqServiceException(
                StatusCodes.Status502BadGateway,
                isRateLimited: false,
                isTransient: false,
                GeneralFailureUserMessage,
                "Groq returned a response without any chat completion choices.");
        }

        return chatResponse;
    }

    private TimeSpan ComputeRateLimitDelay(HttpResponseMessage response, int attempt)
    {
        var maxRetryAfter = TimeSpan.FromSeconds(Math.Max(1, _settings.MaxRetryAfterSeconds));
        var retryAfter = response.Headers.RetryAfter;

        if (retryAfter is not null)
        {
            TimeSpan? parsedDelay = null;

            if (retryAfter.Delta.HasValue)
            {
                parsedDelay = retryAfter.Delta.Value;
            }
            else if (retryAfter.Date.HasValue)
            {
                parsedDelay = retryAfter.Date.Value - _timeProvider.GetUtcNow();
            }

            if (parsedDelay.HasValue)
            {
                if (parsedDelay.Value <= TimeSpan.Zero)
                {
                    return TimeSpan.FromMilliseconds(100);
                }

                return parsedDelay.Value > maxRetryAfter ? maxRetryAfter : parsedDelay.Value;
            }
        }

        return ComputeExponentialBackoff(attempt);
    }

    private TimeSpan ComputeExponentialBackoff(int attempt)
    {
        var initialMs = Math.Max(50, _settings.InitialRetryDelayMs);
        var maxMs = Math.Max(initialMs, _settings.MaxRetryDelayMs);

        var exponent = Math.Clamp(attempt - 1, 0, 10);
        var baseDelayMs = Math.Min(maxMs, initialMs * Math.Pow(2, exponent));
        var jitterMs = Random.Shared.Next(0, Math.Max(1, (int)(baseDelayMs * 0.25)));
        var totalMs = Math.Min(maxMs, baseDelayMs + jitterMs);

        return TimeSpan.FromMilliseconds(totalMs);
    }

    private static bool IsTransientStatusCode(HttpStatusCode statusCode) =>
        statusCode is HttpStatusCode.RequestTimeout
            or HttpStatusCode.BadGateway
            or HttpStatusCode.ServiceUnavailable
            or HttpStatusCode.GatewayTimeout;

    private string SanitizeResponseBody(string? responseBody)
    {
        if (string.IsNullOrWhiteSpace(responseBody))
        {
            return string.Empty;
        }

        var sanitized = SanitizeText(responseBody);
        return sanitized.Length > 2048 ? $"{sanitized[..2048]}…" : sanitized;
    }

    private string SanitizeText(string text)
    {
        return string.IsNullOrEmpty(_settings.ApiKey)
            ? text
            : text.Replace(_settings.ApiKey, "[REDACTED]", StringComparison.Ordinal);
    }
}
