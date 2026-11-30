import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, LogOut, UserRound } from 'lucide-react';
import { AuthApiError } from '../api/authApi';
import { getMyProfile, updateMyProfile } from '../api/userApi';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import type { LoginResponse } from '../types/auth';

interface ProfilePageProps {
  session: LoginResponse;
  onSignOut: () => Promise<void>;
}

interface ProfileFormValues {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  address: string;
}

type ProfileFormErrors = Partial<Record<keyof ProfileFormValues, string>>;

function validateProfileForm(values: ProfileFormValues): ProfileFormErrors {
  const errors: ProfileFormErrors = {};

  if (!values.firstName.trim()) {
    errors.firstName = 'First name is required';
  } else if (values.firstName.trim().length > 100) {
    errors.firstName = 'First name cannot exceed 100 characters';
  }

  if (!values.lastName.trim()) {
    errors.lastName = 'Last name is required';
  } else if (values.lastName.trim().length > 100) {
    errors.lastName = 'Last name cannot exceed 100 characters';
  }

  const phone = values.phoneNumber.trim();
  if (!phone) {
    errors.phoneNumber = 'Phone number is required';
  } else if (!/^[+\d\s().-]{7,20}$/.test(phone)) {
    errors.phoneNumber = 'Enter a valid phone number (7–20 characters)';
  }

  if (values.address.trim().length > 500) {
    errors.address = 'Address cannot exceed 500 characters';
  }

  return errors;
}

