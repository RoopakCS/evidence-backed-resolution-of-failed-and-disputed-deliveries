import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, Package, Send, ShieldCheck, Sparkles, Truck } from 'lucide-react';
import { ChatApiError, getChatErrorMessage, getChatHistory, sendChatMessageStream } from '../api/chatApi';
import { ChatMessageView, DocketAvatar } from '../components/chat/ChatMessage';
import { ChatAutoScroll } from '../components/chat/ChatAutoScroll';
import { PortalHeader } from '../components/PortalHeader';
import { Alert } from '../components/ui/alert';
import { Bubble, BubbleContent } from '../components/ui/bubble';
import { Button } from '../components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../components/ui/empty';
import { InputGroup, InputGroupAddon, InputGroupTextarea } from '../components/ui/input-group';
import { Message, MessageAvatar, MessageContent, MessageHeader } from '../components/ui/message';
import {
  MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem,
  MessageScrollerProvider, MessageScrollerViewport,
} from '../components/ui/message-scroller';
import { Skeleton } from '../components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../components/ui/tooltip';
import { Trace, TraceIcon, TraceLine, TraceTitle } from '../components/ui/trace';
import { pickStatusMessage } from '../lib/chatActivity';
import type { LoginResponse } from '../types/auth';
import type { ChatMessage } from '../types/chat';
import { prependChatMessages } from '../types/chat';

interface AIAssistantPageProps {
  session: LoginResponse;
  onSignOut: () => Promise<void>;
}

type DisplayMessage = ChatMessage & { viewId?: string };

const suggestions = [
  { label: 'Show my shipments', message: 'Show my shipments.', icon: Package },
  { label: 'Check delivery attempts', message: 'Check delivery attempts.', icon: Truck },
  { label: 'Get delivery instructions', message: 'Get delivery instructions.', icon: ShieldCheck },
] as const;

function readDraft(key: string): string {
  try { return sessionStorage.getItem(key) ?? ''; } catch { return ''; }
}

