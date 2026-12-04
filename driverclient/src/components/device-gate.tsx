import { useSyncExternalStore, type ReactNode } from 'react'
import { Package, Smartphone } from 'lucide-react'

function supportsDriverDevice() {
  // Capability + physical screen dimensions retain tablets in landscape, including iPad desktop-mode browsers.
  const touch = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches
  const mobileHint = (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData?.mobile
  const shortSide = Math.min(screen.width, screen.height)
  return Boolean(touch && (mobileHint || shortSide <= 1100))
}

function subscribe(callback: () => void) {
  const query = matchMedia('(any-pointer: coarse)')
  query.addEventListener('change', callback)
  window.addEventListener('resize', callback)
  window.addEventListener('orientationchange', callback)
  return () => {
    query.removeEventListener('change', callback)
    window.removeEventListener('resize', callback)
    window.removeEventListener('orientationchange', callback)
  }
}

export function DeviceGate({ children }: { children: ReactNode }) {
  const supported = useSyncExternalStore(subscribe, supportsDriverDevice, () => false)
  if (supported) return children
  return <main className="grid min-h-svh place-items-center p-docket-lg"><section className="flex max-w-md flex-col gap-docket-lg text-center">
    <div className="mx-auto grid size-14 place-items-center rounded-xl bg-primary text-primary-foreground"><Package aria-hidden="true" /></div>
    <h1 className="font-heading text-2xl font-medium">Docket Driver</h1>
    <Smartphone className="mx-auto size-12 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
    <p className="text-lg">This application is designed for mobile phones and tablets.</p>
    <p className="text-muted-foreground">Please use a mobile phone or tablet to access Docket Driver.</p>
  </section></main>
}
