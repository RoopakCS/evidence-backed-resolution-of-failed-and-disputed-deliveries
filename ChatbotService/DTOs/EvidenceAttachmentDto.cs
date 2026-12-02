namespace ChatbotService.DTOs;

public sealed class EvidenceAttachmentDto
{
    public Guid EvidenceId { get; init; }
    public Guid AttemptId { get; init; }
    public string MediaType { get; init; } = string.Empty;
    public string Url { get; init; } = string.Empty;
}
