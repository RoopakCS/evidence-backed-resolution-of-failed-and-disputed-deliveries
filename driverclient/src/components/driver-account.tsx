import { useEffect, useState, type FormEvent } from 'react'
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
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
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
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to connect. Try again.') }
    finally { setBusy(false) }
  }
  return <main className="min-h-screen bg-background p-docket-lg flex items-center justify-center">
    <Card className="w-full max-w-md"><CardHeader><CardTitle>{link.token ? 'Set your Docket password' : 'Get an account link'}</CardTitle></CardHeader>
      <CardContent><form onSubmit={event => void submit(event)} className="flex flex-col gap-docket-md">
        {link.token ? <label>New password<Input name="password" type="password" minLength={8} maxLength={100} required autoComplete="new-password" /></label> : <>
          <label>Email<Input name="email" type="email" required autoComplete="email" /></label>
          <label>Link type<select name="purpose" className="w-full border border-border rounded-md p-docket-sm"><option value="reset">Reset password</option><option value="activate">Activate account</option></select></label>
        </>}
        <Button disabled={busy} type="submit">{busy ? 'Please wait…' : link.token ? 'Set password' : 'Request email'}</Button>
        {message && <p role="status">{message}</p>}
        <a href={import.meta.env.BASE_URL}>Back to sign in</a>
      </form></CardContent>
    </Card>
  </main>
}
