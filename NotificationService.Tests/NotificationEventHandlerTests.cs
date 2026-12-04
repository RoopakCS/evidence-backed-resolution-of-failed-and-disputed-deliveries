using Contracts;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using NotificationService.Clients.Interfaces;
using NotificationService.Configuration;
using NotificationService.Models;
using NotificationService.Models.Enums;
using NotificationService.Repositories.Interfaces;
using NotificationService.Services.Implementations;
using NotificationService.Services.Interfaces;
using Xunit;

namespace NotificationService.Tests;

public class NotificationEventHandlerTests
{
    private readonly Mock<IProcessedEventRepository> _processedEventRepo = new();
    private readonly Mock<IShipmentServiceClient> _shipmentClient = new();
    private readonly Mock<IIdentityServiceClient> _identityClient = new();
    private readonly Mock<IPreferenceRepository> _preferenceRepo = new();
    private readonly Mock<INotificationRepository> _notificationRepo = new();
    private readonly IEmailTemplateService _templateService = new EmailTemplateService();
    private readonly Mock<IEmailService> _emailService = new();
    private readonly NotificationEventHandler _sut;

    public NotificationEventHandlerTests()
    {
        _sut = new NotificationEventHandler(
            _processedEventRepo.Object,
            _shipmentClient.Object,
            _identityClient.Object,
            _preferenceRepo.Object,
            _notificationRepo.Object,
            _templateService,
            _emailService.Object,
            NullLogger<NotificationEventHandler>.Instance);
    }

    private void SetupValidRecipient(Guid shipmentId, Guid customerId, string email = "customer@example.com")
    {
        _processedEventRepo
            .Setup(r => r.ExistsAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);
        _shipmentClient
            .Setup(c => c.GetCustomerIdByShipmentAsync(shipmentId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(customerId);
        _identityClient
            .Setup(c => c.GetUserContactAsync(customerId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new UserContactInfo(email, "Test Customer"));
        _emailService
            .Setup(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(EmailSendResult.Succeeded("msg-123"));
    }

    [Fact]
    public async Task HandleShipmentInstructionUpdatedAsync_SendsExpectedEmail()
    {
        var shipmentId = Guid.NewGuid();
        var customerId = Guid.NewGuid();
        SetupValidRecipient(shipmentId, customerId);

        EmailMessage? sent = null;
        _emailService
            .Setup(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()))
            .Callback<EmailMessage, CancellationToken>((m, _) => sent = m)
            .ReturnsAsync(EmailSendResult.Succeeded("msg-1"));

        await _sut.HandleShipmentInstructionUpdatedAsync(new ShipmentInstructionUpdated
        {
            EventId = Guid.NewGuid(),
            OccurredAt = DateTime.UtcNow,
            ShipmentId = shipmentId,
            InstructionId = Guid.NewGuid(),
            State = "Active"
        });

        Assert.NotNull(sent);
        Assert.Equal("Your delivery instructions have been updated", sent!.Subject);
        Assert.Equal("customer@example.com", sent.ToEmail);
    }

    [Fact]
    public async Task HandleDeliveryAttemptCompletedAsync_SendsExpectedEmail()
    {
        var shipmentId = Guid.NewGuid();
        SetupValidRecipient(shipmentId, Guid.NewGuid());

        EmailMessage? sent = null;
        _emailService
            .Setup(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()))
            .Callback<EmailMessage, CancellationToken>((m, _) => sent = m)
            .ReturnsAsync(EmailSendResult.Succeeded("msg-2"));

        await _sut.HandleDeliveryAttemptCompletedAsync(new DeliveryAttemptCompleted
        {
            EventId = Guid.NewGuid(),
            OccurredAt = DateTime.UtcNow,
            AttemptId = Guid.NewGuid(),
            ShipmentId = shipmentId
        });

        Assert.NotNull(sent);
        Assert.Equal("Your shipment has been delivered", sent!.Subject);
    }

    [Fact]
    public async Task HandleDeliveryAttemptFailedAsync_SendsExpectedEmail()
    {
        var shipmentId = Guid.NewGuid();
        SetupValidRecipient(shipmentId, Guid.NewGuid());

        EmailMessage? sent = null;
        _emailService
            .Setup(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()))
            .Callback<EmailMessage, CancellationToken>((m, _) => sent = m)
            .ReturnsAsync(EmailSendResult.Succeeded("msg-3"));

        await _sut.HandleDeliveryAttemptFailedAsync(new DeliveryAttemptFailed
        {
            EventId = Guid.NewGuid(),
            OccurredAt = DateTime.UtcNow,
            AttemptId = Guid.NewGuid(),
            ShipmentId = shipmentId,
            Reason = "Recipient unavailable"
        });

        Assert.NotNull(sent);
        Assert.Equal("Delivery attempt unsuccessful", sent!.Subject);
        Assert.Contains("Recipient unavailable", sent.PlainTextBody);
    }

    [Fact]
    public async Task HandleTicketCreatedAsync_SendsExpectedEmail()
    {
        var shipmentId = Guid.NewGuid();
        SetupValidRecipient(shipmentId, Guid.NewGuid());

        EmailMessage? sent = null;
        _emailService
            .Setup(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()))
            .Callback<EmailMessage, CancellationToken>((m, _) => sent = m)
            .ReturnsAsync(EmailSendResult.Succeeded("msg-4"));

        await _sut.HandleTicketCreatedAsync(new TicketCreated
        {
            EventId = Guid.NewGuid(),
            OccurredAt = DateTime.UtcNow,
            TicketId = Guid.NewGuid(),
            ShipmentId = shipmentId,
            Source = "AutoRule",
            Severity = "High"
        });

        Assert.NotNull(sent);
        Assert.Equal("Your support ticket has been created", sent!.Subject);
    }

