namespace DeliveryAttemptService.Services.Interfaces;

/// <summary>
/// Verifies driver account status and verification state against the authoritative IdentityService.
/// </summary>
public interface IDriverVerificationClient
{
    Task EnsureDriverVerifiedAndActiveAsync(
        Guid driverId,
        CancellationToken ct = default);
}
