using IdentityService.Models;
using IdentityService.Models.Enums;

namespace IdentityService.Repositories.Interfaces;

public interface IDriverProfileRepository
{
    Task<DriverProfile?> GetByUserIdAsync(Guid userId);

    Task<IReadOnlyList<DriverProfile>> GetAllAsync(
        DriverVerificationStatus? verificationStatus = null,
        DriverAvailabilityStatus? availabilityStatus = null);

    Task<bool> ExistsByLicenseNumberAsync(string licenseNumber, Guid? excludeUserId = null);

    Task<DriverProfile> AddAsync(DriverProfile driverProfile);

    Task UpdateAsync(DriverProfile driverProfile);
}
