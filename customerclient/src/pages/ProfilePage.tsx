import { useProfilePhoto } from '../hooks/useProfilePhoto';
import { toast } from 'sonner';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  Lock,
  Pencil,
  Save,
  Truck,
} from 'lucide-react';
import { AuthApiError } from '../api/authApi';
import { getMyShipments } from '../api/shipmentApi';
import { getMyProfile, updateMyProfile, uploadMyProfilePhoto } from '../api/userApi';
import { Alert } from '../components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '../components/ui/input-group';
import { Label } from '../components/ui/label';
import { PortalHeader } from '../components/PortalHeader';
import { cn } from '../lib/utils';
import type { LoginResponse, UserResponse } from '../types/auth';

interface ProfilePageProps {
  session: LoginResponse;
  onSignOut: () => Promise<void>;
}

interface ProfileFormValues {
  firstName: string;
  lastName: string;
  countryCode: string;
  phoneNumber: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pinCode: string;
}

type ProfileFormErrors = Partial<Record<keyof ProfileFormValues, string>>;

const COUNTRY_CODES = [
  { code: '+91', label: '🇮🇳 +91' },
  { code: '+1', label: '🇺🇸 +1' },
  { code: '+44', label: '🇬🇧 +44' },
  { code: '+971', label: '🇦🇪 +971' },
  { code: '+65', label: '🇸🇬 +65' },
] as const;

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const;

const SELECT_CLASS =
  'flex h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20';

function parsePhoneNumber(rawPhone: string): { countryCode: string; phoneNumber: string } {
  const trimmed = rawPhone.trim();
  const sortedCodes = [...COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length);
  for (const { code } of sortedCodes) {
    if (trimmed.startsWith(code)) {
      return {
        countryCode: code,
        phoneNumber: trimmed.slice(code.length).trim(),
      };
    }
  }
  return { countryCode: '+91', phoneNumber: trimmed };
}

function parseAddress(rawAddress?: string | null): Pick<
  ProfileFormValues,
  'addressLine1' | 'addressLine2' | 'city' | 'state' | 'pinCode'
> {
  const empty = {
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: 'Tamil Nadu',
    pinCode: '',
  };

  if (!rawAddress?.trim()) return empty;

  const lines = rawAddress
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    const lastLine = lines[lines.length - 1];
    const cityStatePin = lastLine.match(/^(.+?),\s*([^,\d]+?)\s*[-–]\s*(\d{6})$/);
    if (cityStatePin) {
      return {
        addressLine1: lines[0] ?? '',
        addressLine2: lines.length >= 3 ? lines.slice(1, -1).join(', ') : '',
        city: cityStatePin[1].trim(),
        state: cityStatePin[2].trim(),
        pinCode: cityStatePin[3].trim(),
      };
    }
  }

  // Fallback for legacy single-line addresses: preserve full text without losing data.
  return {
    ...empty,
    addressLine1: rawAddress.trim(),
    state: '',
  };
}

function serializeAddress(values: ProfileFormValues): string {
  const lines = [values.addressLine1.trim()];
  if (values.addressLine2.trim()) {
    lines.push(values.addressLine2.trim());
  }
  lines.push(`${values.city.trim()}, ${values.state.trim()} - ${values.pinCode.trim()}`);
  return lines.join('\n');
}

function toFormValues(user: UserResponse): ProfileFormValues {
  const parsedPhone = parsePhoneNumber(user.phoneNumber);
  const parsedAddress = parseAddress(user.address);
  return {
    firstName: user.firstName,
    lastName: user.lastName,
    countryCode: parsedPhone.countryCode,
    phoneNumber: parsedPhone.phoneNumber,
    ...parsedAddress,
  };
}

