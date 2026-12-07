import { useState, type FormEvent } from 'react'
import { PackageCheck, ShieldCheck } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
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
    <main className="flex min-h-screen items-center justify-center bg-page-background p-docket-md">
      <Card className="w-full max-w-md rounded-2xl border-border shadow-card">
        <CardHeader className="gap-docket-sm">
          <div className="flex items-center gap-docket-sm">
            <div className="flex size-10 items-center justify-center rounded-xl bg-secondary text-primary">
              <PackageCheck className="size-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="font-heading text-lg font-bold leading-none tracking-tight text-foreground">
                docket
              </span>
              <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Delivery Operations
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-docket-xs pt-docket-sm">
            <CardTitle className="font-heading text-2xl font-bold tracking-tight">
              Sign in to operations
            </CardTitle>
            <CardDescription>
              Use your Administrator or Support Agent account to manage dispatch, tickets, and delivery evidence.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-docket-md">
          {notice && (
            <Alert role="status">
              <AlertTitle>Session notice</AlertTitle>
              <AlertDescription>{notice}</AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive" role="alert">
              <AlertTitle>Unable to sign in</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={(event) => void handleSubmit(event)}>
            <FieldGroup className="gap-docket-md">
              <Field data-disabled={isSubmitting || undefined}>
                <FieldLabel htmlFor="admin-identifier">Email or phone</FieldLabel>
                <Input
                  id="admin-identifier"
                  type="text"
                  autoComplete="username"
                  required
                  value={emailOrPhone}
                  onChange={(event) => setEmailOrPhone(event.target.value)}
                  disabled={isSubmitting}
                  className="min-h-11"
                />
                <FieldDescription>
                  Enter the email address or phone number on your Docket operations account.
                </FieldDescription>
              </Field>

              <Field data-disabled={isSubmitting || undefined}>
                <FieldLabel htmlFor="admin-password">Password</FieldLabel>
                <Input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={isSubmitting}
                  className="min-h-11"
                />
              </Field>

              <Button type="submit" disabled={isSubmitting} className="min-h-11 w-full">
                {isSubmitting && <Spinner data-icon="inline-start" aria-hidden="true" />}
                {isSubmitting ? 'Signing in…' : 'Sign in'}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>

        <CardFooter className="justify-center border-t border-border pt-docket-md">
          <p className="flex items-center gap-docket-xs text-xs text-muted-foreground">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            <span>Protected by Docket Identity</span>
          </p>
        </CardFooter>
      </Card>
    </main>
  )
}
