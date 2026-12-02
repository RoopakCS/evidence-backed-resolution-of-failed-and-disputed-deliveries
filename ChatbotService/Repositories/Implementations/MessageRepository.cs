using ChatbotService.Data;
using ChatbotService.Models;
using ChatbotService.Enums;
using ChatbotService.Repositories.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace ChatbotService.Repositories.Implementations;

public class MessageRepository : IMessageRepository
{
    private readonly ChatbotDbContext _context;

    public MessageRepository(ChatbotDbContext context)
    {
        _context = context;
    }

    public async Task<List<Message>> GetHistoryPageAsync(
        Guid conversationId,
        int pageSize,
        Guid? beforeMessageId,
        CancellationToken cancellationToken = default)
    {
        var query = _context.Messages.AsNoTracking()
            .Where(m => m.ConversationId == conversationId && m.Sender != MessageSender.Tool);

        if (beforeMessageId.HasValue)
        {
            // Scope the cursor lookup to the authenticated customer's conversation too.
            var cursor = await query.FirstOrDefaultAsync(m => m.Id == beforeMessageId.Value, cancellationToken);
            if (cursor == null) return [];
            query = query.Where(m => m.CreatedAt < cursor.CreatedAt
                || (m.CreatedAt == cursor.CreatedAt && m.Id.CompareTo(cursor.Id) < 0));
        }

        // Fetch one extra row to determine exhaustion without a separate count query.
        return await query.OrderByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id)
            .Take(pageSize + 1).ToListAsync(cancellationToken);
    }

    public async Task<Message> CreateAsync(
        Message message,
        CancellationToken cancellationToken = default)
    {
        await _context.Messages.AddAsync(message, cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);

        return message;
    }

    public async Task<List<Message>> GetByConversationIdAsync(
        Guid conversationId,
        CancellationToken cancellationToken = default)
    {
        return await _context.Messages
            .Where(m => m.ConversationId == conversationId)
            .OrderBy(m => m.CreatedAt)
            .ToListAsync(cancellationToken);
    }
}
