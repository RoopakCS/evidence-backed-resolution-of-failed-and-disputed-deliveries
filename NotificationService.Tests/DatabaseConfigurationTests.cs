using Microsoft.Extensions.Configuration;
using MySqlConnector;
using NotificationService.Configuration;
using Xunit;

namespace NotificationService.Tests;

public sealed class DatabaseConfigurationTests
{
    [Fact]
    public void ConnectionUsesConfiguredCredentialsAndMappedPort()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:Host"] = "localhost", ["Database:Port"] = "3312",
            ["Database:Name"] = "docket_notification", ["Database:Username"] = "test-user",
            ["Database:Password"] = "test-only;quoted=value"
        }).Build();
        var connection = new MySqlConnectionStringBuilder(DatabaseSettings.CreateConnectionString(config));
        Assert.Equal("localhost", connection.Server);
        Assert.Equal(3312u, connection.Port);
        Assert.Equal("docket_notification", connection.Database);
        Assert.Equal("test-user", connection.UserID);
        Assert.Equal("test-only;quoted=value", connection.Password);
    }

    [Fact]
    public void MissingConfigurationFailsWithoutPasswordlessFallback() =>
        Assert.Throws<InvalidOperationException>(() => DatabaseSettings.CreateConnectionString(new ConfigurationBuilder().Build()));

    [Fact]
    public void TicketConnectionUsesConfiguredCredentialsAndMappedPort()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:Host"] = "localhost", ["Database:Port"] = "3311",
            ["Database:Name"] = "docket_ticket_management", ["Database:Username"] = "test-user",
            ["Database:Password"] = "test-only;quoted=value"
        }).Build();
        var connection = new MySqlConnectionStringBuilder(
            TicketManagementService.Configuration.DatabaseSettings.CreateConnectionString(config));
        Assert.Equal("localhost", connection.Server);
        Assert.Equal(3311u, connection.Port);
        Assert.Equal("docket_ticket_management", connection.Database);
        Assert.Equal("test-user", connection.UserID);
        Assert.Equal("test-only;quoted=value", connection.Password);
    }

    [Fact]
    public void TicketMissingConfigurationFailsWithoutPasswordlessFallback() =>
        Assert.Throws<InvalidOperationException>(() =>
            TicketManagementService.Configuration.DatabaseSettings.CreateConnectionString(new ConfigurationBuilder().Build()));
}
