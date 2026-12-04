using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Docket.Messaging;

public static class MessagingExtensions
{
    public static IServiceCollection AddDocketMessaging(this IServiceCollection services, IConfiguration config)
    {
        services.AddSingleton(RabbitMqSettings.Load(config));
        services.AddSingleton<RabbitMqConnection>();
        services.AddSingleton<IEventPublisher, EventPublisher>();
        return services;
    }
    public static IServiceCollection AddOutboxPublisher<TContext, TMessage>(this IServiceCollection services)
        where TContext : DbContext where TMessage : class, IOutboxMessage
    {
        services.AddHostedService<OutboxWorker<TContext, TMessage>>();
        return services;
    }
}
