using System.ComponentModel.DataAnnotations;

namespace IdentityService.DTOs.Requests;

public class UpdateUserStatusRequest
{
    [Required(ErrorMessage = "IsActive status is required.")]
    public bool IsActive { get; set; }
}
