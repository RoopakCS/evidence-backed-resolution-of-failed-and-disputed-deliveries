namespace NotificationService.Models;

public sealed class EmailTemplate
{
    public required string Subject { get; init; }

    public required string HtmlBody { get; init; }

    public required string PlainTextBody { get; init; }
}
