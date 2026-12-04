namespace Contracts;

public class DriverAccountEvent
{
    public Guid EventId { get; init; }
    public DateTime OccurredAt { get; init; }
    public Guid UserId { get; init; }
    public string Email { get; init; } = "";
    public string FullName { get; init; } = "";
    public string? ActionUrl { get; init; }
    public DateTime? ExpiresAt { get; init; }
}
public sealed class DriverCreated : DriverAccountEvent;
public sealed class DriverActivated : DriverAccountEvent;
public sealed class DriverPasswordReset : DriverAccountEvent;
