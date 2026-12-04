using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ShipmentManagementService.Migrations
{
    /// <inheritdoc />
    public partial class InstructionAudioVideo : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AudioUrl",
                table: "DeliveryInstructions",
                type: "varchar(2048)",
                maxLength: 2048,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "VideoUrl",
                table: "DeliveryInstructions",
                type: "varchar(2048)",
                maxLength: 2048,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AudioUrl",
                table: "DeliveryInstructions");

            migrationBuilder.DropColumn(
                name: "VideoUrl",
                table: "DeliveryInstructions");
        }
    }
}
