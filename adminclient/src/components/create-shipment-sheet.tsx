import { useState, type FormEvent } from 'react'
import { LoaderCircle, PackagePlus } from 'lucide-react'
import { ApiError, mutateAdminJson, type ShipmentDetail } from '@/api/admin-api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { LocationInput } from '@/components/location-input'
import { PhoneField } from '@/components/phone-field'
import { phoneWithCode } from '../../../pwa/form-options'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

function optionalNumber(value: FormDataEntryValue | null) {
  const text = String(value ?? '').trim()
  if (!text) return null
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

function formValue(form: FormData, name: string) {
  return String(form.get(name) ?? '').trim()
}

export function CreateShipmentSheet({
  open,
  onOpenChange,
  onCreated,
  onUnauthorized,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (shipment: ShipmentDetail) => void
  onUnauthorized: () => void
}) {
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [country, setCountry] = useState('')
  const [state, setState] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setIsSaving(true)

    const form = new FormData(event.currentTarget)
    const expectedDeliveryDate = new Date(formValue(form, 'expectedDeliveryDate'))
    if (Number.isNaN(expectedDeliveryDate.getTime())) {
      setError('Enter a valid expected delivery date.')
      setIsSaving(false)
      return
    }

    const body = {
      customerId: formValue(form, 'customerId'),
      recipientName: formValue(form, 'recipientName'),
      recipientPhone: phoneWithCode(formValue(form, 'recipientPhoneCountryCode'), formValue(form, 'recipientPhone')),
      addressLine1: formValue(form, 'addressLine1'),
      addressLine2: formValue(form, 'addressLine2') || null,
      city: formValue(form, 'city'),
      state: formValue(form, 'state'),
      postalCode: formValue(form, 'postalCode'),
      country: formValue(form, 'country'),
      latitude: optionalNumber(form.get('latitude')),
      longitude: optionalNumber(form.get('longitude')),
      expectedDeliveryDate: expectedDeliveryDate.toISOString(),
    }

    try {
      const shipment = await mutateAdminJson<ShipmentDetail>(
        '/api/shipments',
        'POST',
        body,
      )
      onCreated(shipment)
      onOpenChange(false)
    } catch (submitError) {
      if (submitError instanceof ApiError && submitError.statusCode === 401) {
        onUnauthorized()
        return
      }
      setError(
        submitError instanceof ApiError
          ? submitError.message
          : 'Shipment could not be created.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create shipment</DialogTitle>
          <DialogDescription>
            Add a shipment through ShipmentManagementService. Enter the customer&apos;s
            existing IdentityService ID.
          </DialogDescription>
        </DialogHeader>

        <form id="create-shipment-form" className="flex min-h-0 flex-1 flex-col gap-docket-md" onSubmit={(event) => void handleSubmit(event)}>
          <div className="-mx-1 flex flex-1 flex-col gap-docket-md overflow-y-auto px-1 py-1">
            {error && (
              <Alert variant="destructive">
                <AlertTitle>Shipment was not created</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <FieldGroup className="grid gap-docket-md sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="create-customer-id">Customer ID</FieldLabel>
                <Input
                  id="create-customer-id"
                  name="customerId"
                  autoComplete="off"
                  pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
                  title="Enter a valid user ID."
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-expected-date">Expected delivery</FieldLabel>
                <Input
                  id="create-expected-date"
                  name="expectedDeliveryDate"
                  type="datetime-local"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-recipient-name">Recipient name</FieldLabel>
                <Input id="create-recipient-name" name="recipientName" maxLength={150} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-recipient-phone">Recipient phone</FieldLabel>
                <PhoneField id="create-recipient-phone" name="recipientPhone" />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-address-line-1">Address line 1</FieldLabel>
                <Input id="create-address-line-1" name="addressLine1" maxLength={200} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-address-line-2">Address line 2</FieldLabel>
                <Input id="create-address-line-2" name="addressLine2" maxLength={200} />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-city">City</FieldLabel>
                <LocationInput id="create-city" kind="city" country={country} state={state} name="city" maxLength={100} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-state">State</FieldLabel>
                <LocationInput id="create-state" kind="state" country={country} value={state} onValueChange={setState} name="state" maxLength={100} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-postal-code">Postal code</FieldLabel>
                <Input id="create-postal-code" name="postalCode" maxLength={20} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-country">Country</FieldLabel>
                <LocationInput id="create-country" kind="country" value={country} onValueChange={setCountry} name="country" maxLength={100} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-latitude">Latitude (optional)</FieldLabel>
                <Input id="create-latitude" name="latitude" type="number" step="any" min="-90" max="90" />
              </Field>
              <Field>
                <FieldLabel htmlFor="create-longitude">Longitude (optional)</FieldLabel>
                <Input id="create-longitude" name="longitude" type="number" step="any" min="-180" max="180" />
              </Field>
            </FieldGroup>
          </div>
          <DialogFooter>
            <Button type="submit" form="create-shipment-form" disabled={isSaving}>
              {isSaving
                ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                : <PackagePlus data-icon="inline-start" aria-hidden="true" />}
              {isSaving ? 'Creating shipment…' : 'Create shipment'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
