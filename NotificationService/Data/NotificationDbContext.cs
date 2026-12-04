using Microsoft.EntityFrameworkCore;
using NotificationService.Models;

namespace NotificationService.Data;

public class NotificationDbContext : DbContext
{
    public NotificationDbContext(DbContextOptions<NotificationDbContext> options)
        : base(options)
    {
    }

    public DbSet<Notification> Notifications => Set<Notification>();

    public DbSet<NotificationDelivery> NotificationDeliveries => Set<NotificationDelivery>();

    public DbSet<NotificationPreference> NotificationPreferences => Set<NotificationPreference>();

    public DbSet<ProcessedEvent> ProcessedEvents => Set<ProcessedEvent>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Notification>(entity =>
        {
            entity.ToTable("Notifications");
            entity.HasKey(n => n.Id);

            entity.Property(n => n.Title).IsRequired().HasMaxLength(200);
            entity.Property(n => n.Body).IsRequired().HasMaxLength(2000);
            entity.Property(n => n.NotificationType).HasConversion<string>().HasMaxLength(50);
            entity.Property(n => n.RelatedEntityType).HasMaxLength(100);

            entity.HasIndex(n => n.UserId);
            entity.HasIndex(n => new { n.UserId, n.ReadAt });
            entity.HasIndex(n => n.CreatedAt);
        });

        modelBuilder.Entity<NotificationDelivery>(entity =>
        {
            entity.ToTable("NotificationDeliveries");
            entity.HasKey(d => d.Id);

            entity.Property(d => d.Channel).HasConversion<string>().HasMaxLength(30);
            entity.Property(d => d.Status).HasConversion<string>().HasMaxLength(30);
            entity.Property(d => d.ProviderMessageId).HasMaxLength(255);
            entity.Property(d => d.LastError).HasMaxLength(1000);

            entity.HasOne(d => d.Notification)
                .WithMany(n => n.Deliveries)
                .HasForeignKey(d => d.NotificationId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasIndex(d => d.NotificationId);
            entity.HasIndex(d => d.Status);
        });

        modelBuilder.Entity<NotificationPreference>(entity =>
        {
            entity.ToTable("NotificationPreferences");
            entity.HasKey(p => p.Id);

            entity.Property(p => p.Channel).HasConversion<string>().HasMaxLength(30);

            entity.HasIndex(p => new { p.UserId, p.Channel }).IsUnique();
        });

        modelBuilder.Entity<ProcessedEvent>(entity =>
        {
            entity.ToTable("ProcessedEvents");
            entity.HasKey(e => e.EventId);

            entity.Property(e => e.EventType).IsRequired().HasMaxLength(100);
            entity.HasIndex(e => e.ProcessedAt);
        });
    }
}
