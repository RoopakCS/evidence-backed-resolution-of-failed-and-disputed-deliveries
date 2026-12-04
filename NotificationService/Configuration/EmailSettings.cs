namespace NotificationService.Configuration;

public sealed class EmailSettings
{
    public bool DeliveryEnabled { get; set; }
    public int MaxAttempts { get; set; } = 5;
    public int RetryBaseSeconds { get; set; } = 30;
    public string? ConfigurationError => string.IsNullOrWhiteSpace(SmtpHost) || string.IsNullOrWhiteSpace(FromEmail)
        || SmtpPort < 1 || SmtpPort > 65535 ? "SMTP host, valid port and sender email are required." : null;
    public const string SectionName = "Email";

    public string Provider { get; set; } = "Smtp";

    public string SmtpHost { get; set; } = string.Empty;

    public int SmtpPort { get; set; } = 587;

    public string Username { get; set; } = string.Empty;

    public string Password { get; set; } = string.Empty;

    public string FromEmail { get; set; } = string.Empty;

    public string FromName { get; set; } = "Docket Notifications";

    public bool EnableSsl { get; set; } = true;

    public int TimeoutSeconds { get; set; } = 15;
}
