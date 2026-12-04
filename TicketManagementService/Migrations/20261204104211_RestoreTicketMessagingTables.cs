using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TicketManagementService.Migrations
{
    /// <inheritdoc />
    public partial class RestoreTicketMessagingTables : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Some existing databases recorded an older migration chain that removed
            // these tables. Preserve healthy databases while repairing that schema.
            migrationBuilder.Sql("""
                CREATE TABLE IF NOT EXISTS `OutboxMessages` (
                    `Id` char(36) COLLATE ascii_general_ci NOT NULL,
                    `EventId` char(36) COLLATE ascii_general_ci NOT NULL,
                    `EventType` varchar(100) NOT NULL,
                    `Payload` longtext NOT NULL,
                    `CreatedAt` datetime(6) NOT NULL,
                    `ProcessedAt` datetime(6) NULL,
                    `RetryCount` int NOT NULL DEFAULT 0,
                    `LastError` varchar(2000) NULL,
                    `FailedAt` datetime(6) NULL,
                    `LockedBy` varchar(100) NULL,
                    `LockedUntil` datetime(6) NULL,
                    PRIMARY KEY (`Id`),
                    UNIQUE KEY `IX_OutboxMessages_EventId` (`EventId`),
                    KEY `IX_OutboxMessages_ProcessedAt` (`ProcessedAt`),
                    KEY `IX_OutboxMessages_Claimable` (`ProcessedAt`, `FailedAt`, `LockedUntil`)
                ) CHARACTER SET utf8mb4;
                """);
            migrationBuilder.Sql("""
                CREATE TABLE IF NOT EXISTS `ProcessedEvents` (
                    `Id` char(36) COLLATE ascii_general_ci NOT NULL,
                    `EventId` char(36) COLLATE ascii_general_ci NOT NULL,
                    `EventType` varchar(100) NOT NULL,
                    `ProcessedAt` datetime(6) NOT NULL,
                    PRIMARY KEY (`Id`),
                    UNIQUE KEY `IX_ProcessedEvents_EventId` (`EventId`)
                ) CHARACTER SET utf8mb4;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Up may have encountered pre-existing tables containing pending events.
            // Rolling back must not delete those records or their deduplication history.
            throw new NotSupportedException("The messaging-table repair cannot be automatically rolled back without risking event loss.");
        }
    }
}
