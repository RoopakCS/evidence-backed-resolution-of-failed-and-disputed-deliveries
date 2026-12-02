using System.Text.Json;
using System.Text.Json.Serialization;
using TicketManagementService.Configuration;
using TicketManagementService.DTOs.Requests;
using TicketManagementService.DTOs.Responses;
using TicketManagementService.Exceptions;
using TicketManagementService.Models;
using TicketManagementService.Repositories.Interfaces;
using TicketManagementService.Services.Interfaces;

namespace TicketManagementService.Services.Implementations;

public class ExceptionRuleService : IExceptionRuleService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly IExceptionRuleRepository _ruleRepository;
    private readonly ILogger<ExceptionRuleService> _logger;

    public ExceptionRuleService(
        IExceptionRuleRepository ruleRepository,
        ILogger<ExceptionRuleService> logger)
    {
        _ruleRepository = ruleRepository;
        _logger = logger;
    }

    public async Task<ExceptionRuleResponse> CreateRuleAsync(
        CreateExceptionRuleRequest request,
        Guid actorId,
        CancellationToken cancellationToken = default)
    {
        var normalizedName = request.Name.Trim();
        var existing = await _ruleRepository.GetByNameAsync(normalizedName, cancellationToken);
        if (existing is not null)
        {
            throw ServiceException.Conflict($"An exception rule named '{normalizedName}' already exists.");
        }

        ValidateConfigurationJson(request.Configuration);

        var now = DateTime.UtcNow;
        var rule = new ExceptionRule
        {
            Id = Guid.NewGuid(),
            Name = normalizedName,
            Description = request.Description.Trim(),
            RuleType = request.RuleType.Trim(),
            Configuration = request.Configuration.Trim(),
            Severity = request.Severity,
            Active = request.Active,
            CreatedAt = now,
            UpdatedAt = now,
            CreatedBy = actorId,
            UpdatedBy = actorId
        };

        await _ruleRepository.AddAsync(rule, cancellationToken);
        await _ruleRepository.SaveChangesAsync(cancellationToken);

        _logger.LogInformation(
            "Created exception rule {RuleName} ({RuleId}) by administrator {ActorId}",
            rule.Name, rule.Id, actorId);

        return MapToResponse(rule);
    }

    public async Task<IReadOnlyList<ExceptionRuleResponse>> GetRulesAsync(
        bool? activeOnly = null,
        CancellationToken cancellationToken = default)
    {
        var rules = await _ruleRepository.GetAllAsync(activeOnly, cancellationToken);
        return rules.Select(MapToResponse).ToList();
    }

    public async Task<ExceptionRuleResponse> GetRuleByIdAsync(
        Guid ruleId,
        CancellationToken cancellationToken = default)
    {
        var rule = await _ruleRepository.GetByIdAsync(ruleId, cancellationToken)
            ?? throw ServiceException.NotFound($"Exception rule {ruleId} was not found.");

        return MapToResponse(rule);
    }

    public async Task<ExceptionRuleResponse> UpdateRuleAsync(
        Guid ruleId,
        UpdateExceptionRuleRequest request,
        Guid actorId,
        CancellationToken cancellationToken = default)
    {
        var rule = await _ruleRepository.GetByIdAsync(ruleId, cancellationToken)
            ?? throw ServiceException.NotFound($"Exception rule {ruleId} was not found.");

        var normalizedName = request.Name.Trim();
        var existingByName = await _ruleRepository.GetByNameAsync(normalizedName, cancellationToken);
        if (existingByName is not null && existingByName.Id != ruleId)
        {
            throw ServiceException.Conflict($"Another exception rule named '{normalizedName}' already exists.");
        }

        ValidateConfigurationJson(request.Configuration);

        rule.Name = normalizedName;
        rule.Description = request.Description.Trim();
        rule.RuleType = request.RuleType.Trim();
        rule.Configuration = request.Configuration.Trim();
        rule.Severity = request.Severity;
        rule.Active = request.Active;
        rule.UpdatedAt = DateTime.UtcNow;
        rule.UpdatedBy = actorId;

        await _ruleRepository.SaveChangesAsync(cancellationToken);

        _logger.LogInformation(
            "Updated exception rule {RuleName} ({RuleId}) by administrator {ActorId}",
            rule.Name, rule.Id, actorId);

        return MapToResponse(rule);
    }

    public async Task<ExceptionRuleResponse> DeactivateRuleAsync(
        Guid ruleId,
        Guid actorId,
        CancellationToken cancellationToken = default)
    {
        var rule = await _ruleRepository.GetByIdAsync(ruleId, cancellationToken)
            ?? throw ServiceException.NotFound($"Exception rule {ruleId} was not found.");

        if (!rule.Active)
        {
            return MapToResponse(rule);
        }

        rule.Active = false;
        rule.UpdatedAt = DateTime.UtcNow;
        rule.UpdatedBy = actorId;

        await _ruleRepository.SaveChangesAsync(cancellationToken);

        _logger.LogInformation(
            "Deactivated exception rule {RuleName} ({RuleId}) by administrator {ActorId}",
            rule.Name, rule.Id, actorId);

        return MapToResponse(rule);
    }

    internal static ExceptionRuleConfiguration ValidateConfigurationJson(string configurationJson)
    {
        if (string.IsNullOrWhiteSpace(configurationJson))
        {
            throw ServiceException.BadRequest("Rule configuration JSON cannot be empty.");
        }

        ExceptionRuleConfiguration? config;
        try
        {
            config = JsonSerializer.Deserialize<ExceptionRuleConfiguration>(configurationJson, JsonOptions);
        }
        catch (JsonException ex)
        {
            throw ServiceException.BadRequest($"Invalid rule configuration JSON: {ex.Message}");
        }

        if (config is null)
        {
            throw ServiceException.BadRequest("Rule configuration JSON must represent a valid object.");
        }

        if (config.MinFailedAttempts.HasValue && config.MinFailedAttempts.Value < 1)
        {
            throw ServiceException.BadRequest("MinFailedAttempts must be at least 1.");
        }

        var hasReasons = config.MatchFailureReasons is { Count: > 0 }
            && config.MatchFailureReasons.Any(r => !string.IsNullOrWhiteSpace(r));

        if (!config.MatchAll && !hasReasons && !config.MinFailedAttempts.HasValue)
        {
            throw ServiceException.BadRequest(
                "Rule configuration must specify MatchFailureReasons, MinFailedAttempts, or MatchAll = true.");
        }

        return config;
    }

    private static ExceptionRuleResponse MapToResponse(ExceptionRule rule) => new()
    {
        Id = rule.Id,
        Name = rule.Name,
        Description = rule.Description,
        RuleType = rule.RuleType,
        Configuration = rule.Configuration,
        Severity = rule.Severity,
        Active = rule.Active,
        CreatedAt = rule.CreatedAt,
        UpdatedAt = rule.UpdatedAt,
        CreatedBy = rule.CreatedBy,
        UpdatedBy = rule.UpdatedBy
    };
}
