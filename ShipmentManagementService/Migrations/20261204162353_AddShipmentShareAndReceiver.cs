using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ShipmentManagementService.Migrations
{
    /// <inheritdoc />
    public partial class AddShipmentShareAndReceiver : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "ReceiverClaimedAt",
                table: "Shipments",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReceiverId",
                table: "Shipments",
                type: "char(36)",
                nullable: true,
                collation: "ascii_general_ci");

            migrationBuilder.AddColumn<string>(
                name: "ShareToken",
                table: "Shipments",
                type: "varchar(64)",
                maxLength: 64,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<DateTime>(
                name: "ShareTokenCreatedAt",
                table: "Shipments",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Shipments_ReceiverId",
                table: "Shipments",
                column: "ReceiverId");

            migrationBuilder.CreateIndex(
                name: "IX_Shipments_ShareToken",
                table: "Shipments",
                column: "ShareToken",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Shipments_ReceiverId",
                table: "Shipments");

            migrationBuilder.DropIndex(
                name: "IX_Shipments_ShareToken",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "ReceiverClaimedAt",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "ReceiverId",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "ShareToken",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "ShareTokenCreatedAt",
                table: "Shipments");
        }
    }
}
