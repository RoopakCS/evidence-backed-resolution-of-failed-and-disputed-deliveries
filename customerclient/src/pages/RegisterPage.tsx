import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LoaderCircle, Mail, Phone, UserRound } from 'lucide-react';
import { AuthApiError, registerCustomer } from '../api/authApi';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import type { LoginResponse } from '../types/auth';

interface RegisterPageProps {
  onSuccess: (session: LoginResponse) => void;
}

interface FormValues {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  password: string;
  confirmPassword: string;
}

type FormErrors = Partial<Record<keyof FormValues, string>>;

const INITIAL_VALUES: FormValues = {
  firstName: '',
  lastName: '',
  email: '',
  phoneNumber: '',
  password: '',
  confirmPassword: '',
};

function validateForm(values: FormValues): FormErrors {
  const errors: FormErrors = {};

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

  const email = values.email.trim();
  if (!email) {
    errors.email = 'Email is required';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address';
  } else if (email.length > 255) {
    errors.email = 'Email cannot exceed 255 characters';
  }

  const phone = values.phoneNumber.trim();
  if (!phone) {
    errors.phoneNumber = 'Phone number is required';
  } else if (!/^[+\d\s().-]{7,20}$/.test(phone)) {
    errors.phoneNumber = 'Enter a valid phone number (7–20 characters)';
  }

  if (!values.password) {
    errors.password = 'Password is required';
  } else if (values.password.length < 8 || values.password.length > 100) {
    errors.password = 'Password must be between 8 and 100 characters';
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Confirm your password';
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Passwords do not match';
  }

  return errors;
}

export function RegisterPage({ onSuccess }: RegisterPageProps) {
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (field: keyof FormValues, value: string) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((previous) => ({ ...previous, [field]: undefined }));
    }
    if (formError) {
      setFormError(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const validationErrors = validateForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await registerCustomer({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email: values.email.trim(),
        phoneNumber: values.phoneNumber.trim(),
        password: values.password,
      });
      setValues(INITIAL_VALUES);
      setFieldErrors({});
      onSuccess(response);
    } catch (error) {
      if (error instanceof AuthApiError) {
        if (error.fieldErrors) {
          setFieldErrors((previous) => ({ ...previous, ...error.fieldErrors }));
        }
        setFormError(error.message);
      } else {
        setFormError('Unable to create your account right now. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="border-0 shadow-none">
      <CardHeader className="px-6 pb-5 pt-7 sm:px-8 sm:pt-8">
        <CardTitle className="text-[30px]">Create customer account</CardTitle>
        <CardDescription>Enter your contact details to access shipment records.</CardDescription>
      </CardHeader>

      <CardContent className="px-6 pb-6 sm:px-8 sm:pb-8">
        {formError && (
          <Alert variant="destructive" className="mb-5">
            {formError}
          </Alert>
        )}

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="firstName">First name</Label>
              <div className="relative">
                <Input
                  id="firstName"
                  name="firstName"
                  type="text"
                  autoComplete="given-name"
                  placeholder="Ava"
                  className="pr-11"
                  value={values.firstName}
                  onChange={(event) => handleChange('firstName', event.target.value)}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.firstName)}
                  aria-describedby={fieldErrors.firstName ? 'firstNameError' : undefined}
                  required
                />
                <UserRound
                  className="pointer-events-none absolute right-4 top-1/2 size-[18px] -translate-y-1/2 text-docket-silver"
                  aria-hidden="true"
                />
              </div>
              {fieldErrors.firstName && (
                <p id="firstNameError" className="text-sm font-medium text-destructive">
                  {fieldErrors.firstName}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="lastName">Last name</Label>
              <div className="relative">
                <Input
                  id="lastName"
                  name="lastName"
                  type="text"
                  autoComplete="family-name"
                  placeholder="Patel"
                  className="pr-11"
                  value={values.lastName}
                  onChange={(event) => handleChange('lastName', event.target.value)}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.lastName)}
                  aria-describedby={fieldErrors.lastName ? 'lastNameError' : undefined}
                  required
                />
                <UserRound
                  className="pointer-events-none absolute right-4 top-1/2 size-[18px] -translate-y-1/2 text-docket-silver"
                  aria-hidden="true"
                />
              </div>
              {fieldErrors.lastName && (
                <p id="lastNameError" className="text-sm font-medium text-destructive">
                  {fieldErrors.lastName}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email address</Label>
            <div className="relative">
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                className="pr-11"
                value={values.email}
                onChange={(event) => handleChange('email', event.target.value)}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'emailError' : undefined}
                required
              />
              <Mail
                className="pointer-events-none absolute right-4 top-1/2 size-[18px] -translate-y-1/2 text-docket-silver"
                aria-hidden="true"
              />
            </div>
            {fieldErrors.email && (
              <p id="emailError" className="text-sm font-medium text-destructive">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="phoneNumber">Phone number</Label>
            <div className="relative">
              <Input
                id="phoneNumber"
                name="phoneNumber"
                type="tel"
                autoComplete="tel"
                placeholder="+1 555 019 2834"
                className="pr-11"
                value={values.phoneNumber}
                onChange={(event) => handleChange('phoneNumber', event.target.value)}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.phoneNumber)}
                aria-describedby={fieldErrors.phoneNumber ? 'phoneNumberError' : undefined}
                required
              />
              <Phone
                className="pointer-events-none absolute right-4 top-1/2 size-[18px] -translate-y-1/2 text-docket-silver"
                aria-hidden="true"
              />
            </div>
            {fieldErrors.phoneNumber && (
              <p id="phoneNumberError" className="text-sm font-medium text-destructive">
                {fieldErrors.phoneNumber}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="8 to 100 characters"
                className="pr-14"
                value={values.password}
                onChange={(event) => handleChange('password', event.target.value)}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'registerPasswordError' : 'passwordHint'}
                required
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 rounded-xl text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword((previous) => !previous)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" />
                ) : (
                  <Eye aria-hidden="true" />
                )}
              </Button>
            </div>
            {fieldErrors.password ? (
              <p id="registerPasswordError" className="text-sm font-medium text-destructive">
                {fieldErrors.password}
              </p>
            ) : (
              <p id="passwordHint" className="text-xs leading-5 text-muted-foreground">
                Use between 8 and 100 characters.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm password</Label>
            <Input
              id="confirmPassword"
              name="confirmPassword"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={values.confirmPassword}
              onChange={(event) => handleChange('confirmPassword', event.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={
                fieldErrors.confirmPassword ? 'confirmPasswordError' : undefined
              }
              required
            />
            {fieldErrors.confirmPassword && (
              <p id="confirmPasswordError" className="text-sm font-medium text-destructive">
                {fieldErrors.confirmPassword}
              </p>
            )}
          </div>

          <Button type="submit" className="mt-1 w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                Creating account
              </>
            ) : (
              <>
                Create customer account
                <ArrowRight aria-hidden="true" />
              </>
            )}
          </Button>
        </form>
      </CardContent>

      <CardFooter className="justify-center gap-1.5 px-6 py-5 text-sm sm:px-8">
        <span className="text-muted-foreground">Already have an account?</span>
        <Link
          to="/login"
          className="inline-flex min-h-11 items-center rounded-lg px-2 font-semibold text-docket-accent underline-offset-4 hover:bg-secondary hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20"
        >
          Sign in
        </Link>
      </CardFooter>
    </Card>
  );
}
