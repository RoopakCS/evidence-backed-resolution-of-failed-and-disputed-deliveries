import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, KeyRound, LoaderCircle } from 'lucide-react';
import { AuthApiError, loginCustomer } from '../api/authApi';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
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
  }

  if (!values.password) {
    errors.password = 'Password is required';
  }

  return errors;
}

export function LoginPage({ onSuccess }: LoginPageProps) {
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
    event.preventDefault();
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
    <Card className="border-0 shadow-none">
      <CardHeader className="px-6 pb-5 pt-7 sm:px-8 sm:pt-8">
        <CardTitle className="text-[30px]">Sign in</CardTitle>
        <CardDescription>Access your shipments and delivery evidence.</CardDescription>
      </CardHeader>

      <CardContent className="px-6 pb-6 sm:px-8 sm:pb-8">
        {formError && (
          <Alert variant="destructive" className="mb-5">
            {formError}
          </Alert>
        )}

        <form className="space-y-5" onSubmit={handleSubmit} noValidate>
          <div className="space-y-2">
            <Label htmlFor="loginEmailOrPhone">Email or phone number</Label>
            <Input
              id="loginEmailOrPhone"
              name="emailOrPhone"
              type="text"
              autoComplete="username"
              placeholder="Email address or phone number"
              value={values.emailOrPhone}
              onChange={(event) => handleChange('emailOrPhone', event.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.emailOrPhone)}
              aria-describedby={fieldErrors.emailOrPhone ? 'loginEmailError' : undefined}
              required
            />
            {fieldErrors.emailOrPhone && (
              <p id="loginEmailError" className="text-sm font-medium text-destructive">
                {fieldErrors.emailOrPhone}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="loginPassword">Password</Label>
            <div className="relative">
              <Input
                id="loginPassword"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                className="pr-14"
                value={values.password}
                onChange={(event) => handleChange('password', event.target.value)}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'loginPasswordError' : undefined}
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
            {fieldErrors.password && (
              <p id="loginPasswordError" className="text-sm font-medium text-destructive">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <Button type="submit" className="mt-1 w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                Signing in
              </>
            ) : (
              <>
                Sign in
                <ArrowRight aria-hidden="true" />
              </>
            )}
          </Button>
        </form>
      </CardContent>

      <CardFooter className="justify-center gap-1.5 px-6 py-5 text-sm sm:px-8">
        <span className="text-muted-foreground">New to Docket?</span>
        <Link
          to="/register"
          className="inline-flex min-h-11 items-center rounded-lg px-2 font-semibold text-docket-accent underline-offset-4 hover:bg-secondary hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/20"
        >
          Create customer account
        </Link>
      </CardFooter>
    </Card>
  );
}
