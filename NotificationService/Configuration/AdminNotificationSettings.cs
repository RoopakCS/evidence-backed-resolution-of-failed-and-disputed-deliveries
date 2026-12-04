namespace NotificationService.Configuration;

public sealed class AdminNotificationSettings
{
    public int RepeatedFailureThreshold { get; set; } = 3;
    public List<AdminRecipient> Recipients { get; set; } = [];
    public sealed class AdminRecipient
    {
        public Guid UserId { get; set; }
        public string Email { get; set; } = "";
    }
}
