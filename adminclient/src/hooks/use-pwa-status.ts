import { useSyncExternalStore } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// Module-level listener deduplication (client-event-listeners)
const onlineListeners = new Set<() => void>()
let onlineAttached = false

function handleOnlineChange() {
  for (const listener of onlineListeners) listener()
}

function subscribeOnline(listener: () => void) {
  onlineListeners.add(listener)
  if (!onlineAttached && typeof window !== 'undefined') {
    window.addEventListener('online', handleOnlineChange)
    window.addEventListener('offline', handleOnlineChange)
    onlineAttached = true
  }
  return () => {
    onlineListeners.delete(listener)
    if (onlineListeners.size === 0 && onlineAttached && typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnlineChange)
      window.removeEventListener('offline', handleOnlineChange)
      onlineAttached = false
    }
  }
}

function getOnlineSnapshot() {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

/**
 * Subscribes to browser online/offline state via a single shared window listener.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeOnline, getOnlineSnapshot, () => true)
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
const installListeners = new Set<() => void>()
let installAttached = false

function notifyInstallListeners() {
  for (const listener of installListeners) listener()
}

function handleBeforeInstallPrompt(event: Event) {
  event.preventDefault()
  deferredPrompt = event as BeforeInstallPromptEvent
  notifyInstallListeners()
}

function handleAppInstalled() {
  deferredPrompt = null
  notifyInstallListeners()
}

function subscribeInstallPrompt(listener: () => void) {
  installListeners.add(listener)
  if (!installAttached && typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)
    installAttached = true
  }
  return () => {
    installListeners.delete(listener)
    if (installListeners.size === 0 && installAttached && typeof window !== 'undefined') {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
      installAttached = false
    }
  }
}

function getCanInstallSnapshot(): boolean {
  return deferredPrompt !== null
}

/**
 * Returns whether the browser has an install prompt ready (derived boolean).
 */
export function useCanInstallPwa(): boolean {
  return useSyncExternalStore(subscribeInstallPrompt, getCanInstallSnapshot, () => false)
}

/**
 * Triggers the native PWA install prompt if available.
 */
export async function promptPwaInstall(): Promise<boolean> {
  if (!deferredPrompt) return false
  const promptEvent = deferredPrompt
  deferredPrompt = null
  notifyInstallListeners()
  await promptEvent.prompt()
  const { outcome } = await promptEvent.userChoice
  return outcome === 'accepted'
}
