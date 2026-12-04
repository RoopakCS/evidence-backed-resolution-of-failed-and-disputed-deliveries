using Docket.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NotificationService.DTOs.Requests;
using NotificationService.DTOs.Responses;
using NotificationService.Exceptions;
using NotificationService.Repositories.Interfaces;

namespace NotificationService.Controllers;

[ApiController]
[Route("api/notifications")]
[Authorize(Policy = "AuthenticatedUser")]
public class NotificationsController : ControllerBase
{
    private readonly INotificationRepository _notificationRepository;

    public NotificationsController(INotificationRepository notificationRepository)
    {
        _notificationRepository = notificationRepository;
    }

    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetNotifications(
        [FromQuery] bool unreadOnly = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (page < 1) page = 1;
        if (pageSize < 1) pageSize = 20;
        if (pageSize > 100) pageSize = 100;

        var userId = GetAuthenticatedUserId();
        var (items, totalCount) = await _notificationRepository.GetByUserIdAsync(
            userId, unreadOnly, page, pageSize, cancellationToken);

        var responses = items.Select(n => new NotificationResponse
        {
            Id = n.Id,
            Title = n.Title,
            Body = n.Body,
            NotificationType = n.NotificationType,
            RelatedEntityId = n.RelatedEntityId,
            RelatedEntityType = n.RelatedEntityType,
            IsRead = n.ReadAt.HasValue,
            CreatedAt = n.CreatedAt
        }).ToList();

        return Ok(new
        {
            items = responses,
            totalCount,
            page,
            pageSize
        });
    }

    [HttpGet("unread-count")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetUnreadCount(CancellationToken cancellationToken = default)
    {
        var userId = GetAuthenticatedUserId();
        var unreadCount = await _notificationRepository.GetUnreadCountAsync(userId, cancellationToken);
        return Ok(new { unreadCount });
    }

    [HttpPatch("read")]
    [ProducesResponseType(typeof(NotificationResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<NotificationResponse>> MarkAsRead(
        [FromBody] MarkNotificationReadRequest request,
        CancellationToken cancellationToken = default)
    {
        var userId = GetAuthenticatedUserId();
        var notification = await _notificationRepository.GetByIdAsync(request.NotificationId, cancellationToken)
            ?? throw ServiceException.NotFound($"Notification '{request.NotificationId}' was not found.");

        if (notification.UserId != userId)
            throw ServiceException.Forbidden("You do not have access to this notification.");

        if (notification.ReadAt is null)
        {
            notification.ReadAt = DateTime.UtcNow;
            await _notificationRepository.SaveChangesAsync(cancellationToken);
        }

        return Ok(new NotificationResponse
        {
            Id = notification.Id,
            Title = notification.Title,
            Body = notification.Body,
            NotificationType = notification.NotificationType,
            RelatedEntityId = notification.RelatedEntityId,
            RelatedEntityType = notification.RelatedEntityType,
            IsRead = notification.ReadAt.HasValue,
            CreatedAt = notification.CreatedAt
        });
    }

    [HttpPatch("read-all")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> MarkAllAsRead(CancellationToken cancellationToken = default)
    {
        var userId = GetAuthenticatedUserId();
        var updatedCount = await _notificationRepository.MarkAllAsReadAsync(
            userId, DateTime.UtcNow, cancellationToken);
        return Ok(new { updatedCount });
    }

    [HttpGet("{id:guid}/deliveries")]
    [ProducesResponseType(typeof(IReadOnlyList<DeliveryStatusResponse>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<DeliveryStatusResponse>>> GetDeliveries(
        Guid id,
        CancellationToken cancellationToken = default)
    {
        var userId = GetAuthenticatedUserId();
        var notification = await _notificationRepository.GetByIdWithDeliveriesAsync(id, cancellationToken)
            ?? throw ServiceException.NotFound($"Notification '{id}' was not found.");

        if (notification.UserId != userId)
            throw ServiceException.Forbidden("You do not have access to this notification.");

        var deliveries = notification.Deliveries
            .Select(d => new DeliveryStatusResponse
            {
                Id = d.Id,
                NotificationId = d.NotificationId,
                Channel = d.Channel,
                Status = d.Status,
                Attempts = d.Attempts,
                LastAttemptAt = d.LastAttemptAt,
                DeliveredAt = d.DeliveredAt
            })
            .ToList();

        return Ok(deliveries);
    }

    private Guid GetAuthenticatedUserId()
    {
        var rawUserId = User.GetUserId();
        if (!Guid.TryParse(rawUserId, out var userId))
        {
            throw ServiceException.Unauthorized("Authenticated user identifier is missing or invalid.");
        }

        return userId;
    }
}
