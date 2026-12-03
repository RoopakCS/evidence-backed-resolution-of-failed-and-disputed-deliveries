using Docket.Security.Claims;
using IdentityService.DTOs.Requests;
using IdentityService.DTOs.Responses;
using IdentityService.Models.Enums;
using IdentityService.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace IdentityService.Controllers;

[ApiController]
[Route("api/users")]
[Authorize]
public class UserController : ControllerBase
{
    private readonly IUserService _userService;

    public UserController(IUserService userService)
    {
        _userService = userService;
    }

    [HttpGet("me")]
    public async Task<ActionResult<UserResponse>> GetMe()
    {
        var userId = GetCurrentUserId();
        if (userId is null)
            return Unauthorized();

        var response = await _userService.GetProfileAsync(userId.Value);
        return Ok(response);
    }

    [HttpPut("me")]
    public async Task<ActionResult<UserResponse>> UpdateMe([FromBody] UpdateProfileRequest request)
    {
        var userId = GetCurrentUserId();
        if (userId is null)
            return Unauthorized();

        var response = await _userService.UpdateProfileAsync(userId.Value, request);
        return Ok(response);
    }

    [HttpGet]
    [Authorize(Roles = "Administrator")]
    public async Task<ActionResult<IReadOnlyList<UserResponse>>> GetUsers(
        [FromQuery] Role? role,
        [FromQuery] bool? isActive,
        [FromQuery] string? search)
    {
        var response = await _userService.GetUsersAsync(role, isActive, search);
        return Ok(response);
    }

    [HttpGet("{userId:guid}")]
    [Authorize(Roles = "Administrator")]
    public async Task<ActionResult<UserResponse>> GetUserById(Guid userId)
    {
        var response = await _userService.GetProfileAsync(userId);
        return Ok(response);
    }

    [HttpPost]
    [Authorize(Roles = "Administrator")]
    public async Task<ActionResult<UserResponse>> CreateUser([FromBody] CreateUserRequest request)
    {
        var response = await _userService.CreateUserAsync(request);
        return CreatedAtAction(nameof(GetUserById), new { userId = response.Id }, response);
    }

    [HttpPut("{userId:guid}/status")]
    [Authorize(Roles = "Administrator")]
    public async Task<ActionResult<UserResponse>> UpdateUserStatus(
        Guid userId,
        [FromBody] UpdateUserStatusRequest request)
    {
        var response = await _userService.UpdateUserStatusAsync(
            userId,
            request.IsActive,
            GetCurrentUserId());
        return Ok(response);
    }

    private Guid? GetCurrentUserId()
    {
        var rawId = User.GetUserId();
        return Guid.TryParse(rawId, out var userId) ? userId : null;
    }
}
