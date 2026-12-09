using IdentityService.DTOs.Requests;
using IdentityService.DTOs.Responses;
using IdentityService.Exceptions;
using IdentityService.Models;
using IdentityService.Models.Enums;
using IdentityService.Repositories.Interfaces;
using IdentityService.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;

namespace IdentityService.Services.Implementations;

public class UserService : IUserService
{
    private readonly DriverAccountService _accounts;
    private readonly IUserRepository _userRepository;
    private readonly IRefreshTokenRepository _refreshTokenRepository;
    private readonly IDriverProfileRepository _driverProfiles;

    public UserService(
        DriverAccountService accounts,
        IUserRepository userRepository,
        IRefreshTokenRepository refreshTokenRepository,
        IDriverProfileRepository driverProfiles)
    {
        _accounts = accounts;
        _userRepository = userRepository;
        _refreshTokenRepository = refreshTokenRepository;
        _driverProfiles = driverProfiles;
    }

    public async Task<UserResponse> GetProfileAsync(Guid userId)
    {
        var user = await _userRepository.GetByIdAsync(userId)
            ?? throw new ServiceException(
                StatusCodes.Status404NotFound,
                "User not found.");

        return MapToUserResponse(user);
    }

    public async Task<UserResponse> UpdateProfileAsync(Guid userId, UpdateProfileRequest request)
    {
        var user = await _userRepository.GetByIdAsync(userId)
            ?? throw new ServiceException(
                StatusCodes.Status404NotFound,
                "User not found.");

        var normalizedPhone = request.PhoneNumber.Trim();

        if (!string.Equals(user.PhoneNumber, normalizedPhone, StringComparison.Ordinal))
        {
            if (await _userRepository.ExistsByPhoneNumberAsync(normalizedPhone))
            {
                throw new ServiceException(
                    StatusCodes.Status409Conflict,
                    "This phone number is already in use by another account.");
            }
        }

        user.FirstName = request.FirstName.Trim();
        user.LastName = request.LastName.Trim();
        user.PhoneNumber = normalizedPhone;
        user.Address = string.IsNullOrWhiteSpace(request.Address)
            ? null
            : request.Address.Trim();

        try { await _userRepository.UpdateAsync(user); }
        catch (DbUpdateConcurrencyException)
        {
            throw new ServiceException(409, "Your profile changed while saving. Reload it and try again.");
        }

        return MapToUserResponse(user);
    }

    public async Task<IReadOnlyList<UserResponse>> GetUsersAsync(
        Role? role = null,
        bool? isActive = null,
        string? search = null)
    {
        var users = await _userRepository.GetAllAsync(role, isActive, search);
        return users.Select(MapToUserResponse).ToList();
    }

    public async Task<UserResponse> CreateUserAsync(CreateUserRequest request)
    {
        if (request.DriverProfile is not null && request.Role != Role.Driver)
            throw new ServiceException(400, "Driver profile details are only valid for Driver accounts.");
        if (request.DriverProfile is not null &&
            await _driverProfiles.ExistsByLicenseNumberAsync(request.DriverProfile.LicenseNumber.Trim()))
            throw new ServiceException(409, "A driver profile with this license number already exists.");
        if (request.Role == Role.Driver) throw new ServiceException(409, "Driver accounts are created only by approving a driver application.");
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var normalizedPhone = request.PhoneNumber.Trim();

        if (await _userRepository.ExistsByEmailAsync(normalizedEmail))
        {
            throw new ServiceException(
                StatusCodes.Status409Conflict,
                "An account with this email already exists.");
        }

        if (await _userRepository.ExistsByPhoneNumberAsync(normalizedPhone))
        {
            throw new ServiceException(
                StatusCodes.Status409Conflict,
                "An account with this phone number already exists.");
        }

        var now = DateTime.UtcNow;

        var user = new User
        {
            FirstName = request.FirstName.Trim(),
            LastName = request.LastName.Trim(),
            Email = normalizedEmail,
            PhoneNumber = normalizedPhone,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Role == Role.Driver ? Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)) : request.Password),
            Address = string.IsNullOrWhiteSpace(request.Address) ? null : request.Address.Trim(),
            Role = request.Role,
            IsActive = request.Role != Role.Driver,
            CreatedAt = now,
            UpdatedAt = now
        };

        if (request.Role == Role.Customer)
        {
            user.CustomerProfile = new CustomerProfile
            {
                UserId = user.Id,
                CreatedAt = now,
                UpdatedAt = now
            };
        }

        if (request.DriverProfile is { } driver)
        {
            user.DriverProfile = new DriverProfile
            {
                UserId = user.Id, LicenseNumber = driver.LicenseNumber.Trim(),
                VehicleType = driver.VehicleType.Trim(), VehicleRegistrationNumber = driver.VehicleRegistrationNumber.Trim(),
                VerificationStatus = DriverVerificationStatus.Pending, AvailabilityStatus = DriverAvailabilityStatus.Unavailable,
                CreatedAt = now, UpdatedAt = now
            };
        }
        if (request.Role == Role.Driver) _accounts.StageActivation(user);
        // Saving the navigation graph commits the login and profile in one transaction.
        try { await _userRepository.AddAsync(user); }
        catch (DbUpdateException ex) when (ex.InnerException is MySqlException { Number: 1062 })
        {
            throw new ServiceException(409, "An account or driver license with these details already exists.");
        }

        return MapToUserResponse(user);
    }

    public async Task<UserResponse> UpdateUserStatusAsync(
        Guid userId,
        bool isActive,
        Guid? actingAdminUserId = null)
    {
        if (actingAdminUserId.HasValue && actingAdminUserId.Value == userId && !isActive)
        {
            throw new ServiceException(
                StatusCodes.Status400BadRequest,
                "Administrators cannot deactivate their own account.");
        }

        var user = await _userRepository.GetByIdAsync(userId)
            ?? throw new ServiceException(
                StatusCodes.Status404NotFound,
                "User not found.");

        if (isActive) await _accounts.EnsureCanEnableAsync(user);
        if (user.IsActive != isActive)
        {
            user.IsActive = isActive;
            await _userRepository.UpdateAsync(user);
        }

        if (!isActive)
        {
            await _refreshTokenRepository.RevokeAllForUserAsync(userId);
        }

        return MapToUserResponse(user);
    }

    private static UserResponse MapToUserResponse(User user)
    {
        return new UserResponse
        {
            Id = user.Id,
            FirstName = user.FirstName,
            LastName = user.LastName,
            Email = user.Email,
            PhoneNumber = user.PhoneNumber,
            Role = user.Role,
            IsActive = user.IsActive,
            Address = user.Address,
            ProfilePhotoVersion = user.ProfilePhotoVersion,
            CreatedAt = user.CreatedAt
        };
    }
}
