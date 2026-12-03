using IdentityService.DTOs.Requests;
using IdentityService.DTOs.Responses;
using IdentityService.Exceptions;
using IdentityService.Models;
using IdentityService.Models.Enums;
using IdentityService.Repositories.Interfaces;
using IdentityService.Services.Interfaces;
using Microsoft.AspNetCore.Http;

namespace IdentityService.Services.Implementations;

public class UserService : IUserService
{
    private readonly IUserRepository _userRepository;
    private readonly IRefreshTokenRepository _refreshTokenRepository;

    public UserService(
        IUserRepository userRepository,
        IRefreshTokenRepository refreshTokenRepository)
    {
        _userRepository = userRepository;
        _refreshTokenRepository = refreshTokenRepository;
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

        await _userRepository.UpdateAsync(user);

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
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
            Address = string.IsNullOrWhiteSpace(request.Address) ? null : request.Address.Trim(),
            Role = request.Role,
            IsActive = true,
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

        await _userRepository.AddAsync(user);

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
            CreatedAt = user.CreatedAt
        };
    }
}
