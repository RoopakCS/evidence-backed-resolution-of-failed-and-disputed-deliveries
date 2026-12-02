using System.Net.Http.Headers;
using System.Net;
using System.Text;
using System.Text.Json;
using ChatbotService.DTOs.Groq;
using ChatbotService.Exceptions;

namespace ChatbotService.AI;

public partial class GroqClient
{
    public async Task<GroqChatResponseDto> GetStreamingCompletionAsync(GroqChatRequestDto request,
        Func<string, Task> onText, CancellationToken cancellationToken = default)
    {
        var timing = System.Diagnostics.Stopwatch.StartNew();
        _logger.LogInformation("Chat timing: groq_request_started utc={Utc}", DateTimeOffset.UtcNow);
        request.Stream = true;
        for (var attempt = 1; ; attempt++)
        {
        using var timeout = CreateAttemptTimeoutCts(cancellationToken);
        using var message = new HttpRequestMessage(HttpMethod.Post, $"{_settings.BaseUrl.TrimEnd('/')}/chat/completions");
        message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _settings.ApiKey);
        message.Content = new StringContent(JsonSerializer.Serialize(request), Encoding.UTF8, "application/json");
        // Only rejected HTTP requests are retried; never replay an accepted stream.
        using var response = await _httpClient.SendAsync(message, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        _logger.LogInformation("Chat timing: groq_headers status={Status} attempt={Attempt} elapsedMs={ElapsedMs}", (int)response.StatusCode, attempt, timing.Elapsed.TotalMilliseconds);
        if (!response.IsSuccessStatusCode)
        {
            var limited = response.StatusCode == HttpStatusCode.TooManyRequests;
            var dailyQuota = false;
            if (limited)
            {
                try
                {
                    using var failureBody = JsonDocument.Parse(await response.Content.ReadAsStringAsync(timeout.Token));
                    dailyQuota = failureBody.RootElement.TryGetProperty("error", out var providerError) && IsDailyQuotaError(providerError);
                }
                catch (JsonException) { /* Preserve HTTP 429 handling for non-JSON error responses. */ }
            }
            var transient = limited || IsTransientStatusCode(response.StatusCode);
            if (transient && !dailyQuota && attempt <= Math.Max(0, _settings.MaxRetries))
            {
                var delay = limited ? ComputeRateLimitDelay(response, attempt) : ComputeExponentialBackoff(attempt);
                _logger.LogWarning("Groq streaming request rejected with HTTP {StatusCode}; retry {Attempt} after {DelayMs}ms before reading any deltas", (int)response.StatusCode, attempt, delay.TotalMilliseconds);
                response.Dispose();
                await _delayAsync(delay, cancellationToken);
                continue;
            }
            throw new GroqServiceException((int)response.StatusCode, limited, transient,
                dailyQuota ? DailyQuotaUserMessage : limited ? RateLimitedUserMessage : transient ? ServiceUnavailableUserMessage : GeneralFailureUserMessage,
                $"Groq streaming request returned HTTP {(int)response.StatusCode} after {attempt} attempt(s). DailyQuota={dailyQuota}.");
        }
        using var reader = new StreamReader(await response.Content.ReadAsStreamAsync(timeout.Token));
        var content = new StringBuilder();
        var calls = new SortedDictionary<int, GroqToolCallDto>();
        string? finish = null;
        var data = new List<string>();
        var done = false;
        GroqServiceException Reject(string reason)
        {
            _logger.LogWarning("Groq stream rejected: reason={Reason} finish={Finish} done={Done} contentChars={ContentChars} toolCalls={ToolCalls} maxTokens={MaxTokens} elapsedMs={ElapsedMs}",
                reason, finish, done, content.Length, calls.Count, request.MaxCompletionTokens, timing.Elapsed.TotalMilliseconds);
            return StreamFailure(reason);
        }
        try
        {
            while (await reader.ReadLineAsync(timeout.Token) is { } line)
            {
                if (line.StartsWith("data:", StringComparison.Ordinal)) data.Add(line[5..].TrimStart());
                if (line.Length != 0 || data.Count == 0) continue;
                var payload = string.Join("\n", data);
                data.Clear();
                if (payload == "[DONE]") { done = true; break; }
                using var json = JsonDocument.Parse(payload);
                if (json.RootElement.TryGetProperty("error", out var error) && error.ValueKind != JsonValueKind.Null)
                {
                    // Do not log provider message/failed_generation: these may contain customer data.
                    var code = SafeProviderErrorField(error, "code");
                    var type = SafeProviderErrorField(error, "type");
                    _logger.LogWarning("Groq provider stream error: code={ProviderCode} type={ProviderType} toolsOffered={ToolsOffered} model={Model}",
                        code, type, request.Tools?.Count ?? 0, request.Model);
                    var failure = Reject($"provider_stream_error:{code}:{type}");
                    if (code == "rate_limit_exceeded")
                        throw new GroqServiceException(429, true, true, IsDailyQuotaError(error) ? DailyQuotaUserMessage : RateLimitedUserMessage, failure.Message);
                    throw failure;
                }
                foreach (var choice in json.RootElement.GetProperty("choices").EnumerateArray())
                {
                    if (choice.GetProperty("index").GetInt32() != 0) continue;
                    if (choice.TryGetProperty("finish_reason", out var reason) && reason.ValueKind == JsonValueKind.String)
                        finish = reason.GetString();
                    if (!choice.TryGetProperty("delta", out var delta) || delta.ValueKind == JsonValueKind.Null) continue;
                    if (delta.TryGetProperty("content", out var text) && text.ValueKind == JsonValueKind.String)
                    {
                        var chunk = text.GetString()!;
                        if (content.Length == 0 && chunk.Length > 0)
                            _logger.LogInformation("Chat timing: groq_first_content elapsedMs={ElapsedMs}", timing.Elapsed.TotalMilliseconds);
                        content.Append(chunk);
                        if (chunk.Length > 0) await onText(chunk);
                    }
                    if (!delta.TryGetProperty("tool_calls", out var tools) || tools.ValueKind == JsonValueKind.Null) continue;
                    foreach (var tool in tools.EnumerateArray())
                    {
                        var index = tool.GetProperty("index").GetInt32();
                        if (index < 0) throw Reject("invalid_tool_index");
                        if (!calls.TryGetValue(index, out var call))
                        {
                            if (calls.Count == 0) _logger.LogInformation("Chat timing: groq_first_tool_call elapsedMs={ElapsedMs}", timing.Elapsed.TotalMilliseconds);
                            calls[index] = call = new GroqToolCallDto { Type = "function" };
                        }
                        if (tool.TryGetProperty("id", out var id)) call.Id += id.GetString();
                        if (tool.TryGetProperty("function", out var function) && function.ValueKind != JsonValueKind.Null)
                        {
                            if (function.TryGetProperty("name", out var name)) call.Function.Name += name.GetString();
                            if (function.TryGetProperty("arguments", out var args)) call.Function.Arguments += args.GetString();
                        }
                    }
                }
            }
            // A literal completion marker at EOF is sufficient even without its final blank line.
            if (!done && string.Join("\n", data) == "[DONE]") done = true;
            if (!done) throw Reject("missing_done");
            if (finish == "length") throw Reject("token_limit");
            if (finish is not ("stop" or "tool_calls")) throw Reject("unsupported_finish_reason");
            if (finish == "stop" && calls.Count > 0) throw Reject("unexpected_tool_calls");
            if (finish == "stop" && string.IsNullOrWhiteSpace(content.ToString())) throw Reject("empty_answer");
            if (finish == "tool_calls" && calls.Count == 0) throw Reject("missing_tool_calls");
            foreach (var call in calls.Values)
            {
                if (string.IsNullOrWhiteSpace(call.Id) || string.IsNullOrWhiteSpace(call.Function.Name)) throw Reject("incomplete_tool_call");
                using var args = JsonDocument.Parse(call.Function.Arguments);
                if (args.RootElement.ValueKind != JsonValueKind.Object) throw Reject("invalid_tool_arguments");
            }
            if (calls.Values.Select(call => call.Id).Distinct().Count() != calls.Count) throw Reject("duplicate_tool_ids");
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException or KeyNotFoundException)
        { throw Reject(ex is JsonException ? "invalid_json" : "invalid_payload_shape"); }
        return new GroqChatResponseDto { Choices = [new GroqChoiceDto { FinishReason = finish,
            Message = new GroqAssistantMessageDto { Role = "assistant", Content = content.ToString(), ToolCalls = calls.Count > 0 ? calls.Values.ToList() : null } }] };
        }
    }

    private static GroqServiceException StreamFailure(string reason) => new(502, false, false,
        reason == "token_limit"
            ? "The assistant reached its response limit before finishing. Please reload the conversation before trying again."
            : "The assistant response could not be completed. Please reload the conversation before trying again.",
        $"Invalid or incomplete Groq stream ({reason}).");

    private static string SafeProviderErrorField(JsonElement error, string name)
    {
        if (error.ValueKind != JsonValueKind.Object || !error.TryGetProperty(name, out var field)
            || field.ValueKind != JsonValueKind.String) return "unspecified";
        var value = field.GetString()!;
        return value.Length is > 0 and <= 64 && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-')
            ? value : "unspecified";
    }

    private const string DailyQuotaUserMessage =
        "The assistant has reached its daily usage allowance. Please try again later.";

    private static bool IsDailyQuotaError(JsonElement error) =>
        error.ValueKind == JsonValueKind.Object && error.TryGetProperty("message", out var message)
        && message.ValueKind == JsonValueKind.String && message.GetString() is { } text
        && (text.Contains("tokens per day", StringComparison.OrdinalIgnoreCase)
            || text.Contains("requests per day", StringComparison.OrdinalIgnoreCase));
}
