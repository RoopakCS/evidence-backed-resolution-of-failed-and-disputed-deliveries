// Customer media must use a web URL, never an executable or local-file URL.
export function safeInstructionUrl(value: string | null | undefined) {
  if (!value?.trim()) return null
  try {
    const url = new URL(value.trim())
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null
  } catch { return null }
}
