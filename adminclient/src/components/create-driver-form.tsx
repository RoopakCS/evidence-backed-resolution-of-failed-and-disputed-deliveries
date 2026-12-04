import { useRef, type FormEvent } from 'react'
import { mutateAdminJson, type UserProfile } from '@/api/admin-api'

export function CreateDriverForm({ disabled, onBusyChange, onCreated, onError }: {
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
    lock.current = true; onBusyChange(true)
    try {
      const user = await mutateAdminJson<UserProfile>('/api/drivers/accounts', 'POST', {
        firstName: text('firstName'), lastName: text('lastName'), email: text('email'), phoneNumber: text('phoneNumber'),
        password: String(fields.get('password') ?? ''), role: 'Driver',
        driverProfile: { licenseNumber: text('licenseNumber'), vehicleType: text('vehicleType'), vehicleRegistrationNumber: text('vehicleRegistrationNumber') },
      })
      form.reset()
      await onCreated(user)
    } catch (error) { onError(error) }
    finally { lock.current = false; onBusyChange(false) }
  }
  return <form onSubmit={event => void create(event)} aria-label="Create driver account">
    <p>Create a driver login with licence and vehicle details. Review the account below before verifying it.</p>
    <fieldset disabled={disabled} className="driver-form-grid">
      <label>First name<input name="firstName" maxLength={100} required autoComplete="given-name" /></label>
      <label>Last name<input name="lastName" maxLength={100} required autoComplete="family-name" /></label>
      <label>Driver email<input name="email" type="email" maxLength={255} required autoComplete="off" /></label>
      <label>Phone number<input name="phoneNumber" type="tel" maxLength={20} required autoComplete="off" /></label>
      <label>Initial password<input name="password" type="password" minLength={8} maxLength={100} required autoComplete="new-password" /><small>8–100 characters. Share it directly with the driver.</small></label>
      <label>Licence number<input name="licenseNumber" maxLength={50} required /></label>
      <label>Vehicle type<input name="vehicleType" maxLength={50} required placeholder="Van, bike…" /></label>
      <label>Vehicle registration<input name="vehicleRegistrationNumber" maxLength={50} required /></label>
      <button type="submit" className="primary">Create driver account</button>
    </fieldset>
    <small>New accounts are active, pending verification and unavailable. Drivers control their availability in the Driver app. If a request is interrupted, refresh the driver list before retrying.</small>
  </form>
}
