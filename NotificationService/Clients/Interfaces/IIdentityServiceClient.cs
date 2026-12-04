namespace NotificationService.Clients.Interfaces;

public sealed record UserContactInfo(string Email, string? FullName);

public interface IIdentityServiceClient
{
    Task<UserContactInfo?> GetUserContactAsync(
        Guid userId,
        CancellationToken cancellationToken = default);
}