function formatMemberSince(createdAt?: string): string | null {
  if (!createdAt) return null;
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function getInitials(firstName: string, lastName: string, email: string): string {
  const initials = [firstName, lastName]
    .map((name) => Array.from(name.trim())[0] ?? '')
    .join('')
    .toLocaleUpperCase();
  return initials || Array.from(email)[0]?.toLocaleUpperCase() || '?';
}

function validateProfileForm(values: ProfileFormValues): ProfileFormErrors {
  const errors: ProfileFormErrors = {};

  const firstName = values.firstName.trim();
  if (!firstName) {
    errors.firstName = 'First name is required';
  } else if (firstName.length > 100) {
    errors.firstName = 'First name cannot exceed 100 characters';
  }

  const lastName = values.lastName.trim();
  if (!lastName) {
    errors.lastName = 'Last name is required';
  } else if (lastName.length > 100) {
    errors.lastName = 'Last name cannot exceed 100 characters';
  }

  const digits = values.phoneNumber.replace(/[\s()-]/g, '');
  if (!digits) {
    errors.phoneNumber = 'Phone number is required';
  } else if (values.countryCode === '+91') {
    if (!/^[6-9]\d{9}$/.test(digits)) {
      errors.phoneNumber = 'Enter a valid 10-digit Indian mobile number';
    }
  } else if (!/^\d{7,15}$/.test(digits)) {
    errors.phoneNumber = 'Enter a valid phone number';
  }

  if (!values.addressLine1.trim()) {
    errors.addressLine1 = 'Address line 1 is required';
  }

  if (!values.city.trim()) {
    errors.city = 'City is required';
  }

  if (!values.state.trim()) {
    errors.state = 'State is required';
  }

  const pinCode = values.pinCode.trim();
  if (!pinCode) {
    errors.pinCode = 'PIN code is required';
  } else if (!/^[1-9]\d{5}$/.test(pinCode)) {
    errors.pinCode = 'Enter a valid 6-digit PIN code';
  }

  if (!errors.addressLine1 && serializeAddress(values).length > 500) {
    errors.addressLine1 = 'Combined address cannot exceed 500 characters';
  }

  return errors;
}

export function ProfilePage({ session, onSignOut }: ProfilePageProps) {
  const [profileUser, setProfileUser] = useState<UserResponse>(session.user);
  const [savedValues, setSavedValues] = useState<ProfileFormValues>(() => toFormValues(session.user));
  const [values, setValues] = useState<ProfileFormValues>(() => toFormValues(session.user));
  const [shipmentCount, setShipmentCount] = useState<number | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ProfileFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const photoPending = useRef(false);
  const profilePhotoUrl = useProfilePhoto(profileUser.profilePhotoVersion, profileUser.id);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [profileResult, shipmentsResult] = await Promise.allSettled([
        getMyProfile(),
        getMyShipments(1, 100),
      ]);
      if (!active) return;

      if (profileResult.status === 'fulfilled') {
        const user = profileResult.value;
        const nextValues = toFormValues(user);
        setProfileUser(user);
        setSavedValues(nextValues);
        setValues(nextValues);
      } else {
        const error = profileResult.reason;
        setFormError(
          error instanceof AuthApiError
            ? error.message
            : 'Unable to load your latest profile details. Please try again.',
        );
      }

      if (shipmentsResult.status === 'fulfilled') {
        setShipmentCount(shipmentsResult.value.length);
      }

      setIsLoading(false);
    })();

    return () => {
      active = false;
    };
  }, []);

  const isDirty = useMemo(
    () =>
      (Object.keys(savedValues) as Array<keyof ProfileFormValues>).some(
        (key) => values[key] !== savedValues[key],
      ),
    [values, savedValues],
  );

  const handleChange = (field: keyof ProfileFormValues, value: string) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((previous) => ({ ...previous, [field]: undefined }));
    }
    if (formError) setFormError(null);
    if (saveMessage) setSaveMessage(null);
    if (photoNotice) setPhotoNotice(null);
  };

  const handleCancel = () => {
    setValues(savedValues);
    setFieldErrors({});
    setFormError(null);
    setSaveMessage(null);
    setPhotoNotice(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving || !isDirty) return;

    setFormError(null);
    setSaveMessage(null);
    setPhotoNotice(null);

    const validationErrors = validateProfileForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setIsSaving(true);
    try {
      const normalizedDigits = values.phoneNumber.replace(/[\s()-]/g, '');
      const updated = await updateMyProfile({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        phoneNumber: `${values.countryCode}${normalizedDigits}`,
        address: serializeAddress(values),
      });
      const nextValues = toFormValues(updated);
      setProfileUser(updated);
      setSavedValues(nextValues);
      setValues(nextValues);
      setFieldErrors({});
      setSaveMessage('Your profile has been updated.');
      toast.success('Profile updated.');
    } catch (error) {
      if (error instanceof AuthApiError) {
        if (error.fieldErrors) {
          setFieldErrors((previous) => ({ ...previous, ...error.fieldErrors }));
        }
        setFormError(error.message);
      } else {
        setFormError('Unable to update profile right now. Please try again.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || photoPending.current) return;
    photoPending.current = true;
    setIsUploadingPhoto(true);
    setPhotoNotice(null);
    setPhotoError(null);
    try {
      const updated = await uploadMyProfilePhoto(file);
      setProfileUser(updated);
      setPhotoNotice('Your profile photo has been updated.');
      toast.success('Profile photo updated.');
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Unable to upload your photo. Please try again.');
    } finally {
      photoPending.current = false;
      setIsUploadingPhoto(false);
    }
  };

  const fullName = `${profileUser.firstName} ${profileUser.lastName}`.trim();
  const initials = getInitials(profileUser.firstName, profileUser.lastName, profileUser.email);
  const memberSince = formatMemberSince(profileUser.createdAt);
  const stateOptions = values.state && !INDIAN_STATES.includes(values.state as (typeof INDIAN_STATES)[number])
    ? [values.state, ...INDIAN_STATES]
    : INDIAN_STATES;

  return (
    <div className="min-h-svh bg-page-background portal-shell">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-xl bg-background px-4 py-3 font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-[3px] focus:ring-ring/20"
      >
        Skip to content
      </a>
      <PortalHeader session={session} activePage="profile" onSignOut={onSignOut} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1200px] px-docket-md py-docket-xl sm:px-docket-lg lg:px-docket-xl"
      >
        <header className="mb-docket-xl flex flex-col gap-docket-sm">
          <h1 className="font-display text-3xl font-medium text-foreground">
            Your profile
          </h1>
          <p className="mt-docket-sm text-sm text-muted-foreground sm:text-base">
            Personal details, contact information, and your delivery address
          </p>
        </header>

        <Card className="overflow-hidden rounded-2xl border-border bg-card shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-docket-lg border-b border-border px-docket-lg py-docket-lg sm:px-docket-xl">
            <div className="flex min-w-0 items-center gap-docket-lg">
              <div className="relative shrink-0">
                <Avatar className="size-20 bg-secondary text-primary">
                  <AvatarImage src={profilePhotoUrl} alt="Your profile photo" className="object-cover" />
                  <AvatarFallback className="font-display text-2xl font-medium">
                    {initials}
                  </AvatarFallback>
                </Avatar>
              </div>

              <div className="min-w-0">
                <h2 className="truncate font-display text-xl font-medium text-foreground">
                  {fullName || profileUser.email}
                </h2>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">
                  {profileUser.email} <span aria-hidden="true">·</span> Login email
                </p>
                {(memberSince || shipmentCount !== null) && (
                  <div className="mt-docket-sm flex flex-wrap items-center gap-x-docket-lg gap-y-docket-xs text-sm text-muted-foreground">
                    {memberSince && (
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="size-4 shrink-0" aria-hidden="true" />
                        Member since {memberSince}
                      </span>
                    )}
                    {shipmentCount !== null && (
                      <span className="inline-flex items-center gap-1.5">
                        <Truck className="size-4 shrink-0" aria-hidden="true" />
                        {shipmentCount === 100
                          ? '100+ shipments'
                          : `${shipmentCount} ${shipmentCount === 1 ? 'shipment' : 'shipments'}`}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col items-start gap-docket-xs">
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp"
                aria-label="Profile photo" className="hidden" onChange={(event) => { void handlePhotoChange(event); }}
                disabled={isUploadingPhoto || isLoading || isSaving} />
              <Button type="button" variant="outline" disabled={isUploadingPhoto || isLoading || isSaving}
                onClick={() => photoInput.current?.click()}>
                <Pencil data-icon="inline-start" aria-hidden="true" />
                {isUploadingPhoto ? 'Uploading photo…' : 'Change photo'}
              </Button>
              <span className="text-xs text-muted-foreground">JPEG, PNG or WebP · Up to 5 MB</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            <CardContent className="p-0">
              {(formError || saveMessage || photoNotice || photoError) && (
                <div className="border-b border-border px-docket-lg py-docket-md sm:px-docket-xl">
                  {formError && <Alert variant="destructive">{formError}</Alert>}
                  {saveMessage && (
                    <Alert variant="success" role="status" className="flex items-center gap-2">
                      <Check className="size-4 shrink-0" aria-hidden="true" />
                      {saveMessage}
                    </Alert>
                  )}
                  {photoError && <Alert variant="destructive" role="alert">{photoError}</Alert>}
                  {photoNotice && (
                    <Alert role="status">{photoNotice}</Alert>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x lg:divide-border">
                <section
                  aria-labelledby="personal-details-heading"
                  className="space-y-docket-lg px-docket-lg py-docket-lg sm:px-docket-xl sm:py-docket-xl"
                >
                  <div>
                    <h3 id="personal-details-heading" className="font-display text-lg font-medium text-foreground">
                      Personal details
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Used for delivery updates and pickups.
                    </p>
                  </div>

                  <div className="grid gap-docket-md sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="profileFirstName">
                        First name <span className="text-destructive" aria-hidden="true">*</span>
                      </Label>
                      <Input
                        id="profileFirstName"
                        name="firstName"
                        type="text"
                        autoComplete="given-name"
                        value={values.firstName}
                        onChange={(event) => handleChange('firstName', event.target.value)}
                        disabled={isSaving || isLoading}
                        aria-invalid={Boolean(fieldErrors.firstName)}
                        aria-describedby={fieldErrors.firstName ? 'profileFirstNameError' : undefined}
                        required
                      />
                      {fieldErrors.firstName && (
                        <p id="profileFirstNameError" className="text-sm font-medium text-destructive">
                          {fieldErrors.firstName}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="profileLastName">
                        Last name <span className="text-destructive" aria-hidden="true">*</span>
                      </Label>
                      <Input
                        id="profileLastName"
                        name="lastName"
                        type="text"
                        autoComplete="family-name"
                        value={values.lastName}
                        onChange={(event) => handleChange('lastName', event.target.value)}
                        disabled={isSaving || isLoading}
                        aria-invalid={Boolean(fieldErrors.lastName)}
                        aria-describedby={fieldErrors.lastName ? 'profileLastNameError' : undefined}
                        required
                      />
                      {fieldErrors.lastName && (
                        <p id="profileLastNameError" className="text-sm font-medium text-destructive">
                          {fieldErrors.lastName}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="profileEmail">Email</Label>
                    <InputGroup className="h-11 bg-muted">
                      <InputGroupAddon align="inline-start" className="pl-3 text-muted-foreground">
                        <Lock className="size-4" aria-hidden="true" />
                      </InputGroupAddon>
                      <InputGroupInput
                        id="profileEmail"
                        type="email"
                        value={profileUser.email}
                        readOnly
                        disabled
                        aria-describedby="profileEmailHelp"
                        className="h-full text-sm text-muted-foreground"
                      />
                    </InputGroup>
                    <p id="profileEmailHelp" className="text-xs text-muted-foreground">
                      This is your login email.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="profilePhone">
                      Phone number <span className="text-destructive" aria-hidden="true">*</span>
                    </Label>
                    <div className="flex max-w-md items-center gap-docket-sm">
                      <select
                        id="profileCountryCode"
                        name="countryCode"
                        aria-label="Country code"
                        value={values.countryCode}
                        onChange={(event) => handleChange('countryCode', event.target.value)}
                        disabled={isSaving || isLoading}
                        className={cn(SELECT_CLASS, 'w-[104px] shrink-0')}
                      >
                        {COUNTRY_CODES.map((country) => (
                          <option key={country.code} value={country.code}>
                            {country.label}
                          </option>
                        ))}
                      </select>
                      <Input
                        id="profilePhone"
                        name="phoneNumber"
                        type="tel"
                        autoComplete="tel-national"
                        placeholder="9841963817"
                        value={values.phoneNumber}
                        onChange={(event) => handleChange('phoneNumber', event.target.value)}
                        disabled={isSaving || isLoading}
                        aria-invalid={Boolean(fieldErrors.phoneNumber)}
                        aria-describedby={
                          fieldErrors.phoneNumber ? 'profilePhoneError' : 'profilePhoneHelp'
                        }
                        required
                      />
                    </div>
                    {fieldErrors.phoneNumber ? (
                      <p id="profilePhoneError" className="text-sm font-medium text-destructive">
                        {fieldErrors.phoneNumber}
                      </p>
                    ) : (
                      <p id="profilePhoneHelp" className="text-xs text-muted-foreground">
                        Used by our delivery team to contact you about your shipments.
                      </p>
                    )}
                  </div>
                </section>

                <section
                  aria-labelledby="delivery-address-heading"
                  className="space-y-docket-lg border-t border-border px-docket-lg py-docket-lg sm:px-docket-xl sm:py-docket-xl lg:border-t-0"
                >
                  <div>
                    <h3 id="delivery-address-heading" className="font-display text-lg font-medium text-foreground">
                      Default delivery address
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Your default address for new shipments.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="profileAddressLine1">
                      Address line 1 <span className="text-destructive" aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id="profileAddressLine1"
                      name="addressLine1"
                      type="text"
                      autoComplete="address-line1"
                      placeholder="Street address, house or building number"
                      value={values.addressLine1}
                      onChange={(event) => handleChange('addressLine1', event.target.value)}
                      disabled={isSaving || isLoading}
                      aria-invalid={Boolean(fieldErrors.addressLine1)}
                      aria-describedby={fieldErrors.addressLine1 ? 'profileAddressLine1Error' : undefined}
                      required
                    />
                    {fieldErrors.addressLine1 && (
                      <p id="profileAddressLine1Error" className="text-sm font-medium text-destructive">
                        {fieldErrors.addressLine1}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="profileAddressLine2">
                      Address line 2 <span className="font-normal text-muted-foreground">(Optional)</span>
                    </Label>
                    <Input
                      id="profileAddressLine2"
                      name="addressLine2"
                      type="text"
                      autoComplete="address-line2"
                      placeholder="Apartment, suite, landmark"
                      value={values.addressLine2}
                      onChange={(event) => handleChange('addressLine2', event.target.value)}
                      disabled={isSaving || isLoading}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-docket-md sm:grid-cols-[1fr_1fr_132px]">
                    <div className="space-y-2">
                      <Label htmlFor="profileCity">
                        City <span className="text-destructive" aria-hidden="true">*</span>
                      </Label>
                      <Input
                        id="profileCity"
                        list="docket-city-options"
                        name="city"
                        type="text"
                        autoComplete="address-level2"
                        placeholder="City"
                        value={values.city}
                        onChange={(event) => handleChange('city', event.target.value)}
                        disabled={isSaving || isLoading}
                        aria-invalid={Boolean(fieldErrors.city)}
                        aria-describedby={fieldErrors.city ? 'profileCityError' : undefined}
                        required
                      />
                      {fieldErrors.city && (
                        <p id="profileCityError" className="text-sm font-medium text-destructive">
                          {fieldErrors.city}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="profileState">
                        State <span className="text-destructive" aria-hidden="true">*</span>
                      </Label>
                      <select
                        id="profileState"
                        name="state"
                        autoComplete="address-level1"
                        value={values.state}
                        onChange={(event) => handleChange('state', event.target.value)}
                        disabled={isSaving || isLoading}
                        aria-invalid={Boolean(fieldErrors.state)}
                        aria-describedby={fieldErrors.state ? 'profileStateError' : undefined}
                        className={SELECT_CLASS}
                        required
                      >
                        <option value="">Select state</option>
                        {stateOptions.map((stateName) => (
                          <option key={stateName} value={stateName}>
                            {stateName}
                          </option>
                        ))}
                      </select>
                      {fieldErrors.state && (
                        <p id="profileStateError" className="text-sm font-medium text-destructive">
                          {fieldErrors.state}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="profilePinCode">
                        PIN code <span className="text-destructive" aria-hidden="true">*</span>
                      </Label>
                      <Input
                        id="profilePinCode"
                        name="pinCode"
                        type="text"
                        inputMode="numeric"
                        autoComplete="postal-code"
                        maxLength={6}
                        placeholder="600045"
                        value={values.pinCode}
                        onChange={(event) => handleChange('pinCode', event.target.value)}
                        disabled={isSaving || isLoading}
                        aria-invalid={Boolean(fieldErrors.pinCode)}
                        aria-describedby={fieldErrors.pinCode ? 'profilePinCodeError' : undefined}
                        required
                      />
                      {fieldErrors.pinCode && (
                        <p id="profilePinCodeError" className="text-sm font-medium text-destructive">
                          {fieldErrors.pinCode}
                        </p>
                      )}
                    </div>
                  </div>
                </section>
              </div>
            </CardContent>

            <div className="flex flex-wrap items-center justify-end gap-docket-sm border-t border-border px-docket-lg py-docket-md sm:px-docket-xl">
              <Button
                type="button"
                variant="outline"
                disabled={!isDirty || isSaving}
                onClick={handleCancel}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!isDirty || isSaving || isLoading}
              >
                <Save data-icon="inline-start" aria-hidden="true" />
                {isSaving ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </form>
        </Card>
      </main>
    </div>
  );
}
