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
