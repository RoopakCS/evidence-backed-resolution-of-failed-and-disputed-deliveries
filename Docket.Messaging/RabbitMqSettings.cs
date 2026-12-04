using Microsoft.Extensions.Configuration;

namespace Docket.Messaging;

public sealed class RabbitMqSettings
{
    public Dictionary<string, string> RoutingKeys { get; set; } = new(EventRoutes.All);
    public string Host { get; set; } = "rabbitmq";
    public int Port { get; set; } = 5672;
    public string User { get; set; } = "";
    public string Password { get; set; } = "";
    public string VirtualHost { get; set; } = "/";
    public string Exchange { get; set; } = "docket.events";
    public string TicketQueue { get; set; } = "ticket.failure.events";
    public string Queue { get; set; } = "notification.events";
    public string DeadLetterExchange { get; set; } = "docket.events.dlx";
    public string DeadLetterQueue { get; set; } = "notification.events.dlq";
    public int PublisherRetryBaseSeconds { get; set; } = 5;
    public int PublisherRetryMaxSeconds { get; set; } = 900;
    public int[] RetryDelaysSeconds { get; set; } = [10, 60, 300];
    public RabbitMqSettings ForSubscriber(string queue, params string[] types) => new() {
        Host = Host, Port = Port, User = User, Password = Password, VirtualHost = VirtualHost,
        Exchange = Exchange, Queue = queue, DeadLetterExchange = DeadLetterExchange,
        DeadLetterQueue = queue + ".dlq", RetryDelaysSeconds = RetryDelaysSeconds,
        RoutingKeys = types.ToDictionary(t => t, t => RoutingKeys[t])
    };
    public static RabbitMqSettings Load(IConfiguration config)
    {
        var value = config.GetSection("RabbitMQ").Get<RabbitMqSettings>() ?? new();
        value.Host = config["RABBITMQ_HOST"] ?? value.Host;
        value.Port = int.TryParse(config["RABBITMQ_PORT"], out var port) ? port : value.Port;
        value.User = config["RABBITMQ_DEFAULT_USER"] ?? value.User;
        value.Password = config["RABBITMQ_DEFAULT_PASS"] ?? value.Password;
        value.VirtualHost = config["RABBITMQ_VHOST"] ?? value.VirtualHost;
        if (value.RetryDelaysSeconds.Length > 10 || value.RetryDelaysSeconds.Any(s => s < 1 || s > 86400))
            throw new InvalidOperationException("RabbitMQ retry delays must contain at most ten values between 1 and 86400 seconds.");
        return value;
    }
}
