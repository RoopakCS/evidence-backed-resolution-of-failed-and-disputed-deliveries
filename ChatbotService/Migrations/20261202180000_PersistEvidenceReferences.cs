using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ChatbotService.Migrations;

public partial class PersistEvidenceReferences : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "EvidenceReferencesJson",
            table: "Messages",
            type: "longtext",
            nullable: true)
            .Annotation("MySql:CharSet", "utf8mb4");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "EvidenceReferencesJson", table: "Messages");
    }
}
