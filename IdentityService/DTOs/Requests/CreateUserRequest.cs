using System.ComponentModel.DataAnnotations;
using IdentityService.Models.Enums;

namespace IdentityService.DTOs.Requests;

public class CreateUserRequest : IValidatableObject
{
    public DriverProfileRequest? DriverProfile { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Role != Role.Driver && (string.IsNullOrEmpty(Password) || Password.Length < 8 || Password.Length > 100))
            yield return new ValidationResult("Password must be between 8 and 100 characters.", [nameof(Password)]);
        if (DriverProfile is not null && Role != Role.Driver)
            yield return new ValidationResult("Driver profile details are only valid for Driver accounts.", [nameof(DriverProfile)]);
    }
    [Required(ErrorMessage = "First name is required.")]
    [StringLength(100, ErrorMessage = "First name cannot exceed 100 characters.")]
    public string FirstName { get; set; } = string.Empty;

    [Required(ErrorMessage = "Last name is required.")]
    [StringLength(100, ErrorMessage = "Last name cannot exceed 100 characters.")]
    public string LastName { get; set; } = string.Empty;

    [Required(ErrorMessage = "Email is required.")]
    [EmailAddress(ErrorMessage = "Invalid email address format.")]
    [StringLength(255, ErrorMessage = "Email cannot exceed 255 characters.")]
    public string Email { get; set; } = string.Empty;

    [Required(ErrorMessage = "Phone number is required.")]
    [Phone(ErrorMessage = "Invalid phone number format.")]
    [StringLength(20, ErrorMessage = "Phone number cannot exceed 20 characters.")]
    public string PhoneNumber { get; set; } = string.Empty;

    public string Password { get; set; } = string.Empty;

    [Required(ErrorMessage = "Role is required.")]
    [EnumDataType(typeof(Role), ErrorMessage = "Invalid role.")]
    public Role Role { get; set; }

    [StringLength(500, ErrorMessage = "Address cannot exceed 500 characters.")]
    public string? Address { get; set; }
}
