import { toast } from 'sonner'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function DriverAccount() {
  const [link] = useState(() => {
    const params = new URLSearchParams(window.location.hash.slice(1))
    return { token: params.get('token'), purpose: params.get('purpose') === 'activate' ? 'activate' : 'reset' }
  })
  useEffect(() => { window.history.replaceState(null, '', window.location.pathname) }, [])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const submitting = useRef(false)
  const [retryAt, setRetryAt] = useState(0)
  const [remaining, setRemaining] = useState(0)
  useEffect(() => {
    if (!retryAt) return
    const update = () => setRemaining(Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)))
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [retryAt])
  const emailRequested = !link.token && remaining > 0
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || emailRequested) return
    submitting.current = true
    setMessage('')
    const fields = new FormData(event.currentTarget)
    const purpose = link.token ? link.purpose : String(fields.get('purpose'))
    const base = (import.meta.env.VITE_IDENTITY_API_BASE_URL || '/identity').replace(/\/$/, '')
    setBusy(true)
    try {
      const response = await fetch(`${base}/api/driver-account/${link.token ? 'complete' : 'request'}/${purpose}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(link.token ? { token: link.token, password: fields.get('password') } : { email: fields.get('email') }),
      })
      const body = await response.json().catch(() => ({})) as { message?: string; error?: string }
      if (!response.ok) throw new Error(body.error || 'Unable to complete this request. Request a new link if yours has expired.')
      setMessage(body.message || 'Request completed.')
      toast.success(link.token ? 'Password set.' : 'Email requested.')
      if (!link.token) {
        setRemaining(300)
        setRetryAt(Date.now() + 5 * 60 * 1000)
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to connect. Try again.') }
    finally { submitting.current = false; setBusy(false) }
  }
  return <main className="min-h-screen bg-background p-docket-lg flex items-center justify-center">
    <Card className="w-full max-w-md"><CardHeader><CardTitle>{link.token ? 'Set your Docket password' : 'Get an account link'}</CardTitle></CardHeader>
      <CardContent><form onSubmit={event => void submit(event)} className="flex flex-col gap-docket-md">
        {link.token ? <div className="flex flex-col gap-docket-sm">
          <label htmlFor="driver-new-password">New password</label>
          <div className="relative">
            <Input id="driver-new-password" name="password" type={showPassword ? 'text' : 'password'} minLength={8} maxLength={100} required autoComplete="new-password" className="min-h-11 pr-12" />
            <Button type="button" variant="ghost" className="absolute right-0 top-0 size-11 rounded-l-none text-muted-foreground" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} aria-controls="driver-new-password" onPointerDown={event => event.preventDefault()} onClick={() => setShowPassword(value => !value)}>
              {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            </Button>
          </div>
        </div> : <>
          <label>Email<Input name="email" type="email" required autoComplete="email" disabled={busy || emailRequested} /></label>
          <label>Link type<select name="purpose" disabled={busy || emailRequested} className="w-full border border-border rounded-md p-docket-sm"><option value="reset">Reset password</option><option value="activate">Activate account</option></select></label>
        </>}
        <Button disabled={busy || emailRequested} type="submit" className="min-h-11 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100">{busy ? 'Please wait…' : link.token ? 'Set password' : emailRequested ? 'Email requested' : 'Request email'}</Button>
        {emailRequested && <p className="text-sm text-muted-foreground">You can request another email in <span role="timer" aria-live="off" className="tabular-nums">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</span></p>}
        {message && <p role="status">{message}</p>}
        <a href={import.meta.env.BASE_URL}>Back to sign in</a>
      </form></CardContent>
    </Card>
  </main>
}
