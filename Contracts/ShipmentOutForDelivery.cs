namespace Contracts;

public sealed class ShipmentOutForDelivery
{
    public Guid EventId { get; init; }
    public DateTime OccurredAt { get; init; }
    public Guid ShipmentId { get; init; }
    public Guid CustomerId { get; init; }
    public string? TrackingNumber { get; init; }
}
