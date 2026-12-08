using Docket.Security.Storage;
using Docket.Messaging;
using System.Text.Json.Serialization;
using DeliveryAttemptService.Configuration;
using DeliveryAttemptService.Data;
using DeliveryAttemptService.Middleware;
using DeliveryAttemptService.Repositories.Implementations;
using DeliveryAttemptService.Repositories.Interfaces;
using DeliveryAttemptService.Services.Implementations;
using DeliveryAttemptService.Services.Interfaces;
using Docket.Security.Extensions;
using DotNetEnv;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;

Env.NoClobber().Load();
if (File.Exists(Path.Combine("..", "docker-compose.yml"))) Env.NoClobber().Load(Path.Combine("..", ".env"));

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHealthChecks();

// ── Controllers & JSON ───────────────────────────────────────────────────────
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

// ── Configuration & Security ─────────────────────────────────────────────────
builder.Services.Configure<EvidenceStorageSettings>(
    builder.Configuration.GetSection(EvidenceStorageSettings.SectionName));

builder.Services.AddDocketSecurity(builder.Configuration);

// ── Database ─────────────────────────────────────────────────────────────────
var dbSettings = builder.Configuration
    .GetSection(DatabaseSettings.SectionName)
    .Get<DatabaseSettings>()
    ?? throw new InvalidOperationException("Database configuration is missing.");

var connectionString = new MySqlConnectionStringBuilder
{
    Server = dbSettings.Host,
    Port = (uint)dbSettings.Port,
    Database = dbSettings.Name,
    UserID = dbSettings.Username,
    Password = dbSettings.Password
}.ConnectionString;

builder.Services.AddDbContext<DeliveryAttemptDbContext>(options =>
    options.UseMySql(
        connectionString,
        new MySqlServerVersion(new Version(8, 4, 0))));

// ── Repositories ─────────────────────────────────────────────────────────────
builder.Services.AddScoped<IAssignmentRepository, AssignmentRepository>();
builder.Services.AddScoped<IDeliveryAttemptRepository, DeliveryAttemptRepository>();

// ── Services ─────────────────────────────────────────────────────────────────
builder.Services.AddHttpContextAccessor();
builder.Services.AddHttpClient<IShipmentOwnershipVerifier, ShipmentOwnershipVerifier>();
builder.Services.AddHttpClient<ShipmentAssignmentSource>();
builder.Services.AddHostedService<DeliveryLifecyclePublisher>();
builder.Services.AddHttpClient<IDriverVerificationClient, DriverVerificationClient>();
builder.Services.AddScoped<IIdempotencyService, IdempotencyService>();
builder.Services.AddScoped<IAssignmentService, AssignmentService>();
builder.Services.AddScoped<IInstructionDecisionService, InstructionDecisionService>();
builder.Services.AddScoped<IAttemptService, AttemptService>();
builder.Services.AddScoped<AttemptPreparationService>();
builder.Services.AddHttpClient<TemporaryEvidenceService>();
builder.Services.AddHostedService<TemporaryEvidenceCleanup>();
builder.Services.AddHttpClient<IEvidenceService, EvidenceService>();
builder.Services.AddScoped<IOfflineSyncService, OfflineSyncService>();

builder.Services.AddDocketMessaging(builder.Configuration).AddOutboxPublisher<DeliveryAttemptDbContext, DeliveryAttemptService.Models.OutboxMessage>();
builder.Services.AddHttpClient<TicketClearanceClient>(c => c.Timeout = TimeSpan.FromSeconds(10));
var app = builder.Build();

// ── Middleware Pipeline ──────────────────────────────────────────────────────
app.UseMiddleware<ExceptionHandlingMiddleware>();

app.UseHttpsRedirection();

app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/health");
app.MapControllers();

app.Run();
