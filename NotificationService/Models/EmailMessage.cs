namespace NotificationService.Models;

public sealed class EmailMessage
{
    public required string ToEmail { get; init; }

    public string? ToName { get; init; }

    public required string Subject { get; init; }

    public required string HtmlBody { get; init; }

    public required string PlainTextBody { get; init; }
}

public sealed class EmailSendResult
{
    public bool Success { get; init; }

    public string? ProviderMessageId { get; init; }

    public string? ErrorMessage { get; init; }

    public bool IsTransient { get; init; }

    public static EmailSendResult Succeeded(string? providerMessageId) => new()
    {
        Success = true,
        ProviderMessageId = providerMessageId
    };

    public static EmailSendResult Failed(string errorMessage, bool isTransient) => new()
    {
        Success = false,
        ErrorMessage = errorMessage,
        IsTransient = isTransient
    };
}
