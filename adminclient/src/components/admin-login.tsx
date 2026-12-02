import { useState, type FormEvent } from 'react'
import { LoaderCircle, PackageCheck, ShieldCheck } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { loginAdmin, type AdminSession } from '@/api/admin-api'

export function AdminLogin({
  onLogin,
  notice,
}: {
  onLogin: (session: AdminSession) => void
  notice?: string | null
}) {
  const [emailOrPhone, setEmailOrPhone] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)
    try {
      onLogin(await loginAdmin(emailOrPhone.trim(), password))
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Sign-in failed.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="admin-login-page">
      <section className="admin-login-card" aria-labelledby="login-title">
        <div className="admin-login-brand">
          <span className="brand-mark" aria-hidden="true"><PackageCheck /></span>
          <span className="brand-copy">
            <span className="brand-name">docket</span>
            <span className="brand-caption">DELIVERY OPERATIONS</span>
          </span>
        </div>
        <div className="admin-login-heading">
          <span className="login-shield" aria-hidden="true"><ShieldCheck /></span>
          <p className="eyebrow">ADMINISTRATOR ACCESS</p>
          <h1 id="login-title">Sign in to operations</h1>
          <p>Use your administrator account to view live shipment and delivery evidence data.</p>
        </div>

        {notice && (
          <Alert className="login-alert">
            <AlertTitle>Signed out locally</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive" className="login-alert">
            <AlertTitle>Unable to sign in</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit}>
          <FieldGroup className="admin-login-form">
            <Field className="login-field" data-disabled={isSubmitting || undefined}>
              <FieldLabel htmlFor="admin-identifier">Email or phone</FieldLabel>
            <Input
              id="admin-identifier"
              type="text"
              autoComplete="username"
              required
              value={emailOrPhone}
              onChange={(event) => setEmailOrPhone(event.target.value)}
              disabled={isSubmitting}
            />
              <FieldDescription>
                Use the email address or phone number on your Administrator account.
              </FieldDescription>
            </Field>
            <Field className="login-field" data-disabled={isSubmitting || undefined}>
              <FieldLabel htmlFor="admin-password">Password</FieldLabel>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={isSubmitting}
            />
            </Field>
            <Button className="login-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting && <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />}
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </FieldGroup>
        </form>
        <p className="login-security-note">
          <ShieldCheck aria-hidden="true" />
          Protected by Docket Identity
        </p>
      </section>
    </main>
  )
}
