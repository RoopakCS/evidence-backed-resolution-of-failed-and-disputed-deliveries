namespace DeliveryAttemptService.Configuration;

public sealed class EvidenceStorageSettings
{
    public const string SectionName = "EvidenceStorage";

    public string CloudName { get; set; } = string.Empty;

    public string ApiKey { get; set; } = string.Empty;

    public string ApiSecret { get; set; } = string.Empty;

    public string Folder { get; set; } = "docket/evidence";

    public int UploadUrlExpiryMinutes { get; set; } = 15;

    public int DownloadUrlExpiryMinutes { get; set; } = 15;
}
