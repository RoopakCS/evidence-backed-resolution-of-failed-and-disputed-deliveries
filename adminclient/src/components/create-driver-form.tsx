import { useRef, type FormEvent } from 'react'
import { UserPlus } from 'lucide-react'
import { mutateAdminJson, type UserProfile } from '@/api/admin-api'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

export function CreateDriverForm({
  disabled,
  onBusyChange,
  onCreated,
  onError,
}: {
  disabled: boolean
  onBusyChange: (busy: boolean) => void
  onCreated: (user: UserProfile) => Promise<void>
  onError: (error: unknown) => void
}) {
  const lock = useRef(false)

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled || lock.current) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const text = (name: string) => String(fields.get(name) ?? '').trim()
    lock.current = true
    onBusyChange(true)
    try {
      const user = await mutateAdminJson<UserProfile>('/api/drivers/accounts', 'POST', {
        firstName: text('firstName'),
        lastName: text('lastName'),
        email: text('email'),
        phoneNumber: text('phoneNumber'),
        role: 'Driver',
        driverProfile: {
          licenseNumber: text('licenseNumber'),
          vehicleType: text('vehicleType'),
          vehicleRegistrationNumber: text('vehicleRegistrationNumber'),
        },
      })
      form.reset()
      await onCreated(user)
    } catch (error) {
      onError(error)
    } finally {
      lock.current = false
      onBusyChange(false)
    }
  }

  return (
    <form onSubmit={(event) => void create(event)} aria-label="Create driver account">
      <fieldset disabled={disabled} className="flex flex-col gap-docket-md">
        <FieldGroup className="grid gap-docket-md sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="driver-first-name">First name</FieldLabel>
            <Input
              id="driver-first-name"
              name="firstName"
              maxLength={100}
              required
              autoComplete="given-name"
              className="min-h-11"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="driver-last-name">Last name</FieldLabel>
            <Input
              id="driver-last-name"
              name="lastName"
              maxLength={100}
              required
              autoComplete="family-name"
              className="min-h-11"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="driver-email">Driver email</FieldLabel>
            <Input
              id="driver-email"
              name="email"
              type="email"
              maxLength={255}
              required
              autoComplete="off"
              className="min-h-11"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="driver-phone">Phone number</FieldLabel>
            <Input
              id="driver-phone"
              name="phoneNumber"
              type="tel"
              maxLength={20}
              required
              autoComplete="off"
              className="min-h-11"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="driver-license">Licence number</FieldLabel>
            <Input
              id="driver-license"
              name="licenseNumber"
              maxLength={50}
              required
              className="min-h-11"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="driver-vehicle-type">Vehicle type</FieldLabel>
            <Input
              id="driver-vehicle-type"
              name="vehicleType"
              maxLength={50}
              required
              placeholder="Van, bike…"
              className="min-h-11"
            />
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="driver-vehicle-reg">Vehicle registration</FieldLabel>
            <Input
              id="driver-vehicle-reg"
              name="vehicleRegistrationNumber"
              maxLength={50}
              required
              className="min-h-11"
            />
          </Field>
        </FieldGroup>

        <FieldDescription>
          New accounts receive an activation email to choose their own password. They remain inactive until activated, pending verification and unavailable.
        </FieldDescription>

        <Button type="submit" disabled={disabled} className="min-h-11 w-full sm:w-fit">
          {disabled ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <UserPlus data-icon="inline-start" aria-hidden="true" />
          )}
          <span>Create driver account</span>
        </Button>
      </fieldset>
    </form>
  )
}
