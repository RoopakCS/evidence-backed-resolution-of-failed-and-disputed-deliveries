using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DeliveryAttemptService.Migrations
{
    /// <inheritdoc />
    public partial class SmartDeliveryEvidence : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CaptureId",
                table: "Evidence",
                type: "char(36)",
                nullable: true,
                collation: "ascii_general_ci");

            migrationBuilder.AddColumn<bool>(
                name: "DeletionRequested",
                table: "Evidence",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<double>(
                name: "Latitude",
                table: "Evidence",
                type: "double",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "Longitude",
                table: "Evidence",
                type: "double",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "AllowAlternateRecipient",
                table: "DriverAssignments",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "RequireRecipientIdVerification",
                table: "DriverAssignments",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "RequireRecipientSignature",
                table: "DriverAssignments",
                type: "tinyint(1)",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "AlternateRecipientName",
                table: "DeliveryAttempts",
                type: "varchar(150)",
                maxLength: 150,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "AlternateRecipientRelationship",
                table: "DeliveryAttempts",
                type: "varchar(100)",
                maxLength: 100,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "ContactAttemptMethod",
                table: "DeliveryAttempts",
                type: "varchar(40)",
                maxLength: 40,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "ContactAttemptOutcome",
                table: "DeliveryAttempts",
                type: "varchar(40)",
                maxLength: 40,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "DocumentCategory",
                table: "DeliveryAttempts",
                type: "varchar(40)",
                maxLength: 40,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "DraftRequestJson",
                table: "DeliveryAttempts",
                type: "json",
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "FailureSubReason",
                table: "DeliveryAttempts",
                type: "varchar(60)",
                maxLength: 60,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "Handover",
                table: "DeliveryAttempts",
                type: "varchar(30)",
                maxLength: 30,
                nullable: false,
                defaultValue: "NamedRecipient")
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<DateTime>(
                name: "LastDraftActivityAt",
                table: "DeliveryAttempts",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "SignatureStrokeCount",
                table: "DeliveryAttempts",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "SubmissionStatus",
                table: "DeliveryAttempts",
                type: "varchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Submitted")
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<DateTime>(
                name: "SubmittedAt",
                table: "DeliveryAttempts",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "VerificationRecordedAt",
                table: "DeliveryAttempts",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "VerificationResult",
                table: "DeliveryAttempts",
                type: "varchar(30)",
                maxLength: 30,
                nullable: false,
                defaultValue: "NotPerformed")
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<int>(
                name: "Version",
                table: "DeliveryAttempts",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.Sql("UPDATE DeliveryAttempts SET SubmittedAt = CreatedAt");

            migrationBuilder.CreateIndex(
                name: "IX_Evidence_AttemptId_CaptureId",
                table: "Evidence",
                columns: new[] { "AttemptId", "CaptureId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Evidence_AttemptId_CaptureId",
                table: "Evidence");

            migrationBuilder.DropColumn(
                name: "CaptureId",
                table: "Evidence");

            migrationBuilder.DropColumn(
                name: "DeletionRequested",
                table: "Evidence");

            migrationBuilder.DropColumn(
                name: "Latitude",
                table: "Evidence");

            migrationBuilder.DropColumn(
                name: "Longitude",
                table: "Evidence");

            migrationBuilder.DropColumn(
                name: "AllowAlternateRecipient",
                table: "DriverAssignments");

            migrationBuilder.DropColumn(
                name: "RequireRecipientIdVerification",
                table: "DriverAssignments");

            migrationBuilder.DropColumn(
                name: "RequireRecipientSignature",
                table: "DriverAssignments");

            migrationBuilder.DropColumn(
                name: "AlternateRecipientName",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "AlternateRecipientRelationship",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "ContactAttemptMethod",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "ContactAttemptOutcome",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "DocumentCategory",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "DraftRequestJson",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "FailureSubReason",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "Handover",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "LastDraftActivityAt",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "SignatureStrokeCount",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "SubmissionStatus",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "SubmittedAt",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "VerificationRecordedAt",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "VerificationResult",
                table: "DeliveryAttempts");

            migrationBuilder.DropColumn(
                name: "Version",
                table: "DeliveryAttempts");
        }
    }
}
