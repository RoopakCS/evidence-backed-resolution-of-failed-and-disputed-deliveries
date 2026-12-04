using RabbitMQ.Client;

namespace Docket.Messaging;

public sealed class RabbitMqConnection(RabbitMqSettings settings) : IAsyncDisposable
{
    private readonly SemaphoreSlim gate = new(1);
    private IConnection? connection;
    public async Task<IConnection> GetAsync(CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        try
        {
            if (connection?.IsOpen == true) return connection;
            if (connection is not null) await connection.DisposeAsync();
            connection = await new ConnectionFactory
            {
                HostName = settings.Host, Port = settings.Port, UserName = settings.User,
                Password = settings.Password, VirtualHost = settings.VirtualHost,
                AutomaticRecoveryEnabled = true, TopologyRecoveryEnabled = true,
                NetworkRecoveryInterval = TimeSpan.FromSeconds(5), RequestedConnectionTimeout = TimeSpan.FromSeconds(10)
            }.CreateConnectionAsync(ct);
            return connection;
        }
        finally { gate.Release(); }
    }
    public async ValueTask DisposeAsync()
    {
        if (connection is not null) await connection.DisposeAsync();
        gate.Dispose();
    }
}
