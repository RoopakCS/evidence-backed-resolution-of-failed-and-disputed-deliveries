import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthApiError } from '../api/authApi';
import { createShipment } from '../api/shipmentApi';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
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
import { LocationInput } from '../components/location-input';
import { PhoneCodeSelect } from '../components/phone-code-select';
import { Spinner } from '../components/ui/spinner';
import { PortalHeader } from '../components/PortalHeader';
import type { LoginResponse } from '../types/auth';
import { type ShipmentWriteRequest } from '../types/shipment';
import { cn } from '../lib/utils';
import { phoneWithCode } from '../../../pwa/form-options';
import { firstShipmentErrorStep, shipmentSteps, validateShipmentForm, type ShipmentFormErrors, type ShipmentFormValues } from '../lib/shipment-form';

interface ShipmentFormPageProps {
  session: LoginResponse;
  onSignOut: () => Promise<void>;
}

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

function apiErrorMessage(error: unknown): string {
  return error instanceof AuthApiError
    ? error.message
    : 'Unable to save this shipment. Please try again.';
}

export function ShipmentFormPage({ session, onSignOut }: ShipmentFormPageProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const pendingFocus = useRef<'step' | 'errors' | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const lastStep = step === shipmentSteps.length - 1;
  const [values, setValues] = useState<ShipmentFormValues>(emptyFormValues);
  const [phoneCode, setPhoneCode] = useState('+91');
  const [fieldErrors, setFieldErrors] = useState<ShipmentFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [requirements, setRequirements] = useState({ requireRecipientSignature: false, requireRecipientIdVerification: false, allowAlternateRecipient: false });
  const fieldErrorSummaryRef = useRef<HTMLDivElement>(null);

  const fieldErrorEntries = (
    Object.entries(fieldErrors) as Array<[keyof ShipmentFormValues, string | undefined]>
  ).filter(([field, error]) => Boolean(error) && shipmentSteps[step].fields.includes(field));

  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target === 'step') {
      stepHeadingRef.current?.focus();
      return;
    }
    if (target !== 'errors') return;

    if (fieldErrorEntries.length > 1) {
      fieldErrorSummaryRef.current?.focus();
    } else if (fieldErrorEntries[0]) {
      document.getElementById(`shipment-${fieldErrorEntries[0][0]}`)?.focus();
    }

  });

  const handleChange = (field: keyof ShipmentFormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;
    setFormError(null);

    const errors = validateShipmentForm(values, lastStep ? undefined : shipmentSteps[step].fields);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (lastStep) setStep(firstShipmentErrorStep(errors));
      pendingFocus.current = 'errors';
      return;
    }

    pendingFocus.current = null;
    if (!lastStep) {
      setStep(current => current + 1);
      pendingFocus.current = 'step';
      return;
    }
    setIsSaving(true);
    try {
      const payload: ShipmentWriteRequest = {
        recipientName: values.recipientName.trim(),
        recipientPhone: phoneWithCode(phoneCode, values.recipientPhone),
        addressLine1: values.addressLine1.trim(),
        addressLine2: values.addressLine2.trim(),
        city: values.city.trim(),
        state: values.state.trim(),
        postalCode: values.postalCode.trim(),
        country: values.country.trim(),
        expectedDeliveryDate: new Date(values.expectedDeliveryDate).toISOString(),
      };

      const created = await createShipment({ ...payload, ...requirements });
      navigate(`/shipments/${encodeURIComponent(created.id)}?created=1`);
    } catch (error) {
      if (error instanceof AuthApiError && error.fieldErrors) {
        setFieldErrors(error.fieldErrors);
        setStep(firstShipmentErrorStep(error.fieldErrors));
        if (Object.values(error.fieldErrors).some(Boolean)) pendingFocus.current = 'errors';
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
        {field === 'recipientPhone' ? (
          <div className="flex items-center gap-docket-sm">
            <PhoneCodeSelect
              aria-label="Recipient phone country code"
              value={phoneCode}
              onValueChange={setPhoneCode}
              disabled={isSaving}
              className="w-[120px] shrink-0"
              compact
            />
            <Input
              id={id}
              name={field}
              type={options.type ?? 'text'}
              value={values[field]}
              onChange={(event) => handleChange(field, event.target.value)}
              maxLength={options.maxLength}
              autoComplete={options.autoComplete}
              required
              disabled={isSaving}
              aria-invalid={Boolean(error)}
              aria-describedby={[descriptionId, errorId].filter(Boolean).join(' ') || undefined}
            />
          </div>
        ) : field === 'country' || field === 'state' || field === 'city' ? (
          <LocationInput
            id={id}
            kind={field}
            country={values.country}
            state={values.state}
            name={field}
            value={values[field]}
            onValueChange={(next) => handleChange(field, next)}
            maxLength={options.maxLength}
            autoComplete={options.autoComplete}
            required
            disabled={isSaving}
            aria-invalid={Boolean(error)}
            aria-describedby={[descriptionId, errorId].filter(Boolean).join(' ') || undefined}
          />
        ) : (
          <Input
            id={id}
            name={field}
            type={options.type ?? 'text'}
            value={values[field]}
            onChange={(event) => handleChange(field, event.target.value)}
            maxLength={options.maxLength}
            autoComplete={options.autoComplete}
            required={field !== 'addressLine2'}
            disabled={isSaving}
            aria-invalid={Boolean(error)}
            aria-describedby={[descriptionId, errorId].filter(Boolean).join(' ') || undefined}
          />
        )}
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

        <div className="mb-docket-xl">
          <p className="mb-docket-sm text-sm text-muted-foreground">Shipment details</p>
          <h1 className="font-display text-3xl font-medium">
            Create shipment
          </h1>
          <p className="mt-2 text-muted-foreground">
            Add the details one step at a time
          </p>
        </div>

        <ol aria-label="Shipment creation progress" className="mb-docket-lg grid grid-cols-4 gap-docket-sm">
          {shipmentSteps.map((item, index) => <li key={item.title} aria-current={index === step ? 'step' : undefined}
            className={cn('border-t-2 pt-docket-sm', index <= step ? 'border-primary' : 'border-border')}>
            <span className={cn('flex items-center gap-docket-xs text-xs', index === step ? 'font-medium text-primary' : 'text-muted-foreground')}>
              {index < step ? <Check className="size-3 shrink-0" aria-hidden="true" /> : <span>{index + 1}</span>}
              <span className="hidden sm:inline">{item.title}</span>
              <span className="sr-only sm:hidden">{item.title}{index < step ? ', completed' : ''}</span>
            </span>
          </li>)}
        </ol>

        <Card>
          <CardHeader>
            <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">Step {step + 1} of {shipmentSteps.length}</p>
            <CardTitle ref={stepHeadingRef} tabIndex={-1} className="focus:outline-none">{shipmentSteps[step].title}</CardTitle>
            <CardDescription>{shipmentSteps[step].description}</CardDescription>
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

            <form onSubmit={handleSubmit} noValidate>
              <FieldGroup>
                {step === 0 && <FieldSet>
                  <FieldLegend className="sr-only">Recipient</FieldLegend>
                  <FieldGroup>
                    {renderField('recipientName', { maxLength: 150, autoComplete: 'name' })}
                    {renderField('recipientPhone', { type: 'tel', maxLength: 20, autoComplete: 'tel' })}
                  </FieldGroup>
                </FieldSet>}

                {step === 1 && <FieldSet>
                  <FieldLegend className="sr-only">Delivery address</FieldLegend>
                  <FieldGroup className="grid gap-docket-md sm:grid-cols-2">
                    <div className="sm:col-span-2">{renderField('addressLine1', { maxLength: 200, autoComplete: 'address-line1' })}</div>
                    <div className="sm:col-span-2">{renderField('addressLine2', { maxLength: 200, autoComplete: 'address-line2' })}</div>
                    {renderField('city', { maxLength: 100, autoComplete: 'address-level2' })}
                    {renderField('state', { maxLength: 100, autoComplete: 'address-level1' })}
                    {renderField('postalCode', { maxLength: 20, autoComplete: 'postal-code' })}
                    {renderField('country', { maxLength: 100, autoComplete: 'country-name' })}
                  </FieldGroup>
                </FieldSet>}

                {step === 2 && <FieldSet>
                  <FieldLegend className="sr-only">Delivery time</FieldLegend>
                  {renderField('expectedDeliveryDate', {
                    type: 'datetime-local',
                    description: 'Enter the time in your local time zone.',
                  })}
                </FieldSet>}

                {step === 3 && <FieldSet>
                  <FieldLegend className="sr-only">Recipient requirements</FieldLegend>
                  <dl className="grid gap-docket-sm border-b border-border pb-docket-md text-sm">
                    <div><dt className="text-muted-foreground">Recipient</dt><dd className="font-medium wrap-anywhere">{values.recipientName} · {values.recipientPhone}</dd></div>
                    <div><dt className="text-muted-foreground">Destination</dt><dd className="wrap-anywhere">{[values.addressLine1, values.addressLine2, values.city, values.state, values.postalCode, values.country].filter(Boolean).join(', ')}</dd></div>
                  </dl>
                  <FieldDescription>These requirements stay with the parcel and cannot be changed after creation.</FieldDescription>
                  <FieldGroup className="gap-docket-sm">
                    {([
                      ['requireRecipientSignature', 'Require recipient signature'],
                      ['requireRecipientIdVerification', 'Require recipient ID verification'],
                      ['allowAlternateRecipient', 'Allow an alternate recipient'],
                    ] as const).map(([key, label]) => <Field key={key}>
                      <div className="flex min-h-11 items-center gap-3 rounded-lg border border-border px-docket-md py-3 text-sm">
                        <Checkbox
                          id={`req-${key}`}
                          className="size-5"
                          checked={requirements[key]}
                          disabled={isSaving}
                          onCheckedChange={checked => setRequirements(current => ({ ...current, [key]: checked === true }))}
                        />
                        <FieldLabel htmlFor={`req-${key}`} className="flex-1 cursor-pointer font-normal">
                          {label}
                        </FieldLabel>
                      </div>
                      {key === 'allowAlternateRecipient' && <FieldDescription>Not available for handovers that require ID verification</FieldDescription>}
                    </Field>)}
                  </FieldGroup>
                </FieldSet>}
              </FieldGroup>

              <div className="mt-docket-lg flex flex-col gap-docket-sm border-t border-border pt-docket-md sm:flex-row sm:items-center sm:justify-between">
                <Button type="button" variant="ghost" className="order-last sm:order-first" onClick={() => navigate('/shipments')} disabled={isSaving}>Cancel</Button>
                <div className={cn('grid w-full gap-docket-sm sm:flex sm:w-auto', step > 0 ? 'grid-cols-2' : 'grid-cols-1')}>
                  {step > 0 && <Button type="button" variant="outline" disabled={isSaving} onClick={() => {
                    setStep(current => current - 1);
                    setFieldErrors({});
                    setFormError(null);
                    pendingFocus.current = 'step';
                  }}><ArrowLeft data-icon="inline-start" aria-hidden="true" />Back</Button>}
                  <Button type="submit" disabled={isSaving}>
                    {isSaving ? <><Spinner data-icon="inline-start" aria-hidden="true" />Creating…</> :
                      lastStep ? 'Create shipment' : <>Continue<ArrowRight data-icon="inline-end" aria-hidden="true" /></>}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
