using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using DotNetEnv;
using NotificationService.Configuration;

namespace NotificationService.Data;

public class NotificationDbContextFactory : IDesignTimeDbContextFactory<NotificationDbContext>
{
    public NotificationDbContext CreateDbContext(string[] args)
    {
        var workingDirectory = Directory.GetCurrentDirectory();
        var serviceDirectory = File.Exists(Path.Combine(workingDirectory, "NotificationService.csproj"))
            ? workingDirectory
            : Path.Combine(workingDirectory, "NotificationService");
        if (!File.Exists(Path.Combine(serviceDirectory, "NotificationService.csproj")))
            throw new InvalidOperationException("Run NotificationService EF commands from the solution root or NotificationService directory.");

        // Match runtime precedence: process environment, service .env, then root .env.
        Env.NoClobber().Load(Path.Combine(serviceDirectory, ".env"));
        var rootEnv = Path.Combine(serviceDirectory, "..", ".env");
        if (File.Exists(rootEnv)) Env.NoClobber().Load(rootEnv);

        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            Args = args,
            ContentRootPath = serviceDirectory,
            ApplicationName = typeof(NotificationDbContext).Assembly.GetName().Name
        });
        var optionsBuilder = new DbContextOptionsBuilder<NotificationDbContext>();
        optionsBuilder.UseMySql(
            DatabaseSettings.CreateConnectionString(builder.Configuration),
            new MySqlServerVersion(new Version(8, 4, 0)));

        return new NotificationDbContext(optionsBuilder.Options);
    }
}
