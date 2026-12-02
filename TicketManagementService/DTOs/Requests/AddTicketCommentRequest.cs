using System.ComponentModel.DataAnnotations;

namespace TicketManagementService.DTOs.Requests;

public class AddTicketCommentRequest
{
    [Required(ErrorMessage = "Comment is required.")]
    [StringLength(4000, ErrorMessage = "Comment cannot exceed 4000 characters.")]
    public string Comment { get; set; } = string.Empty;
}
