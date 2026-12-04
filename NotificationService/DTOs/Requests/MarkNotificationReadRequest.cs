using System.ComponentModel.DataAnnotations;

namespace NotificationService.DTOs.Requests;

public class MarkNotificationReadRequest
{
    [Required(ErrorMessage = "NotificationId is required.")]
    public Guid NotificationId { get; set; }
}
