using System.ComponentModel.DataAnnotations;

namespace ShipmentManagementService.DTOs.Requests;

public class CreateInstructionPhotoUploadUrlRequest
{
    [Required]
    [StringLength(255)]
    public string FileName { get; set; } = string.Empty;

    [Required]
    [StringLength(100)]
    public string MediaType { get; set; } = string.Empty;
}
