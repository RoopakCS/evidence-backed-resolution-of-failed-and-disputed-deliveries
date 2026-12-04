using IdentityService.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace IdentityService.Controllers;

[ApiController, Route("api/internal/notification-contacts"), Authorize(Roles = "NotificationService")]
public class NotificationContactController(IdentityDbContext db) : ControllerBase
{
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
    {
        if (User.FindFirst("sub")?.Value != "notification-service") return Forbid();
        var user = await db.Users.AsNoTracking().Where(u => u.Id == id)
            .Select(u => new { u.Email, FullName = u.FirstName + " " + u.LastName }).SingleOrDefaultAsync(ct);
        return user is null ? NotFound() : Ok(user);
    }
}
