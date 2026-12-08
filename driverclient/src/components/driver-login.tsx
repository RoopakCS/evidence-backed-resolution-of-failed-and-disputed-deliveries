import { useState, type FormEvent } from 'react'
import { ArrowRight, LoaderCircle } from 'lucide-react'
import { DriverApiError, loginDriver, type DriverSession } from '@/api/driverApi'
import { DocketLogo } from '@/components/docket-logo'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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
    <main className="flex min-h-svh items-center justify-center bg-page-background px-docket-md py-docket-xl sm:px-docket-lg">
      <div className="w-full max-w-md">
        <div className="mb-docket-lg flex items-center gap-3">
          <DocketLogo className="size-8" />
          <span className="font-heading text-xl font-semibold text-foreground">
            Docket
          </span>
          <span className="text-sm text-muted-foreground">
            Driver
          </span>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-2xl" role="heading" aria-level={1}>
              Driver sign in
            </CardTitle>
            <CardDescription>
              Sign in to view your assigned deliveries
            </CardDescription>
          </CardHeader>
          <CardContent>
              <a href={`${import.meta.env.BASE_URL}account`} className="text-primary underline">Activate account or reset password</a>
            <p className="my-docket-md text-sm">New to Docket? <a href={`${import.meta.env.BASE_URL}apply`} className="text-primary underline">Apply to become a driver or track your application</a></p>
            <form onSubmit={handleSubmit} noValidate>
              <FieldGroup>
                {notice && (
                  <Alert>
                    <AlertTitle>Signed out</AlertTitle>
                    <AlertDescription>{notice}</AlertDescription>
                  </Alert>
                )}
                {formError && (
                  <Alert variant="destructive">
                    <AlertTitle>Sign-in failed</AlertTitle>
                    <AlertDescription>{formError}</AlertDescription>
                  </Alert>
                )}

                <Field data-invalid={Boolean(identifierError)}>
                  <FieldLabel htmlFor="driver-identifier">
                    Email or phone number
                  </FieldLabel>
                  <Input
                    id="driver-identifier"
                    name="emailOrPhone"
                    autoComplete="username"
                    autoCapitalize="none"
                    value={emailOrPhone}
                    onChange={(event) => {
                      setEmailOrPhone(event.target.value)
                      setIdentifierError(null)
                      setFormError(null)
                    }}
                    aria-invalid={Boolean(identifierError)}
                    required
                    disabled={isSubmitting}
                  />
                  {identifierError && <FieldError>{identifierError}</FieldError>}
                </Field>

                <Field data-invalid={Boolean(passwordError)}>
                  <FieldLabel htmlFor="driver-password">Password</FieldLabel>
                  <Input
                    id="driver-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value)
                      setPasswordError(null)
                      setFormError(null)
                    }}
                    aria-invalid={Boolean(passwordError)}
                    required
                    disabled={isSubmitting}
                  />
                  {passwordError && <FieldError>{passwordError}</FieldError>}
                </Field>

                <Button
                  type="submit"
                  className="min-h-11 w-full"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <LoaderCircle
                        className="animate-spin"
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                      Signing in
                    </>
                  ) : (
                    <>
                      Sign in
                      <ArrowRight
                        data-icon="inline-end"
                        aria-hidden="true"
                      />
                    </>
                  )}
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>

        <p className="mt-5 text-center text-sm text-muted-foreground">
          Your route and recipient details are available to verified drivers.
        </p>
      </div>
    </main>
  )
}
