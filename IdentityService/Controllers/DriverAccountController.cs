using System.ComponentModel.DataAnnotations;
using IdentityService.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace IdentityService.Controllers;

[ApiController, Route("api/driver-account"), AllowAnonymous, EnableRateLimiting("driver-account")]
public class DriverAccountController(DriverAccountService accounts) : ControllerBase
{
    [HttpPost("request/{purpose}")]
    public async Task<IActionResult> RequestLink(string purpose, LinkRequest request, CancellationToken ct)
    {
        if (purpose is not ("activate" or "reset")) return BadRequest();
        await accounts.RequestLinkAsync(request.Email, purpose, ct);
        return Accepted(new { message = "If the account is eligible, an email will be prepared." });
    }
    [HttpPost("complete/{purpose}")]
    public async Task<IActionResult> Complete(string purpose, CompleteRequest request, CancellationToken ct)
    {
        if (purpose is not ("activate" or "reset")) return BadRequest();
        await accounts.CompleteAsync(request.Token, purpose, request.Password, ct);
        return Ok(new { message = "Your password has been set. You can sign in." });
    }
    public sealed record LinkRequest([Required, EmailAddress, StringLength(255)] string Email);
    public sealed record CompleteRequest([Required, StringLength(64, MinimumLength = 64)] string Token,
        [Required, StringLength(100, MinimumLength = 8)] string Password);
}
