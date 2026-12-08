import { useEffect } from 'react'
import { WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useOnlineStatus } from '@/hooks/use-pwa-status'

const UPDATE_TOAST_ID = 'docket-admin-pwa-update'

/**
 * Registers the service worker, prompts on available updates, and shows an offline indicator.
 */
export function PwaStatus() {
  const isOnline = useOnlineStatus()
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error('Service worker registration failed:', error)
    },
  })

  useEffect(() => {
    if (!needRefresh) return

    toast.info('A new version of Docket Admin is ready.', {
      id: UPDATE_TOAST_ID,
      duration: Infinity,
      action: {
        label: 'Reload',
        onClick: () => {
          void updateServiceWorker(true)
        },
      },
      cancel: {
        label: 'Later',
        onClick: () => {
          setNeedRefresh(false)
        },
      },
    })
  }, [needRefresh, setNeedRefresh, updateServiceWorker])

  if (isOnline) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-warning/40 bg-card px-3 py-2 text-xs font-medium text-foreground shadow-md"
    >
      <WifiOff className="size-4 shrink-0 text-warning" aria-hidden="true" />
      <span>Offline — live updates and actions are paused until reconnected.</span>
    </div>
  )
}
