import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Camera,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  MapPin,
  Package,
  ShieldCheck,
} from 'lucide-react'
import { DriverApiError, loginDriver, type DriverSession } from '@/api/driverApi'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'

interface DriverLoginProps {
  notice: string | null
  onLogin: (session: DriverSession) => void
}

const driverHighlights = [
  {
    icon: MapPin,
    title: 'Clear route overview',
    description: 'See assigned stops, recipient contacts, and delivery notes at a glance.',
  },
  {
    icon: Camera,
    title: 'Fast attempt evidence',
    description: 'Record delivery outcomes and attach photos or signatures on the spot.',
  },
  {
    icon: ShieldCheck,
    title: 'Verified chain of proof',
    description: 'Every upload is hashed and linked to the shipment timeline.',
  },
] as const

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
    if (isSubmitting) return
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
    <div className="min-h-svh bg-page-background p-docket-sm sm:p-docket-md">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-xl bg-background px-4 py-3 font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-[3px] focus:ring-ring/20"
      >
        Skip to content
      </a>

      <div className="mx-auto grid min-h-[calc(100svh-2rem)] max-w-7xl overflow-hidden rounded-2xl border border-border bg-background md:grid-cols-[2fr_3fr]">
        <aside
          aria-label="Docket Driver overview"
          className="hidden flex-col justify-between bg-primary p-docket-xl text-primary-foreground md:flex"
        >
          <div className="flex flex-col gap-docket-lg">
            <div className="flex items-center gap-docket-sm">
              <span className="grid size-10 place-items-center rounded-lg bg-primary-foreground/15 text-primary-foreground">
                <Package className="size-5" aria-hidden="true" />
              </span>
              <span className="font-display text-2xl font-bold tracking-tight">
                Docket
              </span>
              <span className="rounded-md bg-primary-foreground/15 px-2 py-0.5 text-xs font-semibold tracking-wide">
                Driver
              </span>
            </div>

            <div className="mt-docket-md space-y-docket-sm">
              <h2 className="font-display text-3xl font-bold tracking-tight lg:text-4xl">
                Deliver. Document.
                <br />
                Stay on schedule.
              </h2>
              <p className="max-w-sm text-sm leading-relaxed text-primary-foreground/85">
                Access your assigned route, follow recipient delivery instructions, and capture verifiable proof at every stop.
              </p>
            </div>
          </div>

          <ul className="flex flex-col gap-docket-md">
            {driverHighlights.map(({ icon: Icon, title, description }) => (
              <li
                key={title}
                className="flex items-start gap-docket-sm rounded-xl bg-primary-foreground/10 p-docket-md"
              >
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-foreground/15"
                  aria-hidden="true"
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-primary-foreground/80">
                    {description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </aside>

        <div className="flex min-w-0 flex-col">
          <div className="flex items-center justify-between gap-docket-sm p-docket-md lg:p-docket-lg">
            <div className="flex items-center gap-docket-sm md:hidden">
              <span
                className="grid size-9 place-items-center rounded-lg bg-primary font-display text-lg font-bold text-primary-foreground"
                aria-hidden="true"
              >
                D
              </span>
              <span className="font-display text-lg font-bold tracking-tight text-foreground">
                Docket
              </span>
            </div>
            <Badge variant="outline" className="ml-auto">
              Driver portal
            </Badge>
          </div>

          <main
            id="main-content"
            className="flex flex-1 items-center justify-center px-docket-md py-docket-xl sm:px-docket-xl lg:px-docket-2xl"
          >
            <div className="w-full max-w-[448px]">
              <Card className="auth-form border-0 py-0 shadow-none">
                <CardHeader className="px-0 pb-docket-lg pt-0">
                  <CardTitle
                    role="heading"
                    aria-level={1}
                    className="font-display text-3xl font-bold tracking-tight"
                  >
                    Sign in to Docket
                  </CardTitle>
                  <CardDescription>
                    Use your driver account to view assigned deliveries and record attempt evidence.
                  </CardDescription>
                </CardHeader>

                <CardContent className="px-0 pb-docket-lg">
                  {notice && (
                    <Alert className="mb-docket-md">
                      <AlertTitle>Signed out</AlertTitle>
                      <AlertDescription>{notice}</AlertDescription>
                    </Alert>
                  )}

                  {formError && (
                    <Alert variant="destructive" className="mb-docket-md">
                      <AlertTitle>Sign-in failed</AlertTitle>
                      <AlertDescription>{formError}</AlertDescription>
                    </Alert>
                  )}

                  <form onSubmit={handleSubmit} noValidate>
                    <FieldGroup>
                      <Field data-invalid={Boolean(identifierError)}>
                        <FieldLabel htmlFor="driver-identifier">
                          Email or phone number
                        </FieldLabel>
                        <InputGroup className="h-11">
                          <InputGroupAddon>
                            <Mail aria-hidden="true" />
                          </InputGroupAddon>
                          <InputGroupInput
                            id="driver-identifier"
                            name="emailOrPhone"
                            type="text"
                            autoComplete="username"
                            autoCapitalize="none"
                            placeholder="Email address or phone number"
                            value={emailOrPhone}
                            onChange={(event) => {
                              setEmailOrPhone(event.target.value)
                              setIdentifierError(null)
                              setFormError(null)
                            }}
                            aria-invalid={Boolean(identifierError)}
                            aria-describedby={
                              identifierError ? 'driverIdentifierError' : undefined
                            }
                            required
                            disabled={isSubmitting}
                          />
                        </InputGroup>
                        {identifierError && (
                          <FieldError id="driverIdentifierError">
                            {identifierError}
                          </FieldError>
                        )}
                      </Field>

                      <Field data-invalid={Boolean(passwordError)}>
                        <FieldLabel htmlFor="driver-password">
                          Password
                        </FieldLabel>
                        <InputGroup className="h-11">
                          <InputGroupAddon>
                            <LockKeyhole aria-hidden="true" />
                          </InputGroupAddon>
                          <InputGroupInput
                            id="driver-password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            placeholder="Enter your password"
                            value={password}
                            onChange={(event) => {
                              setPassword(event.target.value)
                              setPasswordError(null)
                              setFormError(null)
                            }}
                            aria-invalid={Boolean(passwordError)}
                            aria-describedby={
                              passwordError ? 'driverPasswordError' : undefined
                            }
                            required
                            disabled={isSubmitting}
                          />
                          <InputGroupAddon align="inline-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={isSubmitting}
                              onClick={() =>
                                setShowPassword((previous) => !previous)
                              }
                              aria-label={
                                showPassword ? 'Hide password' : 'Show password'
                              }
                              aria-pressed={showPassword}
                            >
                              {showPassword ? (
                                <EyeOff aria-hidden="true" />
                              ) : (
                                <Eye aria-hidden="true" />
                              )}
                            </Button>
                          </InputGroupAddon>
                        </InputGroup>
                        {passwordError && (
                          <FieldError id="driverPasswordError">
                            {passwordError}
                          </FieldError>
                        )}
                      </Field>

                      <Button
                        type="submit"
                        className="mt-1 w-full"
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
                            Sign in to Docket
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

                <CardFooter className="border-t-0 bg-transparent px-0 pb-0 pt-0">
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Your route and recipient details are available to verified drivers.
                  </p>
                </CardFooter>
              </Card>
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