    [Fact]
    public async Task HandleTicketStatusUpdatedAsync_SendsExpectedEmail()
    {
        var shipmentId = Guid.NewGuid();
        SetupValidRecipient(shipmentId, Guid.NewGuid());

        EmailMessage? sent = null;
        _emailService
            .Setup(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()))
            .Callback<EmailMessage, CancellationToken>((m, _) => sent = m)
            .ReturnsAsync(EmailSendResult.Succeeded("msg-5"));

        await _sut.HandleTicketStatusUpdatedAsync(new TicketStatusUpdated
        {
            EventId = Guid.NewGuid(),
            OccurredAt = DateTime.UtcNow,
            TicketId = Guid.NewGuid(),
            ShipmentId = shipmentId,
            NewStatus = "Resolved"
        });

        Assert.NotNull(sent);
        Assert.Equal("Your support ticket status has changed", sent!.Subject);
        Assert.Contains("Resolved", sent.PlainTextBody);
    }

    [Fact]
    public async Task HandleEvent_DoesNotSendEmail_WhenEmailPreferenceIsDisabled()
    {
        var shipmentId = Guid.NewGuid();
        var customerId = Guid.NewGuid();
        SetupValidRecipient(shipmentId, customerId);

        _preferenceRepo
            .Setup(r => r.GetByUserAndChannelAsync(customerId, NotificationChannel.Email, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new NotificationPreference
            {
                UserId = customerId,
                Channel = NotificationChannel.Email,
                Enabled = false
            });

        await _sut.HandleDeliveryAttemptCompletedAsync(new DeliveryAttemptCompleted
        {
            EventId = Guid.NewGuid(),
            OccurredAt = DateTime.UtcNow,
            AttemptId = Guid.NewGuid(),
            ShipmentId = shipmentId
        });

        _emailService.Verify(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task HandleEvent_RecordsFailedDelivery_WhenRecipientEmailMissing()
    {
        var shipmentId = Guid.NewGuid();
        var customerId = Guid.NewGuid();
        _processedEventRepo.Setup(r => r.ExistsAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(false);
        _shipmentClient.Setup(c => c.GetCustomerIdByShipmentAsync(shipmentId, It.IsAny<CancellationToken>())).ReturnsAsync(customerId);
        _identityClient.Setup(c => c.GetUserContactAsync(customerId, It.IsAny<CancellationToken>())).ReturnsAsync((UserContactInfo?)null);

        NotificationDelivery? recorded = null;
        _notificationRepo
            .Setup(r => r.AddDeliveryAsync(It.IsAny<NotificationDelivery>(), It.IsAny<CancellationToken>()))
            .Callback<NotificationDelivery, CancellationToken>((d, _) => recorded = d)
            .Returns(Task.CompletedTask);

        await _sut.HandleDeliveryAttemptCompletedAsync(new DeliveryAttemptCompleted
        {
            EventId = Guid.NewGuid(),
            OccurredAt = DateTime.UtcNow,
            AttemptId = Guid.NewGuid(),
            ShipmentId = shipmentId
        });

        _emailService.Verify(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()), Times.Never);
        Assert.NotNull(recorded);
        Assert.Equal(DeliveryStatus.Failed, recorded!.Status);
    }

    [Fact]
    public async Task HandleEvent_RecordsFailedDelivery_WhenEmailProviderFails()
    {
        var shipmentId = Guid.NewGuid();
        SetupValidRecipient(shipmentId, Guid.NewGuid());
        _emailService
            .Setup(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(EmailSendResult.Failed("SMTP connection refused", isTransient: true));

        NotificationDelivery? recorded = null;
        _notificationRepo
            .Setup(r => r.AddDeliveryAsync(It.IsAny<NotificationDelivery>(), It.IsAny<CancellationToken>()))
            .Callback<NotificationDelivery, CancellationToken>((d, _) => recorded = d)
            .Returns(Task.CompletedTask);

        await _sut.HandleDeliveryAttemptCompletedAsync(new DeliveryAttemptCompleted
        {
            EventId = Guid.NewGuid(),
            OccurredAt = DateTime.UtcNow,
            AttemptId = Guid.NewGuid(),
            ShipmentId = shipmentId
        });

        Assert.NotNull(recorded);
        Assert.Equal(DeliveryStatus.Failed, recorded!.Status);
        Assert.Equal("SMTP connection refused", recorded.LastError);
        Assert.Equal(1, recorded.Attempts);
    }

    [Fact]
    public async Task HandleEvent_SkipsProcessing_WhenEventIsDuplicate()
    {
        var eventId = Guid.NewGuid();
        _processedEventRepo
            .Setup(r => r.ExistsAsync(eventId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        await _sut.HandleDeliveryAttemptCompletedAsync(new DeliveryAttemptCompleted
        {
            EventId = eventId,
            OccurredAt = DateTime.UtcNow,
            AttemptId = Guid.NewGuid(),
            ShipmentId = Guid.NewGuid()
        });

        _shipmentClient.Verify(c => c.GetCustomerIdByShipmentAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
        _emailService.Verify(s => s.SendAsync(It.IsAny<EmailMessage>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task MailKitEmailService_ReturnsPermanentFailure_WhenEmailIsInvalid()
    {
        var service = new MailKitEmailService(
            Options.Create(new EmailSettings { SmtpHost = "smtp.example.com", FromEmail = "noreply@docket.local" }),
            NullLogger<MailKitEmailService>.Instance);

        var result = await service.SendAsync(new EmailMessage
        {
            ToEmail = "not-an-email",
            Subject = "Test",
            HtmlBody = "<p>Test</p>",
            PlainTextBody = "Test"
        });

        Assert.False(result.Success);
        Assert.False(result.IsTransient);
        Assert.Equal("Invalid recipient email address.", result.ErrorMessage);
    }
}
