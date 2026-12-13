import { ImageGallery } from './ImageGallery';
import { FileText, MessageSquare } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Avatar, AvatarFallback } from '../ui/avatar';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Bubble, BubbleContent } from '../ui/bubble';
import { Message, MessageContent } from '../ui/message';
import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from '../ui/trace';
import { cn } from '../../lib/utils';
import type { ChatMessage } from '../../types/chat';

export function DocketAvatar() {
  return (
    <Avatar className="size-8" aria-hidden="true">
      <AvatarFallback className="[&_svg]:size-4"><MessageSquare /></AvatarFallback>
    </Avatar>
  );
}

export function ChatMessageView({ message }: { message: ChatMessage }) {
  const isUser = message.sender === 0;

  return (
    <Message align={isUser ? 'end' : 'start'}>
      <MessageContent>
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
                    table: ({ children }) => <Table>{children}</Table>,
                    thead: ({ children }) => <TableHeader>{children}</TableHeader>,
                    tbody: ({ children }) => <TableBody>{children}</TableBody>,
                    tr: ({ children }) => <TableRow>{children}</TableRow>,
                    th: ({ children }) => <TableHead>{children}</TableHead>,
                    td: ({ children }) => <TableCell>{children}</TableCell>,
                  }}
                >
                  {message.content}
                </Markdown>
              </div>
            )}
          </BubbleContent>
        </Bubble>
        {message.sender === 1 && !!message.attachments?.length && (
          <ImageGallery images={message.attachments} />
        )}
        {message.citations.length > 0 && (
          <Trace aria-label="Sources" role="list">
            {message.citations.map((citation, index) => (
              <TraceLine role="listitem" key={`${citation.sourceId}-${index}`} className="flex-wrap">
                <TraceIcon><FileText /></TraceIcon>
                <TraceTitle>{citation.displayText}</TraceTitle>
                {citation.retrievedAt && !Number.isNaN(Date.parse(citation.retrievedAt)) && <TraceDescription>
                  <time dateTime={citation.retrievedAt}>Checked {new Date(citation.retrievedAt).toLocaleString()}</time>
                </TraceDescription>}
              </TraceLine>
            ))}
          </Trace>
        )}
      </MessageContent>
    </Message>
  );
}
