using System.ComponentModel.DataAnnotations;
using NotificationService.Models.Enums;

namespace NotificationService.DTOs.Requests;

public class UpdatePreferencesRequest : IValidatableObject
{
    [Required(ErrorMessage = "At least one channel preference is required.")]
    [MinLength(1, ErrorMessage = "At least one channel preference is required.")]
    public List<ChannelPreferenceItem> Channels { get; set; } = new();

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        var seen = new HashSet<NotificationChannel>();
        foreach (var item in Channels)
        {
            if (!seen.Add(item.Channel))
            {
                yield return new ValidationResult(
                    $"Duplicate channel '{item.Channel}' in preferences.",
                    new[] { nameof(Channels) });
            }
        }
    }
}

public class ChannelPreferenceItem
{
    [Required(ErrorMessage = "Channel is required.")]
    public NotificationChannel Channel { get; set; }

    public bool Enabled { get; set; }
}
