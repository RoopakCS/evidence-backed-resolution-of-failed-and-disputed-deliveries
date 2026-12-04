using Microsoft.EntityFrameworkCore;
using TicketManagementService.Models;
using TicketManagementService.Models.Enums;

namespace TicketManagementService.Data;

public class TicketDbContext : DbContext
{
    public const string TicketVersionShadowProperty = "Version";

    public TicketDbContext(DbContextOptions<TicketDbContext> options)
        : base(options)
    {
    }

    public DbSet<FailureEvaluationReceipt> FailureEvaluationReceipts => Set<FailureEvaluationReceipt>();
    public DbSet<Ticket> Tickets => Set<Ticket>();

    public DbSet<TicketEvent> TicketEvents => Set<TicketEvent>();

    public DbSet<ExceptionRule> ExceptionRules => Set<ExceptionRule>();

    public DbSet<TicketAssignment> TicketAssignments => Set<TicketAssignment>();

    public DbSet<TicketEvidenceReference> TicketEvidenceReferences => Set<TicketEvidenceReference>();

    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        foreach (var entry in ChangeTracker.Entries<Ticket>().ToArray())
        {
            var ticket = entry.Entity;
            object? evt = entry.State == EntityState.Added
                ? new Contracts.TicketCreated { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow,
                    TicketId = ticket.Id, ShipmentId = ticket.ShipmentId, BlocksDelivery = ticket.BlocksDelivery, Source = ticket.Source.ToString(), Severity = ticket.Severity.ToString() }
                : entry.State == EntityState.Modified && entry.Property(t => t.Status).IsModified
                    ? new Contracts.TicketStatusUpdated { EventId = Guid.NewGuid(), OccurredAt = DateTime.UtcNow,
                        TicketId = ticket.Id, ShipmentId = ticket.ShipmentId, BlocksDelivery = ticket.BlocksDelivery, NextAction = ticket.NextAction?.ToString(), NewStatus = ticket.Status.ToString() } : null;
            if (evt is null) continue;
            // A failed save may be retried on this same context; retain its staged event.
            if (OutboxMessages.Local.Any(m => m.EventType == evt.GetType().Name && m.Payload.Contains(ticket.Id.ToString()) && Entry(m).State == EntityState.Added)) continue;
            var payload = System.Text.Json.JsonSerializer.Serialize(evt);
            using var json = System.Text.Json.JsonDocument.Parse(payload);
            OutboxMessages.Add(new OutboxMessage { EventId = json.RootElement.GetProperty("EventId").GetGuid(), EventType = evt.GetType().Name, Payload = payload });
        }
        return base.SaveChangesAsync(cancellationToken);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.Entity<FailureEvaluationReceipt>(e => { e.HasKey(r => r.AttemptId); e.HasIndex(r => r.EventId).IsUnique(); });
        modelBuilder.Entity<Ticket>().Property(t => t.NextAction).HasConversion<string>().HasMaxLength(30);
        modelBuilder.Entity<ExceptionRule>().HasData(new ExceptionRule {
            Id = Guid.Parse("c8e802f3-04b4-4c94-985e-0bca95ed3101"), Name = "Delivery issue requires resolution",
            Description = "Hold delivery for address, access, refusal and other failures until a next action is recorded.",
            RuleType = "BlockingDeliveryFailure", Configuration = "{\"MatchFailureReasons\":[\"AddressIssue\",\"AccessBlocked\",\"RecipientRefused\",\"Other\"]}",
            Severity = TicketSeverity.High, Active = true, CreatedAt = new DateTime(2026, 12, 4, 0, 0, 0, DateTimeKind.Utc),
            UpdatedAt = new DateTime(2026, 12, 4, 0, 0, 0, DateTimeKind.Utc)
        });
        modelBuilder.Entity<ProcessedEvent>(e => { e.ToTable("ProcessedEvents"); e.HasKey(m => m.Id); e.Property(m => m.EventType).HasMaxLength(100); e.HasIndex(m => m.EventId).IsUnique(); });
        modelBuilder.Entity<OutboxMessage>(e => {
            e.HasKey(m => m.Id); e.HasIndex(m => m.EventId).IsUnique();
            e.Property(m => m.EventType).HasMaxLength(100); e.Property(m => m.LastError).HasMaxLength(2000);
            e.Property(m => m.LockedBy).HasMaxLength(100);
            e.HasIndex(m => m.ProcessedAt);
            e.HasIndex(m => new { m.ProcessedAt, m.FailedAt, m.LockedUntil }).HasDatabaseName("IX_OutboxMessages_Claimable");
        });

