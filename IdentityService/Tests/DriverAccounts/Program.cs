using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Docket.Security.Extensions;
using IdentityService.Configuration;
using IdentityService.Controllers;
using IdentityService.Data;
using IdentityService.DTOs.Requests;
using IdentityService.DTOs.Responses;
using IdentityService.Middleware;
using IdentityService.Models;
using IdentityService.Models.Enums;
using IdentityService.Repositories.Implementations;
using IdentityService.Repositories.Interfaces;
using IdentityService.Services.Implementations;
using IdentityService.Services.Interfaces;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MySqlConnector;

var password = Environment.GetEnvironmentVariable("DOCKET_TEST_MYSQL_PASSWORD") ?? throw new Exception("Set test database credentials without printing them.");
var database = "docket_driver_test_" + Guid.NewGuid().ToString("N")[..16];
string Connection(string name) => new MySqlConnectionStringBuilder { Server = "127.0.0.1", Port = 3308, UserID = "root", Password = password, Database = name }.ConnectionString;
async Task Schema(bool create) {
    if (!System.Text.RegularExpressions.Regex.IsMatch(database, "^docket_driver_test_[a-f0-9]{16}$")) throw new Exception("Unsafe database name.");
    await using var connection = new MySqlConnection(Connection("")); await connection.OpenAsync();
    using var command = new MySqlCommand($"{(create ? "CREATE" : "DROP")} DATABASE IF {(create ? "NOT " : "")}EXISTS `{database}`", connection);
    await command.ExecuteNonQueryAsync();
}
var options = new DbContextOptionsBuilder<IdentityDbContext>().UseMySql(Connection(database), new MySqlServerVersion(new Version(8,4,0))).Options;
var settings = new JwtSettings { Issuer = "driver-account-test", Audience = "driver-account-test", SecretKey = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)) };
var tokens = new TokenService(Options.Create(settings));
var json = new JsonSerializerOptions(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
var checks = 0;
void Check(bool condition, string name) { if (!condition) throw new Exception("FAILED " + name); checks++; Console.WriteLine("PASS " + name); }
WebApplication? app = null;
try {
    await Schema(true);
    await using (var db = new IdentityDbContext(options)) await db.Database.MigrateAsync();
    var builder = WebApplication.CreateBuilder(); builder.Logging.ClearProviders(); builder.WebHost.UseUrls("http://127.0.0.1:0");
    builder.Configuration.AddInMemoryCollection(new Dictionary<string,string?> { ["DRIVER_ACCOUNT_URL"] = "https://driver.example/account", ["Jwt:SecretKey"] = settings.SecretKey, ["Jwt:Issuer"] = settings.Issuer, ["Jwt:Audience"] = settings.Audience });
    builder.Services.AddDocketSecurity(builder.Configuration);
    builder.Services.Configure<JwtSettings>(builder.Configuration.GetSection("Jwt"));
    builder.Services.AddControllers().AddApplicationPart(typeof(UserController).Assembly).AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
    builder.Services.AddDbContext<IdentityDbContext>(options => options.UseMySql(Connection(database), new MySqlServerVersion(new Version(8,4,0))));
    builder.Services.AddScoped<IUserRepository,UserRepository>(); builder.Services.AddScoped<IDriverProfileRepository,DriverProfileRepository>(); builder.Services.AddScoped<IRefreshTokenRepository,RefreshTokenRepository>();
    builder.Services.AddScoped<DriverAccountService>(); builder.Services.AddScoped<IUserService,UserService>(); builder.Services.AddScoped<IDriverService,DriverService>(); builder.Services.AddScoped<ITokenService,TokenService>(); builder.Services.AddScoped<IAuthService,AuthService>();
    app = builder.Build(); app.UseMiddleware<ExceptionHandlingMiddleware>(); app.UseAuthentication(); app.UseAuthorization(); app.MapControllers(); await app.StartAsync();
    using var admin = new HttpClient { BaseAddress = new Uri(app.Urls.Single()) };
    using var anonymous = new HttpClient { BaseAddress = admin.BaseAddress };
    using var driver = new HttpClient { BaseAddress = admin.BaseAddress };
    admin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.GenerateAccessToken(new User { Role = Role.Administrator }).Token);
    driver.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens.GenerateAccessToken(new User { Role = Role.Driver }).Token);
    var initialPassword = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(12)) + "!a1";
    CreateUserRequest Request(string suffix = "") => new() {
        FirstName = "New", LastName = "Driver", Email = $"new{suffix}@example.test", PhoneNumber = "+155555501" + (suffix == "" ? "00" : "01"),
        Password = initialPassword, Role = Role.Driver,
        DriverProfile = new() { LicenseNumber = "LIC-" + (suffix == "" ? "ONE" : suffix), VehicleType = "Van", VehicleRegistrationNumber = "REG-" + suffix }
    };
    using (var response = await anonymous.PostAsJsonAsync("/api/drivers/accounts", Request(), json)) Check(response.StatusCode == HttpStatusCode.Unauthorized, "anonymous account creation is denied");
    using (var response = await driver.PostAsJsonAsync("/api/drivers/accounts", Request(), json)) Check(response.StatusCode == HttpStatusCode.Forbidden, "drivers cannot provision accounts");
    var invalid = Request(); invalid.DriverProfile!.LicenseNumber = "";
    using (var response = await admin.PostAsJsonAsync("/api/drivers/accounts", invalid, json)) Check(response.StatusCode == HttpStatusCode.BadRequest, "nested driver profile validation is enforced");
    using var created = await admin.PostAsJsonAsync("/api/drivers/accounts", Request(), json);
    Check(created.StatusCode == HttpStatusCode.Conflict, "legacy administrator driver provisioning is blocked");
    // Existing invited accounts must remain activatable after the onboarding change.
    var user = new User { FirstName = "Legacy", LastName = "Driver", Email = "new@example.test", PhoneNumber = "+15555550100", Role = Role.Driver, IsActive = false,
        PasswordHash = BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString()) };
    user.DriverProfile = new DriverProfile { UserId = user.Id, LicenseNumber = "LIC-ONE", VehicleType = "Van", VehicleRegistrationNumber = "REG-", VerificationStatus = DriverVerificationStatus.Pending };
    await using (var scope = app.Services.CreateAsyncScope()) {
        var fixtureDb = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
        fixtureDb.Users.Add(user);
        scope.ServiceProvider.GetRequiredService<DriverAccountService>().StageActivation(user);
        await fixtureDb.SaveChangesAsync();
    }
    await using (var db = new IdentityDbContext(options)) {
        var saved = await db.Users.Include(u => u.DriverProfile).SingleAsync(u => u.Id == user.Id);
        Check(saved.Role == Role.Driver && !saved.IsActive && saved.DriverProfile?.VerificationStatus == DriverVerificationStatus.Pending && saved.DriverProfile.AvailabilityStatus == DriverAvailabilityStatus.Unavailable, "account and driver details persist together with safe defaults");
        Check(saved.PasswordHash != initialPassword && !BCrypt.Net.BCrypt.Verify(initialPassword, saved.PasswordHash), "administrator-supplied password is not accepted for invited drivers");
    }
    using (var duplicate = await admin.PostAsJsonAsync("/api/drivers/accounts", Request(), json)) Check(duplicate.StatusCode == HttpStatusCode.Conflict, "duplicate create does not create a second driver");
    var duplicateLicense = Request("second"); duplicateLicense.DriverProfile!.LicenseNumber = "LIC-ONE";
    using (var response = await admin.PostAsJsonAsync("/api/drivers/accounts", duplicateLicense, json)) Check(response.StatusCode == HttpStatusCode.Conflict, "duplicate license is rejected before creating a login");
    await using (var db = new IdentityDbContext(options)) Check(await db.Users.CountAsync() == 1 && await db.DriverProfiles.CountAsync() == 1, "failed duplicate requests leave no partial accounts");
    using (var pendingLogin = await anonymous.PostAsJsonAsync("/api/auth/login", new LoginRequest { EmailOrPhone = user.Email, Password = initialPassword }, json)) Check(!pendingLogin.IsSuccessStatusCode, "invited driver cannot use an initial password");
    await using (var scope = app.Services.CreateAsyncScope()) {
        var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
        var invitation = System.Text.Json.JsonSerializer.Deserialize<Contracts.DriverCreated>((await db.OutboxMessages.SingleAsync()).Payload)!;
        var raw = invitation.ActionUrl!.Split("token=")[1];
        await scope.ServiceProvider.GetRequiredService<DriverAccountService>().CompleteAsync(raw, "activate", initialPassword, default);
    }
    using var login = await anonymous.PostAsJsonAsync("/api/auth/login", new LoginRequest { EmailOrPhone = user.Email, Password = initialPassword }, json);
    Check(login.IsSuccessStatusCode, "activated driver can sign in using their chosen password");
    var session = await login.Content.ReadFromJsonAsync<LoginResponse>(json);
    driver.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);
    using (var availability = await driver.PutAsJsonAsync("/api/drivers/me/availability", new { availabilityStatus = "Available" }, json)) Check(availability.StatusCode == HttpStatusCode.Forbidden, "driver cannot become available before verification");
    using (var verify = await admin.PutAsJsonAsync($"/api/drivers/{user.Id}/verify", new { verificationStatus = "Verified" }, json)) Check(verify.IsSuccessStatusCode, "administrator explicitly verifies reviewed driver");
    using (var availability = await driver.PutAsJsonAsync("/api/drivers/me/availability", new { availabilityStatus = "Available" }, json)) Check(availability.IsSuccessStatusCode, "verified driver can choose availability");
    var available = await admin.GetFromJsonAsync<List<DriverProfileResponse>>("/api/drivers?verificationStatus=Verified&availabilityStatus=Available", json);
    Check(available!.Single().UserId == user.Id, "new driver becomes discoverable by the assignment directory");
    Console.WriteLine($"PASS {checks} driver-account integration checks");
} finally {
    if (app is not null) await app.DisposeAsync();
    await Schema(false);
}
