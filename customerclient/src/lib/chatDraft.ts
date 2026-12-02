export function withAcknowledgement(ack: string, answer: string): string {
  return !ack.trim() || answer.trimStart().startsWith(ack.trim())
    ? answer : ack.trimEnd() + (answer ? '\n\n' + answer : '');
}

export function chatLoadingCategory(stage: string, activeTools: string[]): string | null {
  return activeTools.at(-1) ?? (stage === 'complete' ? null : stage === 'generating' ? 'preparing' : 'thinking');
}

export function createChatTiming(requestId: string) {
  const start = performance.now();
  return (stage: string) => console.debug('[Chat timing]', stage,
    { requestId, utc: new Date().toISOString(), elapsedMs: performance.now() - start });
}

// Pacing is presentation-only: backend generation and tool execution remain immediate.
export function createChatDraft(paint: (text: string) => void,
  schedule: (callback: () => void) => number = requestAnimationFrame,
  cancel: (id: number) => void = cancelAnimationFrame,
  options: { now?: () => number; reducedMotion?: boolean } = {}) {
  const now = options.now ?? (() => performance.now());
  const reducedMotion = options.reducedMotion ?? (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let acknowledgement = '';
  let visibleAck = '';
  let answer = '';
  const fragments: string[] = [];
  let frame: number | undefined;
  let stopped = false;
  let visibleCharacters = 0;
  let lastPaint = now();
  let resolveReveal: (() => void) | undefined;
  const render = () => {
    frame = undefined;
    if (stopped) return;
    visibleAck += fragments.shift() ?? '';
    const characters = Array.from(answer);
    const elapsed = Math.min(64, Math.max(0, now() - lastPaint));
    lastPaint = now();
    visibleCharacters = reducedMotion ? characters.length : Math.min(characters.length,
      visibleCharacters + elapsed * Math.max(90, characters.length / 6) / 1000);
    paint(withAcknowledgement(visibleAck, characters.slice(0, Math.floor(visibleCharacters)).join('')));
    if (fragments.length || visibleCharacters < characters.length) queue();
    else resolveReveal?.();
  };
  const queue = () => { if (!stopped && frame === undefined) frame = schedule(render); };
  return {
    acknowledge(text: string) { acknowledgement += text; fragments.push(text); queue(); },
    commitAcknowledgement(text: string) {
      acknowledgement = text;
      visibleAck = Array.from(text).slice(0, Math.floor(visibleCharacters)).join('');
      fragments.length = 0;
      if (visibleAck.length < text.length) fragments.push(text.slice(visibleAck.length));
      answer = ''; visibleCharacters = 0;
      queue();
    },
    append(text: string) { answer += text; queue(); },
    reset() { answer = ''; visibleCharacters = 0; queue(); },
    async finishWhenRevealed(text: string) {
      if (text !== answer) visibleCharacters = 0;
      answer = text;
      if (!stopped && (visibleCharacters < Array.from(answer).length || fragments.length))
        await new Promise<void>(resolve => { resolveReveal = resolve; queue(); });
      return this.finish(text);
    },
    finish(text: string) {
      this.stop();
      return withAcknowledgement(acknowledgement, text);
    },
    stop() { stopped = true; if (frame !== undefined) cancel(frame); frame = undefined; resolveReveal?.(); },
  };
}
