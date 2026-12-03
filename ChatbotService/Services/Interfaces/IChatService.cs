using ChatbotService.DTOs;

namespace ChatbotService.Services.Interfaces;

public interface IChatService
{
    Task<ChatHistoryResponse> GetHistoryPageAsync(
        Guid customerId,
        int pageSize,
        Guid? beforeMessageId,
        string accessToken,
        CancellationToken cancellationToken = default);

    Task<SendMessageResponse> SendMessageAsync(
        Guid customerId,
        SendMessageRequest request,
        string accessToken,
        CancellationToken cancellationToken = default);

    Task<SendMessageResponse> SendMessageAsync(
        Guid customerId,
        SendMessageRequest request,
        string accessToken,
        Func<ToolExecutionEvent, Task>? onToolStatus,
        CancellationToken cancellationToken = default);

    Task<ChatHistoryResponse> GetHistoryAsync(
        Guid customerId,
        string accessToken,
        CancellationToken cancellationToken = default);
}
