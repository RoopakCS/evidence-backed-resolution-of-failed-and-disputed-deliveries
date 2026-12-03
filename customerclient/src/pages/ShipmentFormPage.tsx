import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AuthApiError } from '../api/authApi';
import { createShipment, getShipment, updateShipment } from '../api/shipmentApi';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
  FieldLegend,
} from '../components/ui/field';
import { Input } from '../components/ui/input';
import { PortalHeader } from '../components/PortalHeader';
import type { LoginResponse } from '../types/auth';
import { isShipmentEditable, type ShipmentWriteRequest } from '../types/shipment';

interface ShipmentFormPageProps {
  session: LoginResponse;
  onSignOut: () => Promise<void>;
}

interface ShipmentFormValues {
  recipientName: string;
  recipientPhone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  expectedDeliveryDate: string;
}

type ShipmentFormErrors = Partial<Record<keyof ShipmentFormValues, string>>;

const shipmentFieldLabels: Record<keyof ShipmentFormValues, string> = {
  recipientName: 'Recipient name',
  recipientPhone: 'Recipient phone',
  addressLine1: 'Street address',
  addressLine2: 'Apartment, suite, etc. (optional)',
  city: 'City',
  state: 'State or province',
  postalCode: 'Postal code',
  country: 'Country',
  expectedDeliveryDate: 'Expected delivery date and time',
};

function emptyFormValues(): ShipmentFormValues {
  return {
    recipientName: '',
    recipientPhone: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    postalCode: '',
    country: '',
    expectedDeliveryDate: '',
  };
}

function toLocalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function validate(values: ShipmentFormValues): ShipmentFormErrors {
  const errors: ShipmentFormErrors = {};
  const requiredFields: Array<keyof ShipmentFormValues> = [
    'recipientName',
    'recipientPhone',
    'addressLine1',
    'city',
    'state',
    'postalCode',
    'country',
    'expectedDeliveryDate',
  ];

  for (const field of requiredFields) {
    if (!values[field].trim()) {
      errors[field] = 'This field is required.';
    }
  }

  const limits: Partial<Record<keyof ShipmentFormValues, number>> = {
    recipientName: 150,
    recipientPhone: 20,
    addressLine1: 200,
    addressLine2: 200,
    city: 100,
    state: 100,
    postalCode: 20,
    country: 100,
  };

  for (const [field, limit] of Object.entries(limits) as Array<
    [keyof ShipmentFormValues, number]
  >) {
    if (values[field].trim().length > limit) {
      errors[field] = `Must be ${limit} characters or fewer.`;
    }
  }

  if (
    values.expectedDeliveryDate &&
    Number.isNaN(new Date(values.expectedDeliveryDate).getTime())
  ) {
    errors.expectedDeliveryDate = 'Enter a valid delivery date and time.';
  }

  return errors;
}

function apiErrorMessage(error: unknown): string {
  return error instanceof AuthApiError
    ? error.message
    : 'Unable to save this shipment. Please try again.';
}

