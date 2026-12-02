import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LoaderCircle, Package, Send, ShieldCheck, Sparkles, Truck } from 'lucide-react';
import { ChatApiError, getChatErrorMessage, getChatHistory, sendChatMessage } from '../api/chatApi';
import { ChatMessageView, DocketAvatar } from '../components/chat/ChatMessage';
import { ChatAutoScroll } from '../components/chat/ChatAutoScroll';
import { PortalHeader } from '../components/PortalHeader';
import { Alert } from '../components/ui/alert';
import { Bubble, BubbleContent } from '../components/ui/bubble';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../components/ui/card';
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
import { chooseChatActivity } from '../lib/chatActivity';
import type { LoginResponse } from '../types/auth';
import type { ChatMessage } from '../types/chat';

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

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const history = await getChatHistory(controller.signal);
        if (controller.signal.aborted) return;
        // Tool entries are internal; the public conversation displays only customer/assistant text.
        setMessages(history.messages.filter((message) => message.sender !== 2));
        setHistoryState('ready');
        setNeedsReconciliation(false);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(getChatErrorMessage(loadError));
        setAuthRequired(loadError instanceof ChatApiError && loadError.statusCode === 401);
        setHistoryState('error');
      }
    })();
    return () => controller.abort();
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
    setHistoryReload((value) => value + 1);
  };

  const sendMessage = async (text: string) => {
    const content = text.trim();
    if (!content || inFlight.current || historyState !== 'ready' || needsReconciliation) return;
    inFlight.current = true;
    const controller = new AbortController();
    sendController.current = controller;
    const optimisticId = `pending-${crypto.randomUUID()}`;
    const nextActivity = chooseChatActivity(content, lastActivity.current);
    lastActivity.current = nextActivity;
    setError(null);
    setAuthRequired(false);
    // Save before the request: the existing auth flow can redirect on a failed refresh.
    try { sessionStorage.setItem(draftKey, text); } catch { /* Optional draft recovery. */ }
    setDraft('');
    setMessages((current) => [...current, {
      id: optimisticId, sender: 0, content, createdAt: new Date().toISOString(), citations: [],
    }]);
    setActivity(nextActivity);
    setSendCount((count) => count + 1);
    inputRef.current?.focus();

    try {
      const response = await sendChatMessage(content, controller.signal);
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
    <div className="min-h-svh bg-page-background lg:pl-[280px]">
      <a href="#main-content" className="sr-only rounded-lg bg-background px-docket-md py-docket-sm focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:ring-2 focus:ring-ring">Skip to content</a>
      <PortalHeader session={session} activePage="assistant" onSignOut={onSignOut} />
      <main id="main-content" className="mx-auto flex h-[calc(100dvh-72px)] min-h-[560px] w-full max-w-7xl flex-col gap-docket-lg px-docket-md py-docket-lg sm:px-docket-lg lg:h-dvh lg:min-h-[600px] lg:px-docket-xl lg:py-docket-xl">
        <div className="shrink-0">
          <p className="mb-docket-sm text-sm font-semibold text-primary">CUSTOMER PORTAL</p>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">AI Assistant</h1>
          <p className="mt-docket-sm text-muted-foreground">Get instant help with your shipments, delivery attempts, and more.</p>
        </div>

        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <CardHeader className="sr-only">
            <CardTitle>Conversation with Docket AI</CardTitle>
            <CardDescription>Your saved customer conversation.</CardDescription>
          </CardHeader>
          <CardContent className="min-h-0 flex-1 p-0">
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
                  <MessageScrollerViewport aria-label="Conversation with Docket AI">
                    <MessageScrollerContent role="log" aria-live="polite" aria-relevant="additions" className="mx-auto w-full max-w-[900px] p-docket-md sm:p-docket-lg">
                      {messages.length === 0 && historyState === 'ready' && !needsReconciliation && (
                        <MessageScrollerItem messageId="welcome" className="my-auto">
                          <Empty>
                            <EmptyHeader>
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
                              <Bubble variant="muted">
                                <BubbleContent>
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
                    </MessageScrollerContent>
                  </MessageScrollerViewport>
                  <MessageScrollerButton aria-label="Jump to latest message" />
                  <ChatAutoScroll sendCount={sendCount} />
                </MessageScroller>
              </MessageScrollerProvider>
            )}
          </CardContent>
          <CardFooter className="flex-col gap-docket-md px-docket-md py-docket-md sm:px-docket-lg">
            {error && (
              <Alert variant="destructive" className="mx-auto flex w-full max-w-[820px] flex-col items-start gap-docket-sm">
                <p>{error}</p>
                {needsReconciliation && <p>Your draft is kept below. Reload the conversation to check whether your message was saved before sending again.</p>}
                {authRequired ? <Button variant="outline" onClick={() => {
                  void onSignOut().catch(() => setError('Please use your account menu to sign out, then sign in again.'));
                }}>Sign in again</Button> : (
                  <Button variant="outline" onClick={reloadHistory} disabled={isSending}>Reload conversation</Button>
                )}
              </Alert>
            )}
            <form onSubmit={onSubmit} className="mx-auto w-full max-w-[820px]" aria-label="Message Docket AI">
              <InputGroup className="items-end">
                <InputGroupTextarea
                  ref={inputRef}
                  aria-label="Your message"
                  placeholder="Ask a question about your shipments..."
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
          </CardFooter>
        </Card>
      </main>
    </div>
  );
}
