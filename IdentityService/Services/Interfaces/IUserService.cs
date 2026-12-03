using IdentityService.DTOs.Requests;
using IdentityService.DTOs.Responses;
using IdentityService.Models.Enums;

namespace IdentityService.Services.Interfaces;

public interface IUserService
{
    Task<UserResponse> GetProfileAsync(Guid userId);

    Task<UserResponse> UpdateProfileAsync(Guid userId, UpdateProfileRequest request);

    Task<IReadOnlyList<UserResponse>> GetUsersAsync(Role? role = null, bool? isActive = null, string? search = null);

    Task<UserResponse> CreateUserAsync(CreateUserRequest request);

    Task<UserResponse> UpdateUserStatusAsync(Guid userId, bool isActive, Guid? actingAdminUserId = null);
}
