using NotificationService.Models.Enums;

namespace NotificationService.DTOs.Responses;

public class NotificationPreferencesResponse
{
    public Guid UserId { get; set; }

    public List<ChannelPreferenceDto> Channels { get; set; } = new();
}

public class ChannelPreferenceDto
{
    public NotificationChannel Channel { get; set; }

    public bool Enabled { get; set; }

    public DateTime UpdatedAt { get; set; }
}
