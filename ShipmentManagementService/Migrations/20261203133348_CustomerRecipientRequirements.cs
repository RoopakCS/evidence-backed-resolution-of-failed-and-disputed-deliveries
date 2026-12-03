using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ShipmentManagementService.Migrations
{
    /// <inheritdoc />
    public partial class CustomerRecipientRequirements : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "AllowAlternateRecipient",
                table: "Shipments",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "RequireRecipientIdVerification",
                table: "Shipments",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "RequireRecipientSignature",
                table: "Shipments",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AllowAlternateRecipient",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "RequireRecipientIdVerification",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "RequireRecipientSignature",
                table: "Shipments");
        }
    }
}
