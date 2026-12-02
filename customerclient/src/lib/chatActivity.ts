const generalMessages = [
  'Let me look into that for you.',
  'Taking a moment to review your question…',
  'I’m on it. Give me a moment.',
  'Putting some thought into your question…',
  'One moment, I’m here to help.',
] as const;

const lightheartedMessages = [
  'Your delivery detective is on the case.',
  'Let’s put the pieces together.',
] as const;

// General pending-reply copy; tool-specific work uses the status pools below.
// Be conservative: humour is allowed only for clearly casual English requests.
export function chooseChatActivity(
  question: string,
  previous: string | null,
  random: () => number = Math.random,
): string {
  const serious = /fail|delay|lost|missing|late|not\s+(arriv|deliver|receiv)|haven.t|hasn.t|never|problem|damag|frustrat|complain|refund|stolen|dispute|urgent|upset|wrong|where|why/i.test(question);
  const clearlyCasual = /^(?:hi|hello|hey|thanks|thank you)[!.\s]*$|^(?:please\s+)?show\s+(?:me\s+)?my\s+(?:recent\s+)?shipments[.!\s]*$/i.test(question.trim());
  const pool = !serious && clearlyCasual
    ? [...generalMessages, ...lightheartedMessages]
    : [...generalMessages];
  const choices = pool.filter((message) => message !== previous);
  return choices[Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)))];
}

export type StatusCategory =
  | 'thinking'
  | 'get_my_shipments'
  | 'get_delivery_attempt_history'
  | 'get_delivery_instructions'
  | 'get_delivery_evidence'
  | 'preparing';

const STATUS_VARIATIONS: Record<StatusCategory, readonly string[]> = {
  thinking: [
    'Thinking...',
    'Looking into your question...',
    'Reviewing your request...',
    'Working on your question...',
    'Taking a closer look...',
  ],
  get_my_shipments: [
    'Looking into your shipment details...',
    'Checking your available shipments...',
    'Retrieving your shipment information...',
  ],
  get_delivery_attempt_history: [
    'Checking your delivery history...',
    'Looking through recorded delivery attempts...',
    'Retrieving delivery attempt details...',
  ],
  get_delivery_instructions: [
    'Checking your delivery instructions...',
    'Retrieving your delivery preferences...',
    'Looking through the delivery instructions...',
  ],
  get_delivery_evidence: [
    'Gathering the available evidence...',
    'Checking confirmed delivery evidence...',
    'Retrieving the available delivery images...',
  ],
  preparing: [
    'Preparing your response...',
    'Working on your answer...',
    'Putting the available details together...',
    'Preparing an update for you...',
  ],
};

function resolveStatusCategory(category: string): StatusCategory {
  return Object.hasOwn(STATUS_VARIATIONS, category)
    ? (category as StatusCategory)
    : 'thinking';
}

export function pickStatusMessage(
  category: string,
  previous: string | null,
  random: () => number = Math.random,
): string {
  const pool = STATUS_VARIATIONS[resolveStatusCategory(category)];
  const choices = pool.filter((message) => message !== previous);
  const candidates = choices.length > 0 ? choices : pool;
  return candidates[Math.min(candidates.length - 1, Math.max(0, Math.floor(random() * candidates.length)))];
}
