using DeliveryAttemptService.DTOs.Requests;
using DeliveryAttemptService.DTOs.Responses;
using DeliveryAttemptService.Services.Interfaces;
using DeliveryAttemptService.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DeliveryAttemptService.Controllers;

[ApiController]
[Route("api/evidence")]
[Authorize]
public class EvidenceController : ControllerBase
{
    private readonly IEvidenceService _evidenceService;

    private readonly TemporaryEvidenceService _temporary;
    public EvidenceController(IEvidenceService evidenceService, TemporaryEvidenceService temporary)
    {
        _evidenceService = evidenceService;
        _temporary = temporary;
    }

    [HttpPost("upload-url")]
    [Authorize(Roles = "Driver")]
    public async Task<ActionResult<CreateEvidenceUploadUrlResponse>> CreateUploadUrl(
        [FromBody] CreateEvidenceUploadUrlRequest request,
        CancellationToken ct)
    {
        var driverId = User.GetRequiredUserId();
        var response = await _temporary.Write(driverId, request.AttemptId, () => _evidenceService.CreateUploadUrlAsync(driverId, request, ct), ct);
        return StatusCode(StatusCodes.Status201Created, response);
    }

    [HttpPost("confirm")]
    [Authorize(Roles = "Driver")]
    public async Task<ActionResult<EvidenceResponse>> ConfirmUpload(
        [FromBody] ConfirmEvidenceUploadRequest request,
        CancellationToken ct)
    {
        var driverId = User.GetRequiredUserId();
        var response = await _temporary.WriteEvidence(driverId, request.EvidenceId, () => _evidenceService.ConfirmUploadAsync(driverId, request, ct), ct);
        return Ok(response);
    }

    [HttpDelete("{evidenceId:guid}")]
    [Authorize(Roles = "Driver")]
    public async Task<IActionResult> Delete(Guid evidenceId, CancellationToken ct)
    {
        await _temporary.Delete(User.GetRequiredUserId(), evidenceId, ct);
        return NoContent();
    }

    [HttpGet("attempt/{attemptId:guid}")]
    [Authorize(Roles = "Driver,SupportAgent,Administrator,Customer")]
    public async Task<ActionResult<List<EvidenceResponse>>> GetEvidenceByAttempt(
        Guid attemptId,
        CancellationToken ct)
    {
        var callerId = User.GetRequiredUserId();
        var callerRole = User.GetRequiredRole();
        var items = await _evidenceService.GetEvidenceByAttemptAsync(attemptId, callerId, callerRole, ct);
        return Ok(items);
    }
}
