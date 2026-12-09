using Docket.Security.Claims;
using IdentityService.Data;
using IdentityService.DTOs.Responses;
using IdentityService.Exceptions;
using IdentityService.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace IdentityService.ProfilePhotos;

[ApiController, Route("api/users/me/photo"), Authorize(Roles = "Customer")]
public sealed class ProfilePhotosController(IdentityDbContext db, PrivateProfilePhotos photos,
    IUserService users, ILogger<ProfilePhotosController> logger) : ControllerBase
{
    private Guid CurrentUser() => Guid.TryParse(User.GetUserId(), out var id) ? id : throw new ServiceException(401, "Sign in to manage your profile photo.");

    [HttpPost, EnableRateLimiting("profile-photo"), RequestSizeLimit(6 * 1024 * 1024), RequestFormLimits(MultipartBodyLengthLimit = 6 * 1024 * 1024)]
    public async Task<ActionResult<UserResponse>> Upload([FromForm] IFormFile photo, CancellationToken ct)
    {
        var id = CurrentUser();
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id && u.IsActive, ct)
            ?? throw new ServiceException(404, "Your account could not be found.");
        var mediaType = await PrivateProfilePhotos.ValidateAsync(photo, ct);
        var version = Guid.NewGuid().ToString("N");
        var key = photos.ObjectKey(id, version);
        try
        {
            await photos.UploadAsync(key, photo, mediaType, ct);
            var changed = await db.Users.Where(u => u.Id == id && u.IsActive && u.ProfilePhotoVersion == user.ProfilePhotoVersion)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.ProfilePhotoObjectKey, key)
                    .SetProperty(u => u.ProfilePhotoMediaType, mediaType).SetProperty(u => u.ProfilePhotoVersion, version)
                    .SetProperty(u => u.UpdatedAt, DateTime.UtcNow), ct);
            if (changed != 1) throw new ServiceException(409, "Your photo changed while uploading. Please try again.");
        }
        catch
        {
            await Cleanup(key);
            throw;
        }
        if (user.ProfilePhotoObjectKey is not null) await Cleanup(user.ProfilePhotoObjectKey);
        return Ok(await users.GetProfileAsync(id));
    }

    [HttpGet]
    public async Task<IActionResult> Read(CancellationToken ct)
    {
        var id = CurrentUser();
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id && u.IsActive, ct);
        if (user?.ProfilePhotoObjectKey is null || user.ProfilePhotoMediaType is null) return NotFound();
        var content = await photos.ReadAsync(user.ProfilePhotoObjectKey, user.ProfilePhotoMediaType, ct);
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(content, user.ProfilePhotoMediaType);
    }

    private async Task Cleanup(string key)
    {
        try { await photos.DeleteAsync(key); }
        catch { logger.LogWarning("A replaced profile photo could not be removed from storage; cleanup is required."); }
    }
}
