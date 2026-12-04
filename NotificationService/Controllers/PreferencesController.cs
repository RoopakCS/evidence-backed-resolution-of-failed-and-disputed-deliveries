using Docket.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NotificationService.DTOs.Requests;
using NotificationService.DTOs.Responses;
using NotificationService.Exceptions;
using NotificationService.Models;
using NotificationService.Models.Enums;
using NotificationService.Repositories.Interfaces;

namespace NotificationService.Controllers;

[ApiController]
[Route("api/notifications/preferences")]
[Authorize(Policy = "AuthenticatedUser")]
public class PreferencesController : ControllerBase
{
    private readonly IPreferenceRepository _preferenceRepository;

    public PreferencesController(IPreferenceRepository preferenceRepository)
    {
        _preferenceRepository = preferenceRepository;
    }

    [HttpGet]
    [ProducesResponseType(typeof(NotificationPreferencesResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<NotificationPreferencesResponse>> GetPreferences(
        CancellationToken cancellationToken = default)
    {
        var userId = GetAuthenticatedUserId();
        return Ok(await BuildResponseAsync(userId, cancellationToken));
    }

    [HttpPut]
    [ProducesResponseType(typeof(NotificationPreferencesResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<NotificationPreferencesResponse>> UpdatePreferences(
        [FromBody] UpdatePreferencesRequest request,
        CancellationToken cancellationToken = default)
    {
        var userId = GetAuthenticatedUserId();
        var now = DateTime.UtcNow;

        foreach (var item in request.Channels)
        {
            var existing = await _preferenceRepository.GetByUserAndChannelAsync(
                userId, item.Channel, cancellationToken);

            if (existing is null)
            {
                await _preferenceRepository.AddAsync(new NotificationPreference
                {
                    Id = Guid.NewGuid(),
                    UserId = userId,
                    Channel = item.Channel,
                    Enabled = item.Enabled,
                    UpdatedAt = now
                }, cancellationToken);
            }
            else
            {
                existing.Enabled = item.Enabled;
                existing.UpdatedAt = now;
            }
        }

        await _preferenceRepository.SaveChangesAsync(cancellationToken);
        return Ok(await BuildResponseAsync(userId, cancellationToken));
    }

    private async Task<NotificationPreferencesResponse> BuildResponseAsync(
        Guid userId,
        CancellationToken cancellationToken)
    {
        var existing = await _preferenceRepository.GetByUserIdAsync(userId, cancellationToken);
        var byChannel = existing.ToDictionary(p => p.Channel);

        var channels = Enum.GetValues<NotificationChannel>()
            .Select(channel =>
            {
                if (byChannel.TryGetValue(channel, out var pref))
                {
                    return new ChannelPreferenceDto
                    {
                        Channel = pref.Channel,
                        Enabled = pref.Enabled,
                        UpdatedAt = pref.UpdatedAt
                    };
                }

                return new ChannelPreferenceDto
                {
                    Channel = channel,
                    Enabled = true,
                    UpdatedAt = DateTime.UtcNow
                };
            })
            .ToList();

        return new NotificationPreferencesResponse
        {
            UserId = userId,
            Channels = channels
        };
    }

    private Guid GetAuthenticatedUserId()
    {
        var rawUserId = User.GetUserId();
        if (!Guid.TryParse(rawUserId, out var userId))
        {
            throw ServiceException.Unauthorized("Authenticated user identifier is missing or invalid.");
        }

        return userId;
    }
}
