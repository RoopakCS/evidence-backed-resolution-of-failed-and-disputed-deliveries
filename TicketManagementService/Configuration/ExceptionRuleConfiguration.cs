using TicketManagementService.Models.Enums;

namespace TicketManagementService.Configuration;

/// <summary>
/// Typed representation of the JSON stored in ExceptionRule.Configuration.
/// Keeps rule thresholds configurable in the database without hardcoding or redeploying.
/// </summary>
public class ExceptionRuleConfiguration
{
    public int SchemaVersion { get; set; } = 1;

    /// <summary>
    /// Case-insensitive failure reasons that trigger this rule (e.g. "DamagedInTransit", "RefusedByRecipient").
    /// </summary>
    public List<string>? MatchFailureReasons { get; set; }

    /// <summary>
    /// Minimum number of failed delivery attempts for the shipment before this rule triggers.
    /// </summary>
    public int? MinFailedAttempts { get; set; }

    /// <summary>
    /// Optional flag allowing a rule to match any failed delivery attempt regardless of reason.
    /// </summary>
    public bool MatchAll { get; set; }

    /// <summary>
    /// TicketType assigned to automatically created tickets when this rule matches.
    /// </summary>
    public TicketType? TicketType { get; set; }
}