        // ── Ticket ──────────────────────────────────────────────────────────
        modelBuilder.Entity<Ticket>(entity =>
        {
            entity.HasKey(t => t.Id);

            entity.Property(t => t.TicketNumber)
                .IsRequired()
                .HasMaxLength(50);

            entity.HasIndex(t => t.TicketNumber)
                .IsUnique()
                .HasDatabaseName("IX_Tickets_TicketNumber");

            entity.Property(t => t.ShipmentId)
                .IsRequired();

            entity.HasIndex(t => t.ShipmentId)
                .HasDatabaseName("IX_Tickets_ShipmentId");

            entity.Property(t => t.CustomerId)
                .IsRequired();

            entity.HasIndex(t => t.CustomerId)
                .HasDatabaseName("IX_Tickets_CustomerId");

            entity.HasIndex(t => t.DeliveryAttemptId)
                .HasDatabaseName("IX_Tickets_DeliveryAttemptId");

            entity.HasIndex(t => t.AssignedAgentId)
                .HasDatabaseName("IX_Tickets_AssignedAgentId");

            entity.Property(t => t.Source)
                .IsRequired()
                .HasConversion<string>()
                .HasMaxLength(30);

            entity.Property(t => t.TicketType)
                .IsRequired()
                .HasConversion<string>()
                .HasMaxLength(30);

            entity.Property(t => t.Severity)
                .IsRequired()
                .HasConversion<string>()
                .HasMaxLength(20);

            entity.Property(t => t.Status)
                .IsRequired()
                .HasConversion<string>()
                .HasMaxLength(30)
                .HasDefaultValue(TicketStatus.Open);

            entity.HasIndex(t => t.Status)
                .HasDatabaseName("IX_Tickets_Status");

            // Prevent duplicate automatic tickets for the same (Source, DeliveryAttemptId, MatchingRuleId).
            // MySQL allows multiple NULLs in unique indexes, so manual tickets without attempt/rule are unaffected.
            entity.HasIndex(t => new { t.Source, t.DeliveryAttemptId, t.MatchingRuleId })
                .IsUnique()
                .HasDatabaseName("IX_Tickets_Source_Attempt_Rule");

            entity.Property(t => t.Title)
                .IsRequired()
                .HasMaxLength(200);

            entity.Property(t => t.Description)
                .IsRequired()
                .HasMaxLength(4000);

            entity.Property(t => t.Resolution)
                .HasMaxLength(4000);

            entity.Property(t => t.CreatedAt)
                .IsRequired();

            entity.Property(t => t.UpdatedAt)
                .IsRequired();

            // Shadow concurrency token to support ExpectedVersion in UpdateTicketStatusRequest
            // without modifying the existing Ticket model.
            entity.Property<int>(TicketVersionShadowProperty)
                .IsConcurrencyToken()
                .HasDefaultValue(1);

            entity.HasMany(t => t.Events)
                .WithOne(e => e.Ticket)
                .HasForeignKey(e => e.TicketId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasMany(t => t.Assignments)
                .WithOne(a => a.Ticket)
                .HasForeignKey(a => a.TicketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── TicketEvent (Append-only timeline) ──────────────────────────────
        modelBuilder.Entity<TicketEvent>(entity =>
        {
            entity.HasKey(e => e.Id);

            entity.Property(e => e.TicketId)
                .IsRequired();

            entity.HasIndex(e => new { e.TicketId, e.CreatedAt })
                .HasDatabaseName("IX_TicketEvents_TicketId_CreatedAt");

            entity.Property(e => e.EventType)
                .IsRequired()
                .HasConversion<string>()
                .HasMaxLength(30);

            entity.Property(e => e.Description)
                .IsRequired()
                .HasMaxLength(4000);

            entity.Property(e => e.ActorRole)
                .IsRequired()
                .HasMaxLength(50);

            entity.Property(e => e.Metadata)
                .HasColumnType("longtext");

            entity.Property(e => e.CreatedAt)
                .IsRequired();
        });

        // ── ExceptionRule ───────────────────────────────────────────────────
        modelBuilder.Entity<ExceptionRule>(entity =>
        {
            entity.HasKey(r => r.Id);

            entity.Property(r => r.Name)
                .IsRequired()
                .HasMaxLength(150);

            entity.HasIndex(r => r.Name)
                .IsUnique()
                .HasDatabaseName("IX_ExceptionRules_Name");

            entity.Property(r => r.Description)
                .IsRequired()
                .HasMaxLength(2000);

            entity.Property(r => r.RuleType)
                .IsRequired()
                .HasMaxLength(100);

            entity.Property(r => r.Configuration)
                .IsRequired()
                .HasColumnType("longtext");

            entity.Property(r => r.Severity)
                .IsRequired()
                .HasConversion<string>()
                .HasMaxLength(20);

            entity.Property(r => r.Active)
                .IsRequired()
                .HasDefaultValue(true);

            entity.HasIndex(r => r.Active)
                .HasDatabaseName("IX_ExceptionRules_Active");

            entity.Property(r => r.CreatedAt)
                .IsRequired();

            entity.Property(r => r.UpdatedAt)
                .IsRequired();

            entity.Property(r => r.CreatedBy)
                .IsRequired();

            entity.Property(r => r.UpdatedBy)
                .IsRequired();
        });

        // ── TicketAssignment ────────────────────────────────────────────────
        modelBuilder.Entity<TicketAssignment>(entity =>
        {
            entity.HasKey(a => a.Id);

            entity.Property(a => a.TicketId)
                .IsRequired();

            entity.HasIndex(a => new { a.TicketId, a.AssignedAt })
                .HasDatabaseName("IX_TicketAssignments_TicketId_AssignedAt");

            entity.Property(a => a.AssignedToAgentId)
                .IsRequired();

            entity.HasIndex(a => a.AssignedToAgentId)
                .HasDatabaseName("IX_TicketAssignments_AssignedToAgentId");

            entity.Property(a => a.AssignedByUserId)
                .IsRequired();

            entity.Property(a => a.AssignedAt)
                .IsRequired();

            entity.Property(a => a.Reason)
                .HasMaxLength(1000);
        });

        // ── TicketEvidenceReference ─────────────────────────────────────────
        modelBuilder.Entity<TicketEvidenceReference>(entity =>
        {
            entity.HasKey(er => er.Id);

            entity.Property(er => er.TicketId)
                .IsRequired();

            entity.Property(er => er.EvidenceId)
                .IsRequired();

            entity.HasIndex(er => new { er.TicketId, er.EvidenceId })
                .IsUnique()
                .HasDatabaseName("IX_TicketEvidenceReferences_TicketId_EvidenceId");

            entity.Property(er => er.Notes)
                .HasMaxLength(1000);

            entity.Property(er => er.CreatedAt)
                .IsRequired();

            entity.HasOne(er => er.Ticket)
                .WithMany()
                .HasForeignKey(er => er.TicketId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
