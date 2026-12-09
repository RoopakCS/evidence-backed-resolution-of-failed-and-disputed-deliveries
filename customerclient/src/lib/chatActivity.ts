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

// There are no tool events in the current API. These report only a pending reply.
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
  | 'preparing';

const STATUS_VARIATIONS: Record<StatusCategory, readonly string[]> = {
  thinking: [
    'Thinking...',
    'Putting on my logistics hat...',
    'Connecting the dots on your request...',
    'Consulting the delivery oracle...',
    'Processing your request – no cardboard boxes harmed yet...',
  ],
  get_my_shipments: [
    'Getting your shipment details...',
    'Scanning the tracking board for your packages...',
    'Rummaging through the manifests for your shipments...',
    'Rounding up your shipments – hopefully none took the scenic route...',
    'Pulling up your shipment roster...',
  ],
  get_delivery_attempt_history: [
    'Finding delivery attempts...',
    'Reviewing every knock, ring, and attempted drop-off...',
    'Checking the delivery attempt logs...',
    'Tracing when our drivers swung by...',
    'Digging into the delivery attempt history...',
  ],
  get_delivery_instructions: [
    'Checking delivery instructions...',
    'Reading the fine print on your delivery preferences...',
    'Seeing if you asked for the porch, the garage, or a secret handshake...',
    'Pulling up your drop-off instructions...',
    'Checking where you want your package to land...',
  ],
  preparing: [
    'Preparing your response...',
    'Translating logistics jargon into plain English...',
    'Wrapping up the details – neatly taped and labeled...',
    'Putting the final bow on your update...',
    'Almost ready – just double-checking the clipboard...',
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
