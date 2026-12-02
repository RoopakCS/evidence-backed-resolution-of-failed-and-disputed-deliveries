using System.Diagnostics;
using System.Text.Json;

namespace ChatbotService.Tools;

public class ToolExecutor
{
    private readonly ToolRegistry _toolRegistry;
    private readonly ILogger<ToolExecutor> _logger;

    public ToolExecutor(
        ToolRegistry toolRegistry,
        ILogger<ToolExecutor> logger)
    {
        _toolRegistry = toolRegistry;
        _logger = logger;
    }

    public async Task<string> ExecuteAsync(
        string toolName,
        JsonElement arguments,
        Guid authenticatedUserId,
        string accessToken,
        CancellationToken cancellationToken = default)
    {
        var tool = _toolRegistry.GetTool(toolName);

        if (tool is null)
        {
            _logger.LogWarning(
                "Attempted to invoke unregistered tool {ToolName} for customer {CustomerId}",
                toolName,
                authenticatedUserId);

            throw new InvalidOperationException(
                $"Tool '{toolName}' is not registered.");
        }

        var sw = Stopwatch.StartNew();
        _logger.LogInformation(
            "Executing tool {ToolName} for customer {CustomerId} utc={Utc}",
            tool.Name,
            authenticatedUserId, DateTimeOffset.UtcNow);

        try
        {
            var result = await tool.ExecuteAsync(
                arguments,
                authenticatedUserId,
                accessToken,
                cancellationToken);

            sw.Stop();
            _logger.LogInformation(
                "Tool {ToolName} completed for customer {CustomerId} in {ElapsedMs}ms utc={Utc}",
                tool.Name,
                authenticatedUserId,
                sw.ElapsedMilliseconds, DateTimeOffset.UtcNow);

            return result;
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            sw.Stop();
            _logger.LogDebug(
                "Tool {ToolName} cancelled for customer {CustomerId} after {ElapsedMs}ms",
                tool.Name,
                authenticatedUserId,
                sw.ElapsedMilliseconds);
            throw;
        }
        catch (Exception ex)
        {
            sw.Stop();
            _logger.LogError(
                ex,
                "Tool {ToolName} threw unhandled exception for customer {CustomerId} after {ElapsedMs}ms",
                tool.Name,
                authenticatedUserId,
                sw.ElapsedMilliseconds);
            throw;
        }
    }
}
