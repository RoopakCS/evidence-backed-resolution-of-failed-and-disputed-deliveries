namespace ChatbotService.DTOs;

public sealed record ToolExecutionEvent(
    string EventType,
    string ToolName,
    string? Message = null);
