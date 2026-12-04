using TicketManagementService.Messaging;
using Docket.Messaging;
using System.Reflection;
using System.Text.Json.Serialization;
using Docket.Security.Extensions;
using DotNetEnv;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.OpenApi.Models;
using TicketManagementService.Clients;
using TicketManagementService.Clients.Implementations;
using TicketManagementService.Clients.Interfaces;
using TicketManagementService.Configuration;
using TicketManagementService.Data;
using TicketManagementService.Middleware;
using TicketManagementService.Repositories.Implementations;
using TicketManagementService.Repositories.Interfaces;
using TicketManagementService.Services.Implementations;
using TicketManagementService.Services.Interfaces;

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
        Title = "Docket Ticket Management Service API",
        Version = "v1",
        Description = "Manages exception/dispute tickets, configurable exception rules, agent assignments, audit timelines, and AI assistant escalations."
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

// ── Database ─────────────────────────────────────────────────────────────────
var connectionString = DatabaseSettings.CreateConnectionString(builder.Configuration);

builder.Services.AddDbContext<TicketDbContext>(options =>
    options.UseMySql(
        connectionString,
        new MySqlServerVersion(new Version(8, 4, 0))));

// ── Repositories ─────────────────────────────────────────────────────────────
builder.Services.AddScoped<ITicketRepository, TicketRepository>();
builder.Services.AddScoped<IExceptionRuleRepository, ExceptionRuleRepository>();

// ── Configuration ────────────────────────────────────────────────────────────
builder.Services.Configure<ServiceUrlsSettings>(
    builder.Configuration.GetSection(ServiceUrlsSettings.SectionName));

// ── Services ─────────────────────────────────────────────────────────────────
builder.Services.AddScoped<ITicketService, TicketService>();
builder.Services.AddScoped<IExceptionRuleService, ExceptionRuleService>();
builder.Services.AddScoped<IExceptionRuleEvaluator, ExceptionRuleEvaluator>();

// ── Downstream Service Clients ───────────────────────────────────────────────
builder.Services.AddTransient<TransientHttpRetryHandler>();
builder.Services.AddHttpClient<IShipmentServiceClient, ShipmentServiceClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
}).AddHttpMessageHandler<TransientHttpRetryHandler>();

builder.Services.AddHttpClient<IDeliveryAttemptServiceClient, DeliveryAttemptServiceClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
}).AddHttpMessageHandler<TransientHttpRetryHandler>();

builder.Services.AddDocketMessaging(builder.Configuration).AddOutboxPublisher<TicketDbContext, TicketManagementService.Models.OutboxMessage>();
builder.Services.AddScoped<FailureTicketHandler>();
builder.Services.AddHostedService<FailureTicketConsumer>();
builder.Services.AddHttpClient<TicketReturnClient>(c => c.Timeout = TimeSpan.FromSeconds(15));
var app = builder.Build();

// ── Middleware Pipeline ──────────────────────────────────────────────────────
app.UseMiddleware<ExceptionHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/swagger/v1/swagger.json", "Docket Ticket Management Service API v1");
    });
}

app.UseHttpsRedirection();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();

public partial class Program { }

