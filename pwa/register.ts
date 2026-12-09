import { registerSW } from 'virtual:pwa-register'
import './controls.css'

type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function registerDocketPwa(name: string) {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return
  if (document.querySelector('[data-docket-pwa]')) return

  const host = document.createElement('aside')
  host.dataset.docketPwa = 'true'
  host.className = 'docket-pwa-controls'
  host.setAttribute('aria-label', 'App installation and updates')
  host.hidden = true
  document.body.prepend(host)

  const standalone = () => window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  const iosSafari = /iP(?:ad|hone|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  let installEvent: InstallEvent | undefined
  let busy = false
  let updateReady = false
  let updateDismissed = false
  let iosHelp = false
  let installDismissed = false
  let error = ''

  function button(label: string, action: () => void, secondary = false) {
    const element = document.createElement('button')
    element.type = 'button'
    element.textContent = label
    element.className = secondary ? 'docket-pwa-button docket-pwa-secondary' : 'docket-pwa-button'
    element.disabled = busy
    element.addEventListener('click', action)
    return element
  }

  function render() {
    host.replaceChildren()
    const canInstall = !standalone() && !installDismissed && (Boolean(installEvent) || iosSafari)
    const canUpdate = updateReady && !updateDismissed
    host.hidden = !canInstall && !canUpdate && !error
    if (host.hidden) return
    const text = document.createElement('p')
    text.className = 'docket-pwa-message'
    text.setAttribute('aria-live', 'polite')
    text.textContent = error || (canUpdate
      ? 'An app update is ready. Finish any unsaved work before updating.'
      : iosHelp ? 'In Safari, open Share, then choose Add to Home Screen.' : `Keep ${name} on your device`)
    host.append(text)
    const actions = document.createElement('div')
    actions.className = 'docket-pwa-buttons'
    if (canUpdate) {
      actions.append(button(busy ? 'Updating…' : 'Update app', () => {
        busy = true; error = ''; render()
        void updateServiceWorker(true).catch(() => {
          busy = false; error = 'Unable to update. Try again when connected.'; render()
        })
      }))
      actions.append(button('Later', () => { updateDismissed = true; render() }, true))
    } else if (canInstall) {
      actions.append(button(busy ? 'Opening install…' : `Install ${name}`, () => {
        if (!installEvent) { iosHelp = true; render(); return }
        const prompt = installEvent
        installEvent = undefined; busy = true; error = ''; render()
        void (async () => {
          try { await prompt.prompt(); await prompt.userChoice }
          catch { error = 'Installation did not finish. You can use the browser install menu.' }
          finally { busy = false; render() }
        })()
      }))
    }
    host.append(actions)
    if (canInstall && !canUpdate) {
      const close = button('Dismiss install prompt', () => { installDismissed = true; render() }, true)
      close.className = 'docket-pwa-dismiss'
      close.setAttribute('aria-label', 'Dismiss install prompt')
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      icon.setAttribute('viewBox', '0 0 24 24')
      icon.setAttribute('fill', 'none')
      icon.setAttribute('stroke', 'currentColor')
      icon.setAttribute('stroke-width', '2')
      icon.setAttribute('stroke-linecap', 'round')
      icon.setAttribute('aria-hidden', 'true')
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', 'M18 6 6 18 M6 6l12 12')
      icon.append(path)
      close.replaceChildren(icon)
      host.append(close)
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    if (!('prompt' in event) || standalone()) return
    event.preventDefault()
    installEvent = event as InstallEvent
    render()
  })
  window.addEventListener('appinstalled', () => { installEvent = undefined; iosHelp = false; render() })
  window.matchMedia('(display-mode: standalone)').addEventListener('change', render)
  const updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh() { updateReady = true; render() },
    onRegisterError() {
      // A blocked service worker must not prevent ordinary browser use.
      console.warn('Docket app installation is unavailable in this browser session.')
    },
  })
  render()
}
