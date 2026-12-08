import { readFileSync } from 'node:fs'

export type DocketRole = 'customer' | 'driver' | 'admin'

const names: Record<DocketRole, string> = {
  customer: 'Docket Customer', driver: 'Docket Driver', admin: 'Docket Admin',
}

export function docketPwaOptions(role: DocketRole, base: string) {
  const tokens = readFileSync(new URL('../design-system/tokens.css', import.meta.url), 'utf8')
  const background = tokens.match(/--background:\s*(#[a-f\d]{6})/i)?.[1]
  if (!background) throw new Error('Docket background token is missing')
  return {
    registerType: 'prompt' as const,
    injectRegister: false as const,
    scope: base,
    includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
    manifest: {
      id: base, name: names[role], short_name: names[role],
      description: role === 'customer' ? 'Track your parcels and review your delivery case.'
        : role === 'driver' ? 'Record delivery attempts and sync saved work when connected.'
          : 'Review delivery evidence and manage support cases.',
      start_url: base, scope: base, display: 'standalone' as const,
      theme_color: background, background_color: background,
      lang: 'en', categories: ['business', 'productivity'],
      icons: [
        { src: `${base}pwa-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' as const },
        { src: `${base}pwa-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' as const },
        { src: `${base}pwa-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' as const },
      ],
    },
    workbox: {
      cacheId: `docket-${role}`,
      // Workbox's broad outdated-cache cleanup can match nested app scopes.
      // Each role keeps its own stable precache; normal precache activation
      // removes that app's obsolete entries without touching sibling apps.
      cleanupOutdatedCaches: false,
      clientsClaim: true,
      skipWaiting: false,
      globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webp}'],
      maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      navigateFallback: `${base}index.html`,
      navigateFallbackDenylist: [
        /^\/(?:api|identity|delivery)(?:\/|$)/,
        ...(role === 'customer' ? [/^\/(?:driver|admin)(?:\/|$)/] : []),
      ],
      // Intentionally no API/document runtime caching, background request
      // replay or new offline queue: DriverClient already owns its IndexedDB queue.
      runtimeCaching: [],
    },
    devOptions: { enabled: false },
  }
}
