import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LockKeyhole, LoaderCircle, Mail } from 'lucide-react'
import { DriverApiError, loginDriver, type DriverSession } from '@/api/driverApi'
import { DocketLogo } from '@/components/docket-logo'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'

interface DriverLoginProps {
  notice: string | null
  onLogin: (session: DriverSession) => void
}

export function DriverLogin({ notice, onLogin }: DriverLoginProps) {
  const [emailOrPhone, setEmailOrPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [identifierError, setIdentifierError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const nextIdentifierError = emailOrPhone.trim()
      ? null
      : 'Enter your email address or phone number.'
    const nextPasswordError = password ? null : 'Enter your password.'
    setIdentifierError(nextIdentifierError)
    setPasswordError(nextPasswordError)

    if (nextIdentifierError || nextPasswordError) return

    setIsSubmitting(true)
    try {
      const session = await loginDriver(emailOrPhone.trim(), password)
      setPassword('')
      onLogin(session)
    } catch (error) {
      setFormError(
        error instanceof DriverApiError
          ? error.message
          : 'Unable to sign in. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="driver-login-page">
      <div className="driver-login-content">
        <header className="driver-login-brand" aria-label="Docket Driver">
          <DocketLogo className="size-9" />
          <span className="font-heading text-2xl font-semibold">Docket</span>
          <span className="driver-login-brand-divider" aria-hidden="true" />
          <span className="text-muted-foreground">Driver</span>
        </header>

        <section aria-labelledby="driver-login-title">
          <h1 id="driver-login-title" className="font-heading text-4xl font-semibold tracking-tight sm:text-5xl">Driver sign in</h1>
          <p className="mt-docket-sm text-muted-foreground">View and manage your assigned deliveries.</p>
        </section>

        <form onSubmit={handleSubmit} noValidate className="driver-login-form">
          {notice && <Alert><AlertTitle>Signed out</AlertTitle><AlertDescription>{notice}</AlertDescription></Alert>}
          {formError && <Alert variant="destructive"><AlertTitle>Sign-in failed</AlertTitle><AlertDescription>{formError}</AlertDescription></Alert>}
          <FieldGroup>
            <Field data-invalid={Boolean(identifierError)}>
              <FieldLabel htmlFor="driver-identifier">Email or phone number</FieldLabel>
              <div className="driver-login-input-wrap">
                <Mail aria-hidden="true" />
                <Input id="driver-identifier" name="emailOrPhone" type="text" autoComplete="username" autoCapitalize="none" placeholder="Email or phone number" value={emailOrPhone} onChange={event => { setEmailOrPhone(event.target.value); setIdentifierError(null); setFormError(null) }} aria-invalid={Boolean(identifierError)} required disabled={isSubmitting} />
              </div>
              {identifierError && <FieldError>{identifierError}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(passwordError)}>
              <FieldLabel htmlFor="driver-password">Password</FieldLabel>
              <div className="driver-login-input-wrap">
                <LockKeyhole aria-hidden="true" />
                <Input id="driver-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Password" value={password} onChange={event => { setPassword(event.target.value); setPasswordError(null); setFormError(null) }} aria-invalid={Boolean(passwordError)} required disabled={isSubmitting} className="pr-12" />
                <button type="button" className="driver-login-reveal" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} aria-controls="driver-password" onPointerDown={event => event.preventDefault()} onClick={() => setShowPassword(value => !value)}>
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </button>
              </div>
              {passwordError && <FieldError>{passwordError}</FieldError>}
            </Field>
          </FieldGroup>
          <Button type="submit" className="min-h-12 w-full" disabled={isSubmitting}>
            {isSubmitting ? <><LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" />Signing in</> : <>Sign in<ArrowRight aria-hidden="true" /></>}
          </Button>
        </form>
        <p className="driver-login-apply">New to Docket? <a href={`${import.meta.env.BASE_URL}apply`}>Apply to become a driver</a></p>
      </div>
    </main>
  )
}
