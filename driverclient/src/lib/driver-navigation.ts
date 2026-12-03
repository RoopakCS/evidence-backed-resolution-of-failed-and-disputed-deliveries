import { useSyncExternalStore } from 'react'

type DriverTab = 'deliveries' | 'history' | 'profile'

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

/** Hash routes survive reloads without requiring server fallback routing. */
export function useDriverNavigation() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const [path, search = ''] = hash.replace(/^#\/?/, '').split('?')
  const tab: DriverTab = path === 'history' || path === 'profile' ? path : 'deliveries'
  const params = new URLSearchParams(search)
  const outcome = tab === 'history' && params.get('outcome') === 'Delivered' ? 'Delivered' as const : undefined
  const filter = tab === 'deliveries' && params.get('filter') === 'remaining' ? 'remaining' : 'all'

  function navigate(nextTab: DriverTab, options?: { outcome?: 'Delivered'; filter?: string }) {
    const nextParams = new URLSearchParams()
    if (nextTab === 'history' && options?.outcome) nextParams.set('outcome', options.outcome)
    if (nextTab === 'deliveries' && options?.filter === 'remaining') nextParams.set('filter', 'remaining')
    const query = nextParams.toString()
    window.location.hash = `/${nextTab}${query ? `?${query}` : ''}`
  }

  return { tab, outcome, filter, navigate }
}
