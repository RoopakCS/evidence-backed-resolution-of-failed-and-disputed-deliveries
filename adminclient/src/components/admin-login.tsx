import { useState, type FormEvent } from 'react'
import { Camera, Eye, EyeOff, LifeBuoy, Truck } from 'lucide-react'
import { loginAdmin, type AdminSession } from '@/api/admin-api'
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
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

const CASE_PILLARS = [
  {
    icon: Truck,
    title: 'Dispatch & route assignment',
    detail: 'Assign verified drivers and track hub returns',
    meta: 'Shipments',
  },
  {
    icon: Camera,
    title: 'Immutable attempt evidence',
    detail: 'Review timestamped photos, GPS, and signatures',
    meta: 'Evidence',
  },
  {
    icon: LifeBuoy,
    title: 'Exception & dispute triage',
    detail: 'Resolve flagged mismatches from one case record',
    meta: 'Tickets',
  },
] as const

export function AdminLogin({
  onLogin,
}: {
  onLogin: (session: AdminSession) => void
}) {
  const [emailOrPhone, setEmailOrPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)
    try {
      onLogin(await loginAdmin(emailOrPhone.trim(), password))
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Sign-in failed')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-page-background p-docket-md sm:p-docket-lg">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-border bg-card shadow-sm lg:grid-cols-[1.05fr_0.95fr]">
        {/* Left operational context panel */}
        <section
          aria-label="Docket operations overview"
          className="hidden flex-col justify-between border-r border-border bg-secondary/40 p-docket-xl lg:flex"
        >
          <div className="flex items-center gap-docket-sm">
            <DocketLogo className="size-7" />
            <span className="font-heading text-base font-semibold tracking-tight text-foreground">
              Docket Admin
            </span>
          </div>

          <div className="flex flex-col gap-docket-lg">
            <div className="flex flex-col gap-docket-sm">
              <h1 className="font-heading text-2xl font-semibold leading-snug tracking-tight text-foreground">
                Evidence-backed delivery operations
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                One shared case record for dispatch, delivery proof, and exception resolution.
              </p>
            </div>

            <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
              {CASE_PILLARS.map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-docket-sm px-docket-md py-docket-sm"
                >
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                    <item.icon className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-docket-sm">
                      <span className="text-sm font-medium text-foreground">
                        {item.title}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {item.meta}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {item.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-success" aria-hidden="true" />
              <span>Administrators &amp; Support Agents</span>
            </span>
            <span className="tabular-nums">Docket Identity</span>
          </div>
        </section>

        {/* Right sign-in panel */}
        <Card className="rounded-none border-0 bg-card shadow-none">
          <CardHeader className="gap-docket-sm px-docket-lg pt-docket-xl pb-docket-md sm:px-docket-xl">
            <div className="flex items-center gap-docket-sm lg:hidden">
              <DocketLogo className="size-7" />
              <span className="font-heading text-base font-semibold tracking-tight text-foreground">
                Docket Admin
              </span>
            </div>

            <div className="flex flex-col gap-docket-xs">
              <CardTitle className="font-heading text-2xl font-semibold tracking-tight text-foreground">
                Sign in
              </CardTitle>
              <CardDescription className="text-sm text-muted-foreground">
                Enter your operations account credentials
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-docket-md px-docket-lg pb-docket-xl sm:px-docket-xl">
            {error ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>Unable to sign in</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <form onSubmit={(event) => void handleSubmit(event)}>
              <FieldGroup className="gap-docket-md">
                <Field data-disabled={isSubmitting || undefined}>
                  <FieldLabel htmlFor="admin-identifier">Email or phone</FieldLabel>
                  <Input
                    id="admin-identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="name@company.com"
                    required
                    value={emailOrPhone}
                    onChange={(event) => setEmailOrPhone(event.target.value)}
                    disabled={isSubmitting}
                    className="h-11"
                  />
                </Field>

                <Field data-disabled={isSubmitting || undefined}>
                  <FieldLabel htmlFor="admin-password">Password</FieldLabel>
                  <div className="relative">
                    <Input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      disabled={isSubmitting}
                      className="h-11 pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      disabled={isSubmitting}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </Field>

                <Button type="submit" disabled={isSubmitting} className="mt-docket-xs h-11 w-full">
                  {isSubmitting ? <Spinner data-icon="inline-start" aria-hidden="true" /> : null}
                  {isSubmitting ? 'Signing in…' : 'Sign in'}
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
