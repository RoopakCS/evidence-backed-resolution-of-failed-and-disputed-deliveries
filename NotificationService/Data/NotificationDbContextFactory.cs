using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace NotificationService.Data;

public class NotificationDbContextFactory : IDesignTimeDbContextFactory<NotificationDbContext>
{
    public NotificationDbContext CreateDbContext(string[] args)
    {
        var optionsBuilder = new DbContextOptionsBuilder<NotificationDbContext>();
        optionsBuilder.UseMySql(
            "Server=localhost;Port=3312;Database=docket_notification;User=root;Password=;",
            new MySqlServerVersion(new Version(8, 4, 0)));

        return new NotificationDbContext(optionsBuilder.Options);
    }
}
