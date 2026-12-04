using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
namespace Docket.Security;
public static class ServiceJwt
{
    public static string Create(IConfiguration config, string subject, string role)
    {
        var key = config["Jwt:SecretKey"] ?? throw new InvalidOperationException("Service signing configuration missing.");
        return new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(config["Jwt:Issuer"], config["Jwt:Audience"],
            [new Claim("sub", subject), new Claim("role", role)], DateTime.UtcNow.AddSeconds(-5), DateTime.UtcNow.AddMinutes(2),
            new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), SecurityAlgorithms.HmacSha256)));
    }
}
