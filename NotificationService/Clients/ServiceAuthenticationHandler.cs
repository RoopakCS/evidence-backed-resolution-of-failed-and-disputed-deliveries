using System.IdentityModel.Tokens.Jwt;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace NotificationService.Clients;

public sealed class ServiceAuthenticationHandler(IConfiguration config) : DelegatingHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var key = config["Jwt:SecretKey"] ?? throw new InvalidOperationException("Service signing key missing.");
        var token = new JwtSecurityToken(config["Jwt:Issuer"], config["Jwt:Audience"],
            [new Claim("sub", "notification-service"), new Claim("role", "NotificationService")],
            DateTime.UtcNow.AddSeconds(-5), DateTime.UtcNow.AddMinutes(2),
            new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), SecurityAlgorithms.HmacSha256));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", new JwtSecurityTokenHandler().WriteToken(token));
        return base.SendAsync(request, ct);
    }
}
