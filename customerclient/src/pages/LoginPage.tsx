import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LoaderCircle, Mail, LockKeyhole } from 'lucide-react';
import { AuthApiError, loginCustomer } from '../api/authApi';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../components/ui/card';
import { InputGroup, InputGroupInput, InputGroupAddon } from '../components/ui/input-group';
import { Field, FieldGroup, FieldLabel } from '../components/ui/field';
import { Separator } from '../components/ui/separator';
import type { LoginResponse } from '../types/auth';

interface LoginPageProps {
  onSuccess: (session: LoginResponse) => void;
}

interface LoginFormValues {
  emailOrPhone: string;
  password: string;
}

type LoginFormErrors = Partial<Record<keyof LoginFormValues, string>>;

const INITIAL_VALUES: LoginFormValues = {
  emailOrPhone: '',
  password: '',
};

function validateLoginForm(values: LoginFormValues): LoginFormErrors {
  const errors: LoginFormErrors = {};

  if (!values.emailOrPhone.trim()) {
    errors.emailOrPhone = 'Email or phone number is required';
  } else if (values.emailOrPhone.includes('@') ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.emailOrPhone.trim()) : !/^[+\d\s().-]{7,20}$/.test(values.emailOrPhone.trim())) {
    errors.emailOrPhone = 'Enter a valid email address or phone number';
  }

  if (!values.password) {
    errors.password = 'Password is required';
  }

  return errors;
}

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [searchParams] = useSearchParams();
  const claimToken = searchParams.get('claimToken')?.trim() ?? '';
  const [values, setValues] = useState<LoginFormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<LoginFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (field: keyof LoginFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (formError) {
      setFormError(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (isSubmitting) return;
    setFormError(null);

    const validationErrors = validateLoginForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await loginCustomer({
        emailOrPhone: values.emailOrPhone.trim(),
        password: values.password,
      });
      setValues(INITIAL_VALUES);
      setFieldErrors({});
      onSuccess(response);
    } catch (error) {
      if (error instanceof AuthApiError) {
        if (error.fieldErrors) {
          setFieldErrors((prev) => ({ ...prev, ...error.fieldErrors }));
        }
        setFormError(error.message);
      } else {
        setFormError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="auth-form border-0 shadow-none">
      <CardHeader className="px-0 pb-docket-lg pt-0">
        <CardTitle role="heading" aria-level={1} className="text-3xl">Sign in to Docket</CardTitle>
        <CardDescription>Sign in to view and track your shipments.</CardDescription>
      </CardHeader>

      <CardContent className="px-0 pb-docket-lg">
        {formError && (
          <Alert variant="destructive" className="mb-5">
            {formError}
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <FieldGroup>
          <Field data-invalid={Boolean(fieldErrors.emailOrPhone || (values.emailOrPhone.trim() && validateLoginForm(values).emailOrPhone))}>
            <FieldLabel htmlFor="loginEmailOrPhone">Email or phone number</FieldLabel>
            <InputGroup className="h-11">
            <InputGroupAddon><Mail aria-hidden="true" /></InputGroupAddon>
            <InputGroupInput
              id="loginEmailOrPhone"
              name="emailOrPhone"
              type="text"
              autoComplete="username"
              placeholder="Email address or phone number"
              value={values.emailOrPhone}
              onChange={(event) => handleChange('emailOrPhone', event.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.emailOrPhone || (values.emailOrPhone.trim() && validateLoginForm(values).emailOrPhone))}
              aria-describedby={fieldErrors.emailOrPhone ? 'loginEmailError' : undefined}
              required
            />
            </InputGroup>
            {fieldErrors.emailOrPhone && (
              <p id="loginEmailError" className="text-sm font-medium text-destructive">
                {fieldErrors.emailOrPhone}
              </p>
            )}
          </Field>

          <Field data-invalid={Boolean(fieldErrors.password)}>
            <FieldLabel htmlFor="loginPassword">Password</FieldLabel>
            <InputGroup className="h-11">
              <InputGroupAddon><LockKeyhole aria-hidden="true" /></InputGroupAddon>
              <InputGroupInput
                id="loginPassword"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={values.password}
                onChange={(event) => handleChange('password', event.target.value)}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'loginPasswordError' : undefined}
                required
              />
              <InputGroupAddon align="inline-end">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={isSubmitting}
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
              </InputGroupAddon>
            </InputGroup>
            {fieldErrors.password && (
              <p id="loginPasswordError" className="text-sm font-medium text-destructive">
                {fieldErrors.password}
              </p>
            )}
          </Field>

          <Button type="submit" className="mt-1 w-full disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={isSubmitting || Object.keys(validateLoginForm(values)).length > 0}>
            {isSubmitting ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                Signing in
              </>
            ) : (
              <>
                Sign in to Docket
                <ArrowRight aria-hidden="true" />
              </>
            )}
          </Button>
          </FieldGroup>
        </form>
      </CardContent>

      <CardFooter className="flex-col gap-docket-lg px-0 pb-0 text-sm">
        <div className="flex w-full items-center gap-docket-md"><Separator className="flex-1" /><span className="shrink-0 text-muted-foreground">New to Docket?</span><Separator className="flex-1" /></div>
        <Button asChild variant="outline" className="w-full"><Link to={claimToken ? `/register?claimToken=${encodeURIComponent(claimToken)}` : '/register'}>Create a customer account</Link></Button>
      </CardFooter>
    </Card>
  );
}
