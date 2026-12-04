using MySqlConnector;

namespace TicketManagementService.Configuration;

public sealed class DatabaseSettings
{
    public const string SectionName = "Database";

    public string Host { get; set; } = string.Empty;

    public int Port { get; set; }

    public string Name { get; set; } = string.Empty;

    public string Username { get; set; } = string.Empty;

    public string Password { get; set; } = string.Empty;

    public static string CreateConnectionString(IConfiguration configuration)
    {
        var settings = configuration.GetSection(SectionName).Get<DatabaseSettings>();
        if (settings is null || string.IsNullOrWhiteSpace(settings.Host) ||
            string.IsNullOrWhiteSpace(settings.Name) || string.IsNullOrWhiteSpace(settings.Username))
            throw new InvalidOperationException(
                "Ticket database configuration is incomplete. Set Database__Host, Database__Port, Database__Name, Database__Username and Database__Password in TicketManagementService/.env or the process environment.");

        return new MySqlConnectionStringBuilder
        {
            Server = settings.Host,
            Port = (uint)(settings.Port > 0 ? settings.Port : 3306),
            Database = settings.Name,
            UserID = settings.Username,
            Password = settings.Password
        }.ConnectionString;
    }
}
