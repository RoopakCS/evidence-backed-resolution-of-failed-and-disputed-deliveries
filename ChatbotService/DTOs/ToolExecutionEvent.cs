namespace ChatbotService.DTOs;

public sealed record ToolExecutionEvent(
    string EventType,
    string ToolName,
    string? Message = null,
    int? RoundId = null,
    int? Sequence = null);
