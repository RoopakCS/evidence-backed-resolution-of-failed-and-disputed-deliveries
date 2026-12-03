using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DeliveryAttemptService.Migrations
{
    /// <inheritdoc />
    public partial class AssignmentAndHubLifecycle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_DriverAssignments_ShipmentId",
                table: "DriverAssignments");

            migrationBuilder.AddColumn<DateTime>(
                name: "ClosedAt",
                table: "DriverAssignments",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ClosureReason",
                table: "DriverAssignments",
                type: "varchar(30)",
                maxLength: 30,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<Guid>(
                name: "CreatedByUserId",
                table: "DriverAssignments",
                type: "char(36)",
                nullable: true,
                collation: "ascii_general_ci");

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "DriverAssignments",
                type: "varchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Active")
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<int>(
                name: "Version",
                table: "DriverAssignments",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<Guid>(
                name: "AssignmentId",
                table: "DeliveryAttempts",
                type: "char(36)",
                nullable: true,
                collation: "ascii_general_ci");

            migrationBuilder.AddColumn<Guid>(
                name: "ActiveShipmentId",
                table: "DriverAssignments",
                type: "char(36)",
                nullable: true,
                computedColumnSql: "CASE WHEN `Status` = 'Active' THEN `ShipmentId` ELSE NULL END",
                stored: true,
                collation: "ascii_general_ci");

            migrationBuilder.CreateTable(
                name: "DispatchTransitions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "char(36)", nullable: false, collation: "ascii_general_ci"),
                    ShipmentId = table.Column<Guid>(type: "char(36)", nullable: false, collation: "ascii_general_ci"),
                    AssignmentId = table.Column<Guid>(type: "char(36)", nullable: false, collation: "ascii_general_ci"),
                    AttemptId = table.Column<Guid>(type: "char(36)", nullable: true, collation: "ascii_general_ci"),
                    ActorUserId = table.Column<Guid>(type: "char(36)", nullable: true, collation: "ascii_general_ci"),
                    Stage = table.Column<string>(type: "varchar(30)", maxLength: 30, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    Revision = table.Column<long>(type: "bigint", nullable: false),
                    OccurredAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DispatchTransitions", x => x.Id);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "ShipmentDispatches",
                columns: table => new
                {
                    ShipmentId = table.Column<Guid>(type: "char(36)", nullable: false, collation: "ascii_general_ci"),
                    LatestAssignmentId = table.Column<Guid>(type: "char(36)", nullable: false, collation: "ascii_general_ci"),
                    Stage = table.Column<string>(type: "varchar(30)", maxLength: 30, nullable: false)
                        .Annotation("MySql:CharSet", "utf8mb4"),
                    Revision = table.Column<long>(type: "bigint", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShipmentDispatches", x => x.ShipmentId);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateIndex(
                name: "IX_DriverAssignments_ActiveShipmentId",
                table: "DriverAssignments",
                column: "ActiveShipmentId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DriverAssignments_ShipmentId",
                table: "DriverAssignments",
                column: "ShipmentId");

            migrationBuilder.CreateIndex(
                name: "IX_DeliveryAttempts_AssignmentId",
                table: "DeliveryAttempts",
                column: "AssignmentId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DispatchTransitions_ShipmentId_Revision",
                table: "DispatchTransitions",
                columns: new[] { "ShipmentId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ShipmentDispatches_Stage",
                table: "ShipmentDispatches",
                column: "Stage");

            migrationBuilder.AddForeignKey(
                name: "FK_DeliveryAttempts_DriverAssignments_AssignmentId",
                table: "DeliveryAttempts",
                column: "AssignmentId",
                principalTable: "DriverAssignments",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            // Preserve legacy projection identities and every attempt. A legacy close time is the
            // last projection update (no historical device capture timestamps are rewritten).
            migrationBuilder.Sql("""
                UPDATE DriverAssignments
                SET Status = CASE WHEN DeliveryState IN ('Delivered', 'AttemptFailed') THEN 'Closed' ELSE 'Active' END,
                    ClosureReason = CASE WHEN DeliveryState = 'Delivered' THEN 'Delivered' WHEN DeliveryState = 'AttemptFailed' THEN 'DeliveryFailed' ELSE NULL END,
                    ClosedAt = CASE WHEN DeliveryState IN ('Delivered', 'AttemptFailed') THEN UpdatedAt ELSE NULL END,
                    Version = CASE WHEN DeliveryState IN ('Delivered', 'AttemptFailed') THEN 1 ELSE 0 END;
                INSERT INTO ShipmentDispatches (ShipmentId, LatestAssignmentId, Stage, Revision, UpdatedAt)
                SELECT ShipmentId, Id, CASE WHEN DeliveryState = 'Delivered' THEN 'Delivered' WHEN DeliveryState = 'AttemptFailed' THEN 'AwaitingReturn' ELSE 'Assigned' END, 1, UpdatedAt
                FROM DriverAssignments;
                INSERT INTO DispatchTransitions (Id, ShipmentId, AssignmentId, AttemptId, ActorUserId, Stage, Revision, OccurredAt)
                SELECT UUID(), ShipmentId, LatestAssignmentId, NULL, NULL, Stage, Revision, UpdatedAt FROM ShipmentDispatches;
                INSERT INTO OutboxMessages (Id, EventType, Payload, OccurredAt, ProcessedAt)
                SELECT Id, 'DeliveryLifecycleChanged', JSON_OBJECT('eventId', Id, 'shipmentId', ShipmentId, 'assignmentId', AssignmentId,
                    'attemptId', NULL, 'actorUserId', NULL, 'stage', Stage, 'revision', Revision,
                    'occurredAt', DATE_FORMAT(OccurredAt, '%Y-%m-%dT%H:%i:%s.%fZ')), OccurredAt, NULL
                FROM DispatchTransitions;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException("Lifecycle history is forward-only. Restore a reviewed backup for rollback; do not delete closed assignments or lifecycle receipts.");
        }
    }
}
