import { useState } from 'react';
import { ImageOff, Sparkles } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { Attachment, AttachmentContent, AttachmentDescription, AttachmentMedia, AttachmentTitle } from '../ui/attachment';
import { Bubble, BubbleContent } from '../ui/bubble';
import { Message, MessageAvatar, MessageContent, MessageHeader } from '../ui/message';
import type { ChatMessage, EvidenceAttachment } from '../../types/chat';
import { cn } from '../../lib/utils';

export function DocketAvatar() {
  return (
    <Avatar className="size-8" aria-hidden="true">
      <AvatarFallback className="[&_svg]:size-4"><Sparkles /></AvatarFallback>
    </Avatar>
  );
}

function EvidenceImage({ attachment, index }: { attachment: EvidenceAttachment; index: number }) {
  const [failed, setFailed] = useState(false);

  return (
    <Attachment orientation="vertical" state={failed ? 'error' : 'done'} className="w-full has-data-[slot=attachment-content]:w-full">
      <AttachmentMedia variant={failed ? 'icon' : 'image'} className="aspect-auto h-56 w-full sm:h-64">
        {failed ? <ImageOff aria-hidden="true" /> : (
          <img
            src={attachment.url}
            alt={`Delivery evidence photo ${index + 1} for this delivery attempt`}
            className="block h-full w-full max-w-full object-contain"
            style={{ objectFit: 'contain', maxWidth: '100%' }}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
          />
        )}
      </AttachmentMedia>
      <AttachmentContent className="w-full">
        <AttachmentTitle>Delivery evidence {index + 1}</AttachmentTitle>
        {failed && (
          <AttachmentDescription role="status" className="whitespace-normal">
            This image could not load. Its link may have expired. Ask for the delivery evidence again.
          </AttachmentDescription>
        )}
      </AttachmentContent>
    </Attachment>
  );
}

export function ChatMessageView({ message }: { message: ChatMessage }) {
  const isUser = message.sender === 0;

  return (
    <Message align={isUser ? 'end' : 'start'}>
      {!isUser && <MessageAvatar className="self-start"><DocketAvatar /></MessageAvatar>}
      <MessageContent>
        <MessageHeader>{isUser ? 'You' : 'Docket AI'}</MessageHeader>
        <Bubble
          variant={isUser ? 'secondary' : 'muted'}
          align={isUser ? 'end' : 'start'}
          className={cn(isUser ? 'max-w-[85%] sm:max-w-[min(75%,36rem)]' : 'w-full max-w-none')}
        >
          <BubbleContent className={cn(!isUser && 'w-full')}>
            {isUser ? <p className="whitespace-pre-wrap wrap-anywhere" dir="auto">{message.content}</p> : (
              <div className="assistant-markdown min-w-0 wrap-anywhere" dir="auto">
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  skipHtml
                  unwrapDisallowed
                  allowedElements={['p', 'strong', 'em', 'del', 'ul', 'ol', 'li', 'blockquote', 'br', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'code']}
                  components={{
                    a: ({ href, children }) => href && /^https?:\/\//i.test(href)
                      ? <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{children}</a>
                      : <span>{children}</span>,
                    table: ({ children }) => <div className="max-w-full overflow-x-auto"><table>{children}</table></div>,
                  }}
                >
                  {message.content}
                </Markdown>
              </div>
            )}
          </BubbleContent>
        </Bubble>
        {message.sender === 1 && !!message.attachments?.length && (
          <div aria-label="Delivery evidence images" className="grid w-full min-w-0 grid-cols-1 gap-docket-sm sm:grid-cols-2">
            {message.attachments.map((attachment, index) => (
              <EvidenceImage key={`${attachment.evidenceId}:${attachment.url}`} attachment={attachment} index={index} />
            ))}
          </div>
        )}
        {message.citations.length > 0 && (
          <ul aria-label="Sources" className="flex min-w-0 max-w-full flex-col gap-docket-xs text-xs wrap-anywhere text-muted-foreground">
            {message.citations.map((citation, index) => (
              <li key={`${citation.sourceId}-${index}`}>{citation.displayText}</li>
            ))}
          </ul>
        )}
      </MessageContent>
    </Message>
  );
}
