using Docket.Messaging;
using NotificationService.BackgroundServices;
using NotificationService.Handlers.Driver;
using NotificationService.Messaging.Consumers;
using NotificationService.Messaging.Serialization;
using System.Reflection;
using System.Text.Json.Serialization;
using Docket.Security.Extensions;
using DotNetEnv;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.OpenApi.Models;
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

Env.NoClobber().Load();
if (File.Exists(Path.Combine("..", "docker-compose.yml"))) Env.NoClobber().Load(Path.Combine("..", ".env"));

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
var connectionString = DatabaseSettings.CreateConnectionString(builder.Configuration);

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
builder.Services.AddTransient<ServiceAuthenticationHandler>();
builder.Services.AddHttpClient<IShipmentServiceClient, ShipmentServiceClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
}).AddHttpMessageHandler<ServiceAuthenticationHandler>().AddHttpMessageHandler<TransientHttpRetryHandler>();

builder.Services.AddHttpClient<IIdentityServiceClient, IdentityServiceClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
}).AddHttpMessageHandler<ServiceAuthenticationHandler>().AddHttpMessageHandler<TransientHttpRetryHandler>();

builder.Services.AddDocketMessaging(builder.Configuration);
builder.Services.Configure<AdminNotificationSettings>(builder.Configuration.GetSection("AdminNotifications"));
builder.Services.AddScoped<NotificationIntentService>();
builder.Services.AddScoped<DriverAccountHandler>();
builder.Services.AddScoped<NotificationEventDispatcher>();
builder.Services.AddHostedService<NotificationEventConsumer>();
builder.Services.AddHostedService<EmailDeliveryWorker>();
builder.Services.PostConfigure<EmailSettings>(s => {
    s.SmtpHost = builder.Configuration["SMTP_HOST"] ?? s.SmtpHost;
    s.SmtpPort = int.TryParse(builder.Configuration["SMTP_PORT"], out var port) ? port : s.SmtpPort;
    s.Username = builder.Configuration["SMTP_USERNAME"] ?? s.Username;
    s.Password = builder.Configuration["SMTP_PASSWORD"] ?? s.Password;
    s.FromEmail = builder.Configuration["SMTP_FROM_EMAIL"] ?? s.FromEmail;
    s.FromName = builder.Configuration["SMTP_FROM_NAME"] ?? s.FromName;
    s.EnableSsl = bool.TryParse(builder.Configuration["SMTP_ENABLE_SSL"], out var ssl) ? ssl : s.EnableSsl;
    s.DeliveryEnabled = bool.TryParse(builder.Configuration["EMAIL_DELIVERY_ENABLED"], out var enabled) ? enabled : s.DeliveryEnabled;
});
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