export function ProfilePage({ session, onSignOut }: ProfilePageProps) {
  const [values, setValues] = useState<ProfileFormValues>({
    firstName: session.user.firstName,
    lastName: session.user.lastName,
    phoneNumber: session.user.phoneNumber,
    address: session.user.address ?? '',
  });
  const [fieldErrors, setFieldErrors] = useState<ProfileFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const user = await getMyProfile();
        if (!active) return;
        setValues({
          firstName: user.firstName,
          lastName: user.lastName,
          phoneNumber: user.phoneNumber,
          address: user.address ?? '',
        });
      } catch (error) {
        if (!active) return;
        setFormError(
          error instanceof AuthApiError
            ? error.message
            : 'Unable to load your latest profile details. Please try again.',
        );
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleChange = (field: keyof ProfileFormValues, value: string) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((previous) => ({ ...previous, [field]: undefined }));
    }
    if (formError) {
      setFormError(null);
    }
    if (saveMessage) {
      setSaveMessage(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setSaveMessage(null);

    const validationErrors = validateProfileForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setIsSaving(true);
    try {
      const updated = await updateMyProfile({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        phoneNumber: values.phoneNumber.trim(),
        address: values.address.trim() || null,
      });
      setValues({
        firstName: updated.firstName,
        lastName: updated.lastName,
        phoneNumber: updated.phoneNumber,
        address: updated.address ?? '',
      });
      setFieldErrors({});
      setSaveMessage('Profile updated');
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

  const handleSignOutClick = async () => {
    setIsSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  const fullName = `${session.user.firstName} ${session.user.lastName}`.trim();

  return (
    <div className="min-h-svh bg-docket-panel">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-xl bg-background px-4 py-3 font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-[3px] focus:ring-ring/20"
      >
        Skip to content
      </a>
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/profile" className="flex items-center gap-3 text-foreground no-underline">
            <span className="grid size-10 place-items-center rounded-xl bg-docket-accent font-display text-lg font-bold text-white">
              D
            </span>
            <span className="font-display text-xl font-bold tracking-tight">Docket</span>
          </Link>
          <div className="flex items-center gap-3">
            <Badge variant="muted" className="hidden sm:inline-flex">
              Customer portal
            </Badge>
            <Button
              type="button"
              variant="outline"
              onClick={handleSignOutClick}
              disabled={isSigningOut}
            >
              <LogOut aria-hidden="true" />
              {isSigningOut ? 'Signing out' : 'Sign out'}
            </Button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12"
      >
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-sm font-semibold text-docket-accent">CUSTOMER ACCOUNT</p>
            <h1 className="font-display text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
              Your profile
            </h1>
          </div>
          {isLoading && (
            <span className="text-sm text-muted-foreground" role="status">
              Loading account details…
            </span>
          )}
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(260px,0.78fr)_minmax(0,1.5fr)] lg:gap-8">
          <Card className="h-fit">
            <CardHeader className="pb-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="grid size-12 place-items-center rounded-xl bg-secondary text-secondary-foreground">
                  <UserRound className="size-5" aria-hidden="true" />
                </span>
                <Badge variant={session.user.isActive ? 'success' : 'muted'}>
                  {session.user.isActive ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : null}
                  {session.user.isActive ? 'Account active' : 'Account inactive'}
                </Badge>
              </div>
              <CardTitle className="text-[26px]">{fullName}</CardTitle>
              <CardDescription>Customer account details</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="divide-y divide-border border-t border-border">
                <div className="space-y-1 py-4">
                  <dt className="text-xs font-medium text-muted-foreground">Email</dt>
                  <dd className="break-all text-sm font-semibold">{session.user.email}</dd>
                </div>
                <div className="space-y-1 py-4">
                  <dt className="text-xs font-medium text-muted-foreground">Role</dt>
                  <dd className="text-sm font-semibold">{session.user.role}</dd>
                </div>
                <div className="space-y-1 py-4">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Access token expires
                  </dt>
                  <dd className="text-sm font-semibold tabular-nums">
                    {new Date(session.accessTokenExpiresAt).toLocaleString()}
                  </dd>
                </div>
              </dl>
              <div className="flex items-start gap-2 rounded-xl bg-muted p-3 text-xs leading-5 text-muted-foreground">
                <ArrowUpRight className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                Update your contact details to keep your customer profile current.
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border px-6 py-6 sm:px-8">
              <CardTitle className="text-[26px]">Contact details</CardTitle>
              <CardDescription>
                {isLoading
                  ? 'Loading your latest account details…'
                  : 'Keep your contact details and default delivery address current.'}
              </CardDescription>
            </CardHeader>

            <CardContent className="px-6 py-6 sm:px-8 sm:py-8">
              {formError && (
                <Alert variant="destructive" className="mb-6">
                  {formError}
                </Alert>
              )}
              {saveMessage && (
                <Alert variant="success" role="status" className="mb-6 flex items-center gap-2">
                  <Check className="size-4" aria-hidden="true" />
                  {saveMessage}
                </Alert>
              )}

              <form className="space-y-5" onSubmit={handleSubmit} noValidate>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="profileFirstName">First name</Label>
                    <Input
                      id="profileFirstName"
                      name="firstName"
                      type="text"
                      autoComplete="given-name"
                      value={values.firstName}
                      onChange={(event) => handleChange('firstName', event.target.value)}
                      disabled={isSaving || isLoading}
                      aria-invalid={Boolean(fieldErrors.firstName)}
                      aria-describedby={
                        fieldErrors.firstName ? 'profileFirstNameError' : undefined
                      }
                      required
                    />
                    {fieldErrors.firstName && (
                      <p id="profileFirstNameError" className="text-sm font-medium text-destructive">
                        {fieldErrors.firstName}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="profileLastName">Last name</Label>
                    <Input
                      id="profileLastName"
                      name="lastName"
                      type="text"
                      autoComplete="family-name"
                      value={values.lastName}
                      onChange={(event) => handleChange('lastName', event.target.value)}
                      disabled={isSaving || isLoading}
                      aria-invalid={Boolean(fieldErrors.lastName)}
                      aria-describedby={
                        fieldErrors.lastName ? 'profileLastNameError' : undefined
                      }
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
                  <Label htmlFor="profilePhoneNumber">Phone number</Label>
                  <Input
                    id="profilePhoneNumber"
                    name="phoneNumber"
                    type="tel"
                    autoComplete="tel"
                    value={values.phoneNumber}
                    onChange={(event) => handleChange('phoneNumber', event.target.value)}
                    disabled={isSaving || isLoading}
                    aria-invalid={Boolean(fieldErrors.phoneNumber)}
                    aria-describedby={
                      fieldErrors.phoneNumber ? 'profilePhoneNumberError' : undefined
                    }
                    required
                  />
                  {fieldErrors.phoneNumber && (
                    <p id="profilePhoneNumberError" className="text-sm font-medium text-destructive">
                      {fieldErrors.phoneNumber}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="profileAddress">Delivery address</Label>
                  <Textarea
                    id="profileAddress"
                    name="address"
                    autoComplete="street-address"
                    placeholder="Enter your delivery address"
                    value={values.address}
                    onChange={(event) => handleChange('address', event.target.value)}
                    disabled={isSaving || isLoading}
                    aria-invalid={Boolean(fieldErrors.address)}
                    aria-describedby={
                      fieldErrors.address ? 'profileAddressError' : 'profileAddressHint'
                    }
                  />
                  {fieldErrors.address ? (
                    <p id="profileAddressError" className="text-sm font-medium text-destructive">
                      {fieldErrors.address}
                    </p>
                  ) : (
                    <p id="profileAddressHint" className="text-xs leading-5 text-muted-foreground">
                      Optional. Maximum 500 characters.
                    </p>
                  )}
                </div>

                <div className="flex justify-end border-t border-border pt-5">
                  <Button
                    type="submit"
                    className="w-full sm:w-auto sm:min-w-40"
                    disabled={isSaving || isLoading}
                  >
                    {isSaving ? 'Saving changes…' : 'Save changes'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
