using System.ComponentModel.DataAnnotations;

namespace TicketManagementService.DTOs.Requests;

public class ReopenTicketRequest
{
    [Required(ErrorMessage = "Reason is required to reopen a ticket.")]
    [StringLength(2000, ErrorMessage = "Reason cannot exceed 2000 characters.")]
    public string Reason { get; set; } = string.Empty;
}
