namespace TicketManagementService.Security;

public static class TicketRoles
{
    public const string Customer = "Customer";
    public const string Driver = "Driver";
    public const string SupportAgent = "SupportAgent";
    public const string Administrator = "Administrator";

    public const string SupportStaff = $"{SupportAgent},{Administrator}";
    public const string TicketCreators = $"{Customer},{SupportAgent},{Administrator}";
    public const string AllTicketParticipants = $"{Customer},{Driver},{SupportAgent},{Administrator}";
}
