using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace TicketManagementService.Data;

/// <summary>
/// Design-time factory for EF Core migrations so `dotnet ef` does not require
/// full host startup or JWT secrets.
/// </summary>
public class TicketDbContextFactory : IDesignTimeDbContextFactory<TicketDbContext>
{
    public TicketDbContext CreateDbContext(string[] args)
    {
        var optionsBuilder = new DbContextOptionsBuilder<TicketDbContext>();
        optionsBuilder.UseMySql(
            "Server=localhost;Port=3311;Database=docket_ticket_management;User=root;Password=;",
            new MySqlServerVersion(new Version(8, 4, 0)));

        return new TicketDbContext(optionsBuilder.Options);
    }
}
