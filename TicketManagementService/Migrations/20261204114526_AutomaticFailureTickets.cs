using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TicketManagementService.Migrations
{
    /// <inheritdoc />
    public partial class AutomaticFailureTickets : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "BlocksDelivery",
                table: "Tickets",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "NextAction",
                table: "Tickets",
                type: "varchar(30)",
                maxLength: 30,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateTable(
                name: "FailureEvaluationReceipts",
                columns: table => new
                {
                    AttemptId = table.Column<Guid>(type: "char(36)", nullable: false, collation: "ascii_general_ci"),
                    ShipmentId = table.Column<Guid>(type: "char(36)", nullable: false, collation: "ascii_general_ci"),
                    EventId = table.Column<Guid>(type: "char(36)", nullable: false, collation: "ascii_general_ci"),
                    ProcessedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FailureEvaluationReceipts", x => x.AttemptId);
                })
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.InsertData(
                table: "ExceptionRules",
                columns: new[] { "Id", "Active", "Configuration", "CreatedAt", "CreatedBy", "Description", "Name", "RuleType", "Severity", "UpdatedAt", "UpdatedBy" },
                values: new object[] { new Guid("c8e802f3-04b4-4c94-985e-0bca95ed3101"), true, "{\"MatchFailureReasons\":[\"AddressIssue\",\"AccessBlocked\",\"RecipientRefused\",\"Other\"]}", new DateTime(2026, 12, 4, 0, 0, 0, 0, DateTimeKind.Utc), new Guid("00000000-0000-0000-0000-000000000000"), "Hold delivery for address, access, refusal and other failures until a next action is recorded.", "Delivery issue requires resolution", "BlockingDeliveryFailure", "High", new DateTime(2026, 12, 4, 0, 0, 0, 0, DateTimeKind.Utc), new Guid("00000000-0000-0000-0000-000000000000") });

            migrationBuilder.CreateIndex(
                name: "IX_FailureEvaluationReceipts_EventId",
                table: "FailureEvaluationReceipts",
                column: "EventId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FailureEvaluationReceipts");

            migrationBuilder.DeleteData(
                table: "ExceptionRules",
                keyColumn: "Id",
                keyValue: new Guid("c8e802f3-04b4-4c94-985e-0bca95ed3101"));

            migrationBuilder.DropColumn(
                name: "BlocksDelivery",
                table: "Tickets");

            migrationBuilder.DropColumn(
                name: "NextAction",
                table: "Tickets");
        }
    }
}