export function AIAssistantPage({ session, onSignOut }: AIAssistantPageProps) {
  // Retain only this customer's draft across a refresh/login interruption, not a second transcript.
  const draftKey = `docket_assistant_draft:${session.user.id}`;
  const [draft, setDraft] = useState(() => readDraft(draftKey));
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [historyState, setHistoryState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [historyReload, setHistoryReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [needsReconciliation, setNeedsReconciliation] = useState(false);
  const [activity, setActivity] = useState<string | null>(null);
  const [sendCount, setSendCount] = useState(0);
  const lastActivity = useRef<string | null>(null);
  const inFlight = useRef(false);
  const sendController = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const olderController = useRef<AbortController | null>(null);
  const lastScrollTop = useRef(0);

  useEffect(() => {
    const viewport = window.visualViewport;
    const mobile = window.matchMedia('(max-width: 63.999rem)');
    const page = pageRef.current;
    if (!viewport || !page) return;

    // Mobile keyboards can shrink/pan the visual viewport without changing dvh.
    // Keep the whole flex layout inside that viewport; MessageScroller owns scrolling.
    const updateViewport = () => {
      if (mobile.matches) {
        page.style.setProperty('--assistant-height', `${viewport.height}px`);
        page.style.setProperty('--assistant-top', `${viewport.offsetTop}px`);
      } else {
        page.style.removeProperty('--assistant-height');
        page.style.removeProperty('--assistant-top');
      }
    };
    updateViewport();
    viewport.addEventListener('resize', updateViewport);
    viewport.addEventListener('scroll', updateViewport);
    mobile.addEventListener('change', updateViewport);
    return () => {
      viewport.removeEventListener('resize', updateViewport);
      viewport.removeEventListener('scroll', updateViewport);
      mobile.removeEventListener('change', updateViewport);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const history = await getChatHistory(controller.signal);
        if (controller.signal.aborted) return;
        // Tool entries are internal; the public conversation displays only customer/assistant text.
        setMessages(history.messages.filter((message) => message.sender !== 2));
        setOlderCursor(history.nextBeforeMessageId ?? null);
        setOlderError(null);
        setHistoryState('ready');
        setNeedsReconciliation(false);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(getChatErrorMessage(loadError));
        setAuthRequired(loadError instanceof ChatApiError && loadError.statusCode === 401);
        setHistoryState('error');
      }
    })();
    return () => {
      controller.abort();
      olderController.current?.abort();
      olderController.current = null;
    };
  }, [historyReload]);

  useEffect(() => () => { sendController.current?.abort(); }, []);

  const storeDraft = (value: string) => {
    setDraft(value);
    try {
      if (value) sessionStorage.setItem(draftKey, value);
      else sessionStorage.removeItem(draftKey);
    } catch { /* The in-memory draft still works when browser storage is unavailable. */ }
  };

  const reloadHistory = () => {
    if (inFlight.current) return;
    setError(null);
    setAuthRequired(false);
    setHistoryState('loading');
    setLoadingOlder(false);
    setHistoryReload((value) => value + 1);
  };

  const loadOlder = async () => {
    if (!olderCursor || olderController.current || historyState !== 'ready') return;
    const controller = new AbortController();
    olderController.current = controller;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const page = await getChatHistory(controller.signal, olderCursor);
      if (controller.signal.aborted) return;
      setMessages((current) => prependChatMessages(page.messages, current));
      setOlderCursor(page.nextBeforeMessageId ?? null);
    } catch (loadError) {
      if (!controller.signal.aborted) setOlderError(getChatErrorMessage(loadError));
    } finally {
      if (olderController.current === controller) {
        olderController.current = null;
        setLoadingOlder(false);
      }
    }
  };

  const sendMessage = async (text: string) => {
    const content = text.trim();
    if (!content || inFlight.current || historyState !== 'ready' || needsReconciliation) return;
    inFlight.current = true;
    const controller = new AbortController();
    sendController.current = controller;
    const optimisticId = `pending-${crypto.randomUUID()}`;
    setError(null);
    setAuthRequired(false);
    // Save before the request: the existing auth flow can redirect on a failed refresh.
    try { sessionStorage.setItem(draftKey, text); } catch { /* Optional draft recovery. */ }
    setDraft('');
    setMessages((current) => [...current, {
      id: optimisticId, sender: 0, content, createdAt: new Date().toISOString(), citations: [],
    }]);
    const initialStatus = pickStatusMessage('thinking', lastActivity.current);
    lastActivity.current = initialStatus;
    setActivity(initialStatus);
    setSendCount((count) => count + 1);
    inputRef.current?.focus();

    try {
      const response = await sendChatMessageStream(
        content,
        (statusEvent) => {
          if (controller.signal.aborted) return;
          const category = statusEvent.type === 'tool_completed'
            ? 'preparing'
            : statusEvent.toolName;
          const nextStatus = pickStatusMessage(category, lastActivity.current);
          lastActivity.current = nextStatus;
          setActivity(nextStatus);
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setMessages((current) => [
        ...current.filter((message) => ![optimisticId, response.userMessage.id, response.assistantMessage.id].includes(message.id)),
        { ...response.userMessage, viewId: optimisticId }, response.assistantMessage,
      ]);
      storeDraft('');
    } catch (sendError) {
      if (controller.signal.aborted) return;
      setMessages((current) => current.filter((message) => message.id !== optimisticId));
      storeDraft(text);
      setError(getChatErrorMessage(sendError));
      setAuthRequired(sendError instanceof ChatApiError && sendError.statusCode === 401);
      // The API can save the user's turn before a later failure. Do not blindly replay a POST.
      setNeedsReconciliation(true);
    } finally {
      inFlight.current = false;
      if (!controller.signal.aborted) {
        setActivity(null);
        sendController.current = null;
      }
    }
  };

  const isSending = activity !== null;
  const canCompose = historyState === 'ready' && !needsReconciliation;
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(draft);
  };

  return (
    <div ref={pageRef} className="fixed inset-x-0 top-[var(--assistant-top,0px)] flex h-[var(--assistant-height,100dvh)] min-h-0 flex-col overflow-hidden bg-page-background lg:static lg:h-dvh lg:pl-[280px]">
      <a href="#main-content" className="sr-only rounded-lg bg-background px-docket-md py-docket-sm focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:ring-2 focus:ring-ring">Skip to content</a>
      <PortalHeader session={session} activePage="assistant" onSignOut={onSignOut} />
      <main id="main-content" className="mx-auto flex min-h-0 min-w-0 w-full max-w-7xl flex-1 flex-col gap-docket-lg px-docket-md py-docket-lg sm:px-docket-lg lg:px-docket-xl lg:py-docket-xl">
        <header className="hidden shrink-0 flex-col items-center gap-docket-sm text-center lg:flex">
          <DocketAvatar />
          <h1 className="font-display text-lg font-semibold tracking-tight sm:text-xl">Docket AI</h1>
        </header>

        <section aria-label="Conversation with Docket AI" className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 min-w-0 flex-1">
            {historyState === 'loading' ? (
              <div className="flex h-full flex-col justify-center gap-docket-lg p-docket-lg" role="status">
                <span className="sr-only">Loading your conversation…</span>
                <Skeleton className="h-14 w-2/3" />
                <Skeleton className="ml-auto h-14 w-1/2" />
                <Skeleton className="h-20 w-3/4" />
              </div>
            ) : (
              <MessageScrollerProvider autoScroll defaultScrollPosition="end">
                <MessageScroller>
                  <MessageScrollerViewport
                    aria-label="Conversation with Docket AI"
                    className="assistant-scroll-fade"
                    preserveScrollOnPrepend
                    onScroll={(event) => {
                      const top = event.currentTarget.scrollTop;
                      const movingUp = top < lastScrollTop.current;
                      lastScrollTop.current = top;
                      if (movingUp && top < 80 && !olderError) void loadOlder();
                    }}
                    onWheel={(event) => {
                      if (event.deltaY < 0 && event.currentTarget.scrollTop < 80 && !olderError) void loadOlder();
                    }}
                  >
                    <header className="flex flex-col items-center gap-docket-sm py-docket-lg text-center lg:hidden">
                      <DocketAvatar />
                      <h1 className="font-display text-lg font-semibold tracking-tight">Docket AI</h1>
                    </header>
                    {olderCursor && (
                      <div className="flex min-h-14 items-center justify-center px-docket-md" aria-live="polite">
                        {olderError ? (
                          <Alert variant="destructive" className="max-w-[820px]">
                            <p>{olderError}</p>
                            <Button variant="outline" onClick={() => void loadOlder()}>Retry older messages</Button>
                          </Alert>
                        ) : (
                          <Button variant="ghost" disabled={loadingOlder} onClick={() => void loadOlder()}>
                            {loadingOlder && <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />}
                            {loadingOlder ? 'Loading older messages…' : 'Load older messages'}
                          </Button>
                        )}
                      </div>
                    )}
                    <MessageScrollerContent role="log" aria-live="polite" aria-relevant="additions" className="mx-auto min-h-0 w-full max-w-[900px] p-docket-md sm:p-docket-lg lg:min-h-full">
                      {messages.length === 0 && historyState === 'ready' && !needsReconciliation && (
                        <MessageScrollerItem messageId="welcome" className="my-auto">
                          <Empty>
                            <EmptyHeader className="hidden lg:flex">
                              <EmptyMedia variant="assistant"><Sparkles aria-hidden="true" /></EmptyMedia>
                              <EmptyTitle role="heading" aria-level={2}>Hello, I&apos;m Docket AI</EmptyTitle>
                              <EmptyDescription>Your personal assistant for shipments and deliveries. Ask me anything!</EmptyDescription>
                            </EmptyHeader>
                            <EmptyContent className="max-w-full">
                              <div className="flex w-full flex-col justify-center gap-docket-sm sm:flex-row sm:flex-wrap">
                                {suggestions.map(({ label, message, icon: Icon }) => (
                                  <Button key={label} variant="outline" disabled={isSending || !canCompose} onClick={() => void sendMessage(message)}>
                                    <Icon data-icon="inline-start" aria-hidden="true" />{label}
                                  </Button>
                                ))}
                              </div>
                            </EmptyContent>
                          </Empty>
                        </MessageScrollerItem>
                      )}
                      {messages.map((message) => (
                        <MessageScrollerItem key={message.viewId ?? message.id} messageId={message.viewId ?? message.id}>
                          <ChatMessageView message={message} />
                        </MessageScrollerItem>
                      ))}
                      {activity && (
                        <MessageScrollerItem messageId="assistant-activity">
                          <Message>
                            <MessageAvatar className="self-start"><DocketAvatar /></MessageAvatar>
                            <MessageContent>
                              <MessageHeader>Docket AI</MessageHeader>
                              <Bubble variant="muted" className="w-full max-w-none">
                                <BubbleContent className="w-full">
                                  <Trace role="status" aria-live="polite">
                                    <TraceLine status="running">
                                      <TraceIcon><LoaderCircle className="animate-spin motion-reduce:animate-none" /></TraceIcon>
                                      <TraceTitle>{activity}</TraceTitle>
                                    </TraceLine>
                                  </Trace>
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      )}
                      {error && (
                        <MessageScrollerItem messageId="conversation-error">
                          <Alert variant="destructive" className="mx-auto flex w-full max-w-[820px] flex-col items-start gap-docket-sm">
                            <p>{error}</p>
                            {needsReconciliation && <p>Your draft is kept below. Reload the conversation to check whether your message was saved before sending again.</p>}
                            {authRequired ? <Button variant="outline" onClick={() => {
                              void onSignOut().catch(() => setError('Please use your account menu to sign out, then sign in again.'));
                            }}>Sign in again</Button> : (
                              <Button variant="outline" onClick={reloadHistory} disabled={isSending}>Reload conversation</Button>
                            )}
                          </Alert>
                        </MessageScrollerItem>
                      )}
                    </MessageScrollerContent>
                  </MessageScrollerViewport>
                  <MessageScrollerButton aria-label="Jump to latest message" />
                  <ChatAutoScroll sendCount={sendCount} />
                </MessageScroller>
              </MessageScrollerProvider>
            )}
          </div>
          <footer className="flex shrink-0 flex-col gap-docket-md pt-docket-md pb-[env(safe-area-inset-bottom)]">
            <form onSubmit={onSubmit} className="mx-auto w-full max-w-[820px]" aria-label="Message Docket AI">
              <InputGroup className="items-end bg-background">
                <InputGroupTextarea
                  ref={inputRef}
                  aria-label="Your message"
                  placeholder="here to help you.."
                  rows={1}
                  value={draft}
                  disabled={!canCompose}
                  readOnly={isSending}
                  className="max-h-40 min-h-14 field-sizing-content py-docket-md"
                  onChange={(event) => storeDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                      event.preventDefault();
                      void sendMessage(draft);
                    }
                  }}
                />
                <InputGroupAddon align="inline-end" className="p-docket-sm">
                  <TooltipProvider delayDuration={400}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button type="submit" size="icon" disabled={!canCompose || isSending || !draft.trim()} aria-label="Send message">
                          <Send aria-hidden="true" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Send message · Enter</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </InputGroupAddon>
              </InputGroup>
            </form>
          </footer>
        </section>
      </main>
    </div>
  );
}
