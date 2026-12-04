using System.Reflection;
using System.Text.Json.Serialization;
using Docket.Security.Extensions;
using DotNetEnv;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.OpenApi.Models;
using MySqlConnector;
using NotificationService.Clients;
using NotificationService.Clients.Implementations;
using NotificationService.Clients.Interfaces;
using NotificationService.Configuration;
using NotificationService.Data;
using NotificationService.Middleware;
using NotificationService.Repositories.Implementations;
using NotificationService.Repositories.Interfaces;
using NotificationService.Services.Implementations;
using NotificationService.Services.Interfaces;

Env.Load();

var builder = WebApplication.CreateBuilder(args);

// ── Controllers & JSON ───────────────────────────────────────────────────────
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

// ── Swagger / OpenAPI ────────────────────────────────────────────────────────
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Docket Notification Service API",
        Version = "v1",
        Description = "Manages user notification preferences, in-app notification inbox/history, and email delivery."
    });

    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Enter your JWT Bearer token."
    });

    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });

    var xmlFile = $"{Assembly.GetExecutingAssembly().GetName().Name}.xml";
    var xmlPath = Path.Combine(AppContext.BaseDirectory, xmlFile);
    if (File.Exists(xmlPath))
    {
        options.IncludeXmlComments(xmlPath);
    }
});

// ── Security ─────────────────────────────────────────────────────────────────
builder.Services.AddDocketSecurity(builder.Configuration);
builder.Services.PostConfigure<JwtBearerOptions>(
    JwtBearerDefaults.AuthenticationScheme,
    options => options.MapInboundClaims = false);

// ── Configuration ────────────────────────────────────────────────────────────
builder.Services.Configure<EmailSettings>(
    builder.Configuration.GetSection(EmailSettings.SectionName));
builder.Services.Configure<ServiceUrlsSettings>(
    builder.Configuration.GetSection(ServiceUrlsSettings.SectionName));

// ── Database ─────────────────────────────────────────────────────────────────
var dbSettings = builder.Configuration
    .GetSection(DatabaseSettings.SectionName)
    .Get<DatabaseSettings>();

var connectionString = dbSettings is not null && !string.IsNullOrWhiteSpace(dbSettings.Host)
    ? new MySqlConnectionStringBuilder
    {
        Server = dbSettings.Host,
        Port = (uint)(dbSettings.Port > 0 ? dbSettings.Port : 3306),
        Database = dbSettings.Name,
        UserID = dbSettings.Username,
        Password = dbSettings.Password
    }.ConnectionString
    : "Server=localhost;Port=3312;Database=docket_notification;User=root;Password=;";

builder.Services.AddDbContext<NotificationDbContext>(options =>
    options.UseMySql(
        connectionString,
        new MySqlServerVersion(new Version(8, 4, 0))));

// ── Repositories ─────────────────────────────────────────────────────────────
builder.Services.AddScoped<INotificationRepository, NotificationRepository>();
builder.Services.AddScoped<IPreferenceRepository, PreferenceRepository>();
builder.Services.AddScoped<IProcessedEventRepository, ProcessedEventRepository>();

// ── Email & Event Handling Services ──────────────────────────────────────────
builder.Services.AddScoped<IEmailService, MailKitEmailService>();
builder.Services.AddSingleton<IEmailTemplateService, EmailTemplateService>();
builder.Services.AddScoped<INotificationEventHandler, NotificationEventHandler>();

// ── Downstream Service Clients ───────────────────────────────────────────────
builder.Services.AddTransient<TransientHttpRetryHandler>();
builder.Services.AddHttpClient<IShipmentServiceClient, ShipmentServiceClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
}).AddHttpMessageHandler<TransientHttpRetryHandler>();

builder.Services.AddHttpClient<IIdentityServiceClient, IdentityServiceClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
}).AddHttpMessageHandler<TransientHttpRetryHandler>();

var app = builder.Build();

// ── Middleware Pipeline ──────────────────────────────────────────────────────
app.UseMiddleware<ExceptionHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
