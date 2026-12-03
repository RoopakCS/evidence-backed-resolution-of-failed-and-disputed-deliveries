namespace ShipmentManagementService.Services.Interfaces;

/// <summary>
/// Validates customer identity and active status against IdentityService.
/// </summary>
public interface IIdentityClient
{
    Task EnsureCustomerExistsAndActiveAsync(Guid customerId, CancellationToken ct = default);
}
