import { useLayoutEffect } from 'react';
import { useMessageScroller } from '@shadcn/react/message-scroller';

export function ChatAutoScroll({ sendCount }: { sendCount: number }) {
  const { scrollToEnd } = useMessageScroller();

  useLayoutEffect(() => {
    // A new submission resumes following even when the customer was reading older turns.
    // The scroller then follows activity/reply growth and still yields to manual scrolling.
    if (sendCount > 0) scrollToEnd({ behavior: 'auto' });
  }, [sendCount, scrollToEnd]);

  return null;
}
