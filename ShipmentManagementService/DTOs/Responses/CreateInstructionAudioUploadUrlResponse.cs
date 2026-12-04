namespace ShipmentManagementService.DTOs.Responses;

public class CreateInstructionAudioUploadUrlResponse
{
    public string UploadUrl { get; set; } = string.Empty;
    public string HttpMethod { get; set; } = "POST";
    public Dictionary<string, string> FormFields { get; set; } = [];
    public DateTime ExpiresAt { get; set; }
    public string AudioUrl { get; set; } = string.Empty;
}