export function ShipmentFormPage({ session, onSignOut }: ShipmentFormPageProps) {
  const { shipmentId } = useParams();
  const navigate = useNavigate();
  const isEditing = Boolean(shipmentId);
  const [values, setValues] = useState<ShipmentFormValues>(emptyFormValues);
  const [fieldErrors, setFieldErrors] = useState<ShipmentFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(isEditing);
  const [isSaving, setIsSaving] = useState(false);
  const [requirements, setRequirements] = useState({ requireRecipientSignature: false, requireRecipientIdVerification: false, allowAlternateRecipient: false });
  const [focusFieldErrors, setFocusFieldErrors] = useState(false);
  const fieldErrorSummaryRef = useRef<HTMLDivElement>(null);

  const fieldErrorEntries = (
    Object.entries(fieldErrors) as Array<[keyof ShipmentFormValues, string | undefined]>
  ).filter(([, error]) => Boolean(error));

  useEffect(() => {
    if (!shipmentId) return;

    let active = true;
    (async () => {
      try {
        const shipment = await getShipment(shipmentId);
        if (!active) return;
        if (!isShipmentEditable(shipment.status)) {
          setFormError(`This shipment can’t be edited while it is ${shipment.status}.`);
          return;
        }

        setValues({
          // Delivery requirements remain immutable after customer creation.
          recipientName: shipment.recipientName,
          recipientPhone: shipment.recipientPhone,
          addressLine1: shipment.addressLine1,
          addressLine2: shipment.addressLine2 ?? '',
          city: shipment.city,
          state: shipment.state,
          postalCode: shipment.postalCode,
          country: shipment.country,
          expectedDeliveryDate: toLocalDateTime(shipment.expectedDeliveryDate),
        });
        setRequirements({ requireRecipientSignature: shipment.requireRecipientSignature, requireRecipientIdVerification: shipment.requireRecipientIdVerification, allowAlternateRecipient: shipment.allowAlternateRecipient });
      } catch (error) {
        if (active) setFormError(apiErrorMessage(error));
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [shipmentId]);

  useEffect(() => {
    if (!focusFieldErrors) return;

    if (fieldErrorEntries.length > 1) {
      fieldErrorSummaryRef.current?.focus();
    } else if (fieldErrorEntries[0]) {
      document.getElementById(`shipment-${fieldErrorEntries[0][0]}`)?.focus();
    }

    setFocusFieldErrors(false);
  }, [fieldErrorEntries, focusFieldErrors]);

  const handleChange = (field: keyof ShipmentFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFocusFieldErrors(true);
      return;
    }

    setFocusFieldErrors(false);
    setIsSaving(true);
    try {
      const payload: ShipmentWriteRequest = {
        recipientName: values.recipientName.trim(),
        recipientPhone: values.recipientPhone.trim(),
        addressLine1: values.addressLine1.trim(),
        addressLine2: values.addressLine2.trim(),
        city: values.city.trim(),
        state: values.state.trim(),
        postalCode: values.postalCode.trim(),
        country: values.country.trim(),
        expectedDeliveryDate: new Date(values.expectedDeliveryDate).toISOString(),
      };

      if (shipmentId) {
        await updateShipment(shipmentId, payload);
      } else {
        await createShipment({ ...payload, ...requirements });
      }

      navigate('/shipments');
    } catch (error) {
      if (error instanceof AuthApiError && error.fieldErrors) {
        setFieldErrors((current) => ({ ...current, ...error.fieldErrors }));
        setFocusFieldErrors(Object.values(error.fieldErrors).some(Boolean));
      }
      setFormError(apiErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const renderField = (
    field: keyof ShipmentFormValues,
    options: {
      type?: string;
      maxLength?: number;
      autoComplete?: string;
      description?: string;
    } = {},
  ) => {
    const id = `shipment-${field}`;
    const error = fieldErrors[field];
    const descriptionId = options.description ? `${id}-description` : undefined;
    const errorId = error ? `${id}-error` : undefined;

    return (
      <Field key={field} data-invalid={Boolean(error)}>
        <FieldLabel htmlFor={id}>{shipmentFieldLabels[field]}</FieldLabel>
        <Input
          id={id}
          name={field}
          type={options.type ?? 'text'}
          value={values[field]}
          onChange={(event) => handleChange(field, event.target.value)}
          maxLength={options.maxLength}
          autoComplete={options.autoComplete}
          required={field !== 'addressLine2'}
          disabled={isLoading || isSaving}
          aria-invalid={Boolean(error)}
          aria-describedby={[descriptionId, errorId].filter(Boolean).join(' ') || undefined}
        />
        {options.description && (
          <FieldDescription id={descriptionId}>{options.description}</FieldDescription>
        )}
        {error && <FieldError id={errorId}>{error}</FieldError>}
      </Field>
    );
  };

  return (
    <div className="min-h-svh bg-page-background portal-shell">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-xl bg-background px-4 py-3 font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-[3px] focus:ring-ring/20"
      >
        Skip to content
      </a>
      <PortalHeader session={session} activePage="shipments" onSignOut={onSignOut} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12"
      >
        <Button asChild variant="ghost" className="mb-5 px-0">
          <Link to="/shipments">
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            My shipments
          </Link>
        </Button>

        <div className="mb-7">
          <p className="mb-2 text-sm font-semibold text-docket-accent">SHIPMENT DETAILS</p>
          <h1 className="font-display text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
            {isEditing ? 'Edit shipment' : 'Create shipment'}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {isEditing
              ? 'Update the recipient and delivery details for this shipment.'
              : 'Enter the recipient and delivery details to create a shipment.'}
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Recipient and delivery address</CardTitle>
            <CardDescription>
              The customer account is attached automatically when you create a shipment.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {formError && (
              <Alert variant="destructive" className="mb-6">
                {formError}
              </Alert>
            )}

            {fieldErrorEntries.length > 1 && (
              <div
                ref={fieldErrorSummaryRef}
                tabIndex={-1}
                role="region"
                aria-label="Form errors"
                className="mb-6 rounded-xl focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20"
              >
                <Alert variant="destructive">
                  <p className="font-semibold">Review these fields:</p>
                  <ul className="mt-2 list-inside list-disc">
                    {fieldErrorEntries.map(([field, error]) => (
                      <li key={field}>
                        <a className="underline underline-offset-2" href={`#shipment-${field}`}>
                          {shipmentFieldLabels[field]}: {error}
                        </a>
                      </li>
                    ))}
                  </ul>
                </Alert>
              </div>
            )}

            {isLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground" role="status">
                Loading shipment details…
              </p>
            ) : formError && isEditing && !values.recipientName ? (
              <div className="flex justify-end">
                <Button asChild variant="outline">
                  <Link to="/shipments">Back to my shipments</Link>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate>
                <FieldGroup>
                  <FieldSet>
                    <FieldLegend>Recipient requirements</FieldLegend>
                    <p className="text-sm text-muted-foreground">Choose independently at shipment creation. These requirements stay with the parcel when a different driver is assigned.</p>
                    {([
                      ['requireRecipientSignature', 'Require recipient signature'],
                      ['requireRecipientIdVerification', 'Require recipient ID verification'],
                      ['allowAlternateRecipient', 'Allow an alternate recipient (not available for ID-restricted handover)'],
                    ] as const).map(([key, label]) => <label key={key} className="flex min-h-11 items-center gap-docket-md text-sm">
                      <input type="checkbox" className="size-5 accent-primary" checked={requirements[key]} disabled={isEditing || isSaving}
                        onChange={event => setRequirements(current => ({ ...current, [key]: event.target.checked }))} />{label}
                    </label>)}
                    {isEditing && <p className="text-sm text-muted-foreground">These customer-selected requirements cannot be changed after creation.</p>}
                  </FieldSet>
                  <FieldSet>
                    <FieldLegend>Recipient</FieldLegend>
                    <FieldGroup className="grid gap-5 sm:grid-cols-2">
                      {renderField('recipientName', {
                        maxLength: 150,
                        autoComplete: 'name',
                      })}
                      {renderField('recipientPhone', {
                        type: 'tel',
                        maxLength: 20,
                        autoComplete: 'tel',
                      })}
                    </FieldGroup>
                  </FieldSet>

                  <FieldSet>
                    <FieldLegend>Delivery address</FieldLegend>
                    <FieldGroup className="grid gap-5 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        {renderField('addressLine1', {
                          maxLength: 200,
                          autoComplete: 'address-line1',
                        })}
                      </div>
                      <div className="sm:col-span-2">
                        {renderField('addressLine2', {
                          maxLength: 200,
                          autoComplete: 'address-line2',
                        })}
                      </div>
                      {renderField('city', { maxLength: 100, autoComplete: 'address-level2' })}
                      {renderField('state', {
                        maxLength: 100,
                        autoComplete: 'address-level1',
                      })}
                      {renderField('postalCode', {
                        maxLength: 20,
                        autoComplete: 'postal-code',
                      })}
                      {renderField('country', {
                        maxLength: 100,
                        autoComplete: 'country-name',
                      })}
                    </FieldGroup>
                  </FieldSet>

                  <FieldGroup>
                    {renderField('expectedDeliveryDate', {
                      type: 'datetime-local',
                      description: 'Enter the time in your local time zone.',
                    })}
                  </FieldGroup>
                </FieldGroup>

                <div className="mt-8 flex flex-col-reverse justify-end gap-3 border-t border-border pt-5 sm:flex-row">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate('/shipments')}
                    disabled={isSaving}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSaving}>
                    {isSaving
                      ? 'Saving shipment…'
                      : isEditing
                        ? 'Save changes'
                        : 'Create shipment'}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
