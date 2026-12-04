using ChatbotService.Tools.TicketTools;
using ChatbotService.AI;
using ChatbotService.Configuration;
using ChatbotService.Data;
using ChatbotService.Middleware;
using ChatbotService.Repositories.Implementations;
using ChatbotService.Repositories.Interfaces;
using ChatbotService.Services.Implementations;
using ChatbotService.Services.Interfaces;
using ChatbotService.Tools;
using ChatbotService.Tools.DeliveryAttemptTools;
using ChatbotService.Tools.Interfaces;
using ChatbotService.Tools.ShipmentTools;
using Docket.Security.Extensions;
using DotNetEnv;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;

Env.Load();

var builder = WebApplication.CreateBuilder(args);

var contentRootEnvPath = Path.Combine(builder.Environment.ContentRootPath, ".env");
if (File.Exists(contentRootEnvPath))
{
    Env.NoClobber().Load(contentRootEnvPath);
    builder.Configuration.AddEnvironmentVariables();
}

builder.Services.AddControllers();

builder.Services.AddDocketSecurity(builder.Configuration);

var databaseSettings = builder.Configuration
    .GetSection("Database")
    .Get<DatabaseSettings>()
    ?? throw new InvalidOperationException(
        "Database configuration is missing.");

var connectionStringBuilder = new MySqlConnectionStringBuilder
{
    Server = databaseSettings.Host,
    Port = (uint)databaseSettings.Port,
    Database = databaseSettings.Name,
    UserID = databaseSettings.Username,
    Password = databaseSettings.Password
};

var connectionString = connectionStringBuilder.ConnectionString;

builder.Services.AddDbContext<ChatbotDbContext>(options =>
    options.UseMySql(
        connectionString,
        new MySqlServerVersion(new Version(8, 4, 0))));

builder.Services.AddScoped<IConversationRepository, ConversationRepository>();

builder.Services.AddScoped<IMessageRepository, MessageRepository>();

builder.Services.AddScoped<IChatService, ChatService>();

builder.Services.AddSingleton<PromptLoader>();

builder.Services.AddHttpClient<GroqClient>();

builder.Services.AddHttpClient<GetMyShipmentsTool>();

builder.Services.AddTransient<IChatTool>(
    sp => sp.GetRequiredService<GetMyShipmentsTool>()
);

builder.Services.AddHttpClient<GetDeliveryAttemptHistoryTool>();
builder.Services.AddHttpClient<GetDeliveryEvidenceTool>();
builder.Services.AddTransient<IChatTool>(sp => sp.GetRequiredService<GetDeliveryEvidenceTool>());
builder.Services.AddHttpClient<GetDeliveryInstructionsTool>();

builder.Services.AddTransient<IChatTool>(
    sp => sp.GetRequiredService<GetDeliveryAttemptHistoryTool>());

builder.Services.AddTransient<IChatTool>(
    sp => sp.GetRequiredService<GetDeliveryInstructionsTool>());

builder.Services.AddHttpClient<GetMyTicketsTool>(c => c.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddHttpClient<GetTicketDetailsTool>(c => c.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddHttpClient<GetDeliveryTicketStatusTool>(c => c.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddTransient<IChatTool>(sp => sp.GetRequiredService<GetMyTicketsTool>());
builder.Services.AddTransient<IChatTool>(sp => sp.GetRequiredService<GetTicketDetailsTool>());
builder.Services.AddTransient<IChatTool>(sp => sp.GetRequiredService<GetDeliveryTicketStatusTool>());
builder.Services.AddScoped<ToolRegistry>();
builder.Services.AddScoped<ToolExecutor>();

builder.Services.Configure<ChatbotSettings>(
    builder.Configuration.GetSection("Chatbot"));

builder.Services.Configure<GroqSettings>(
    builder.Configuration.GetSection("Groq"));

builder.Services.PostConfigure<GroqSettings>(options =>
{
    options.ApiKey = builder.Configuration["GROQ_API_KEY"]
        ?? options.ApiKey;
});

var app = builder.Build();

app.UseMiddleware<ExceptionHandlingMiddleware>();

app.UseHttpsRedirection();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
