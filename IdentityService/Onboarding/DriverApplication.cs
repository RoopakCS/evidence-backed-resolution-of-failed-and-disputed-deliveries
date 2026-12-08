using System.ComponentModel.DataAnnotations;
namespace IdentityService.Onboarding;
public sealed class DriverApplication
{
    public Guid Id { get; set; } = Guid.NewGuid();
    [MaxLength(100)] public string FirstName { get; set; } = "";
    [MaxLength(100)] public string LastName { get; set; } = "";
    [MaxLength(255)] public string Email { get; set; } = "";
    [MaxLength(20)] public string PhoneNumber { get; set; } = "";
    [MaxLength(500)] public string Address { get; set; } = "";
    [MaxLength(50)] public string LicenseNumber { get; set; } = "";
    [MaxLength(50)] public string VehicleType { get; set; } = "";
    [MaxLength(50)] public string VehicleRegistrationNumber { get; set; } = "";
    [MaxLength(64)] public string TrackingHash { get; set; } = "";
    [MaxLength(20)] public string Status { get; set; } = "Pending";
    [MaxLength(500)] public string LicenceObjectKey { get; set; } = "";
    [MaxLength(500)] public string AadhaarObjectKey { get; set; } = "";
    [MaxLength(50)] public string LicenceMediaType { get; set; } = "";
    [MaxLength(50)] public string AadhaarMediaType { get; set; } = "";
    [MaxLength(2000)] public string? RejectionReason { get; set; }
    public DateTime SubmittedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DecidedAt { get; set; }
    public Guid? DecidedBy { get; set; }
    public Guid? DriverUserId { get; set; }
}
public sealed class DriverApplicationRequest
{
    [Required, StringLength(100)] public string FirstName { get; set; } = "";
    [Required, StringLength(100)] public string LastName { get; set; } = "";
    [Required, EmailAddress, StringLength(255)] public string Email { get; set; } = "";
    [Required, Phone, StringLength(20)] public string PhoneNumber { get; set; } = "";
    [Required, StringLength(500)] public string Address { get; set; } = "";
    [Required, StringLength(50)] public string LicenseNumber { get; set; } = "";
    [Required, StringLength(50)] public string VehicleType { get; set; } = "";
    [Required, StringLength(50)] public string VehicleRegistrationNumber { get; set; } = "";
    [Required] public IFormFile Licence { get; set; } = null!;
    [Required] public IFormFile Aadhaar { get; set; } = null!;
}
public sealed record DriverApplicationDecision(bool Approve, string? RejectionReason, bool LicenceVerified, bool AadhaarVerified);
