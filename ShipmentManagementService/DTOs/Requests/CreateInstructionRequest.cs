using System.ComponentModel.DataAnnotations;
using ShipmentManagementService.Models.Enums;

namespace ShipmentManagementService.DTOs.Requests;

public class CreateInstructionRequest : IValidatableObject
{
    public InstructionType InstructionType { get; set; } = InstructionType.DeliveryLocation;

    [StringLength(100, ErrorMessage = "Drop-off place cannot exceed 100 characters.")]
    public string? DropOffPlace { get; set; }

    [StringLength(50, ErrorMessage = "Gate or access code cannot exceed 50 characters.")]
    public string? GateOrAccessCode { get; set; }

    [StringLength(30, ErrorMessage = "Floor cannot exceed 30 characters.")]
    public string? Floor { get; set; }

    [StringLength(30, ErrorMessage = "Door cannot exceed 30 characters.")]
    public string? Door { get; set; }

    [StringLength(500, ErrorMessage = "Instruction text cannot exceed 500 characters.")]
    public string? InstructionText { get; set; }

    [Url(ErrorMessage = "Photo URL must be a valid URL.")]
    [StringLength(2048, ErrorMessage = "Photo URL cannot exceed 2048 characters.")]
    public string? PhotoUrl { get; set; }

    [Url]
    [StringLength(2048)]
    public string? AudioUrl { get; set; }

    [Url]
    [StringLength(2048)]
    public string? VideoUrl { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (string.IsNullOrWhiteSpace(DropOffPlace) && string.IsNullOrWhiteSpace(InstructionText)
            && string.IsNullOrWhiteSpace(PhotoUrl) && string.IsNullOrWhiteSpace(AudioUrl) && string.IsNullOrWhiteSpace(VideoUrl))
        {
            yield return new ValidationResult(
                "Provide instruction text, a drop-off place, or photo, audio, or video media.",
                new[] { nameof(DropOffPlace), nameof(InstructionText), nameof(PhotoUrl), nameof(AudioUrl), nameof(VideoUrl) });
        }
    }
}
