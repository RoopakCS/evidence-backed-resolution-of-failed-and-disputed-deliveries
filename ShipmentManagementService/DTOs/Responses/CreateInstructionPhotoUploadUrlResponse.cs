namespace ShipmentManagementService.DTOs.Responses;

public class CreateInstructionPhotoUploadUrlResponse
{
    public string UploadUrl { get; set; } = string.Empty;

    public string HttpMethod { get; set; } = "POST";

    public Dictionary<string, string> FormFields { get; set; } = new();

    public DateTime ExpiresAt { get; set; }

    public string PhotoUrl { get; set; } = string.Empty;
}
