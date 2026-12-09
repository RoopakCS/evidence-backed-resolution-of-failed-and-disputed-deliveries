using Docket.Security.Storage;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;
using Docket.Messaging;
using System.Text.Json.Serialization;
using Docket.Security.Extensions;
using DotNetEnv;
using IdentityService.Bootstrap;
using IdentityService.Configuration;
using IdentityService.Data;
using IdentityService.Middleware;
using IdentityService.Repositories.Implementations;
using IdentityService.Repositories.Interfaces;
using IdentityService.Services.Implementations;
using IdentityService.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;

Env.NoClobber().Load();
if (File.Exists(Path.Combine("..", "docker-compose.yml"))) Env.NoClobber().Load(Path.Combine("..", ".env"));

const string bootstrapAdminArgument = "--bootstrap-admin";
var bootstrapAdmin = args.Contains(
    bootstrapAdminArgument,
    StringComparer.OrdinalIgnoreCase);
var builderArguments = args
    .Where(argument => !string.Equals(
        argument,
        bootstrapAdminArgument,
        StringComparison.OrdinalIgnoreCase))
    .ToArray();

var builder = WebApplication.CreateBuilder(builderArguments);

builder.Services.AddHealthChecks();

var configuredCorsOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .Get<string[]>()
    ?.Where(origin => !string.IsNullOrWhiteSpace(origin))
    .ToArray();

var allowedCorsOrigins = configuredCorsOrigins is { Length: > 0 }
    ? configuredCorsOrigins
    :
    [
        "http://localhost:55434",
        "https://localhost:55434",
        "http://localhost:55478",
        "https://localhost:55478",
        "http://localhost:55776",
        "https://localhost:55776",
        "http://localhost:5173",
        "https://localhost:5173"
    ];

builder.Services.AddCors(options =>
{
    options.AddPolicy("ClientApps", policy =>
    {
        policy
            .WithOrigins(allowedCorsOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

// ── Controllers & JSON ───────────────────────────────────────────────────────
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

// ── Configuration & Security ─────────────────────────────────────────────────
if (!bootstrapAdmin)
{
    builder.Services.Configure<JwtSettings>(
        builder.Configuration.GetSection(JwtSettings.SectionName));

    builder.Services.AddDocketSecurity(builder.Configuration);
}

// ── Database ─────────────────────────────────────────────────────────────────
var dbSettings = builder.Configuration
    .GetSection(DatabaseSettings.SectionName)
    .Get<DatabaseSettings>()
    ?? throw new InvalidOperationException("Database configuration is missing.");

if (
    bootstrapAdmin &&
    (
        string.IsNullOrWhiteSpace(dbSettings.Host) ||
        dbSettings.Port <= 0 ||
        string.IsNullOrWhiteSpace(dbSettings.Name) ||
        string.IsNullOrWhiteSpace(dbSettings.Username) ||
        string.IsNullOrWhiteSpace(dbSettings.Password)
    ))
{
    throw new InvalidOperationException(
        "Database configuration is incomplete. Set the Development Database:Host, Port, Name, Username, and Password before bootstrapping.");
}

var connectionString = new MySqlConnectionStringBuilder
{
    Server   = dbSettings.Host,
    Port     = (uint)dbSettings.Port,
    Database = dbSettings.Name,
    UserID   = dbSettings.Username,
    Password = dbSettings.Password
}.ConnectionString;

builder.Services.AddDbContext<IdentityDbContext>(options =>
    options.UseMySql(
        connectionString,
        new MySqlServerVersion(new Version(8, 4, 0))));

// ── Repositories ─────────────────────────────────────────────────────────────
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IRefreshTokenRepository, RefreshTokenRepository>();
builder.Services.AddScoped<IDriverProfileRepository, DriverProfileRepository>();

// ── Services ─────────────────────────────────────────────────────────────────
builder.Services.AddScoped<ITokenService, TokenService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IUserService, UserService>();
builder.Services.AddScoped<IDriverService, DriverService>();

builder.Services.AddDocketMessaging(builder.Configuration).AddOutboxPublisher<IdentityDbContext, IdentityService.Models.OutboxMessage>();
builder.Services.AddScoped<DriverAccountService>();
builder.Services.Configure<Docket.Security.Storage.EvidenceStorageSettings>(builder.Configuration.GetSection("EvidenceStorage"));
builder.Services.AddHttpClient<IdentityService.Onboarding.PrivateDriverDocuments>(client => client.Timeout = TimeSpan.FromSeconds(60)).RemoveAllLoggers();
builder.Services.AddHttpClient<IdentityService.ProfilePhotos.PrivateProfilePhotos>(client => client.Timeout = TimeSpan.FromSeconds(60)).RemoveAllLoggers();
builder.Services.AddRateLimiter(options => {
    options.AddPolicy("profile-photo", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirst("sub")?.Value ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions {
            PermitLimit = 10, Window = TimeSpan.FromMinutes(5), QueueLimit = 0 }));
    options.RejectionStatusCode = 429;
    options.AddPolicy("driver-account", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions {
            PermitLimit = 10, Window = TimeSpan.FromMinutes(5), QueueLimit = 0 }));
});
var app = builder.Build();

if (bootstrapAdmin)
{
    if (!app.Environment.IsDevelopment())
    {
        throw new InvalidOperationException(
            "The administrator bootstrap command is available only in the Development environment.");
    }

    await AdminBootstrapCommand.RunAsync(app.Services);
    return;
}

// ── Middleware Pipeline ──────────────────────────────────────────────────────
app.UseMiddleware<ExceptionHandlingMiddleware>();

app.UseHttpsRedirection();

app.UseCors("ClientApps");

app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

app.MapHealthChecks("/health");
app.MapControllers();

app.Run();
