using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using DotNetEnv;
using TicketManagementService.Configuration;

namespace TicketManagementService.Data;

public class TicketDbContextFactory : IDesignTimeDbContextFactory<TicketDbContext>
{
    public TicketDbContext CreateDbContext(string[] args)
    {
        var workingDirectory = Directory.GetCurrentDirectory();
        var serviceDirectory = File.Exists(Path.Combine(workingDirectory, "TicketManagementService.csproj"))
            ? workingDirectory
            : Path.Combine(workingDirectory, "TicketManagementService");
        if (!File.Exists(Path.Combine(serviceDirectory, "TicketManagementService.csproj")))
            throw new InvalidOperationException("Run TicketManagementService EF commands from the solution root or TicketManagementService directory.");

        // Match runtime precedence: process environment, service .env, then root .env.
        Env.NoClobber().Load(Path.Combine(serviceDirectory, ".env"));
        var rootEnv = Path.Combine(serviceDirectory, "..", ".env");
        if (File.Exists(rootEnv)) Env.NoClobber().Load(rootEnv);

        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            Args = args,
            ContentRootPath = serviceDirectory,
            ApplicationName = typeof(TicketDbContext).Assembly.GetName().Name
        });
        var optionsBuilder = new DbContextOptionsBuilder<TicketDbContext>();
        optionsBuilder.UseMySql(
            DatabaseSettings.CreateConnectionString(builder.Configuration),
            new MySqlServerVersion(new Version(8, 4, 0)));

        return new TicketDbContext(optionsBuilder.Options);
    }
}
