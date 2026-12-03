namespace ShipmentManagementService.Configuration;

public sealed class InstructionPhotoStorageSettings
{
    public const string SectionName = "InstructionPhotoStorage";

    public string CloudName { get; set; } = string.Empty;

    public string ApiKey { get; set; } = string.Empty;

    public string ApiSecret { get; set; } = string.Empty;

    public string Folder { get; set; } = "docket/instructions";

    public int UploadUrlExpiryMinutes { get; set; } = 15;
}
