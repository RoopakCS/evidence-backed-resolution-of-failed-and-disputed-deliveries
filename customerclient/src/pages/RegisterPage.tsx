import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Mail, Phone, UserRound, LockKeyhole } from 'lucide-react';
import { AuthApiError, registerCustomer } from '../api/authApi';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '../components/ui/card';

import { Field, FieldGroup, FieldLabel } from '../components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '../components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Spinner } from '../components/ui/spinner';
import type { LoginResponse } from '../types/auth';
import { PHONE_CODES, phoneWithCode } from '../../../pwa/form-options';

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

  if (values.password && (!/[a-z]/i.test(values.password) || !/\d/.test(values.password))) errors.password = 'Password must include a letter and a number';

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Confirm your password';
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Passwords do not match';
  }

  return errors;
}

export function RegisterPage({ onSuccess }: RegisterPageProps) {
  const [searchParams] = useSearchParams();
  const claimToken = searchParams.get('claimToken')?.trim() ?? '';
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [phoneCode, setPhoneCode] = useState('+91');
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fullName, setFullName] = useState('');
  const [agreed, setAgreed] = useState(false);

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
    event.preventDefault(); if (isSubmitting) return;
    setFormError(null);

    if (!agreed) { setFormError('Please agree to the Terms of Service and Privacy Policy.'); return; }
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
        phoneNumber: phoneWithCode(phoneCode, values.phoneNumber),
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

  const passwordWeak = values.password.length > 0 && (
    values.password.length < 8 || values.password.length > 100
    || !/[a-z]/i.test(values.password) || !/\d/.test(values.password)
  );
  const passwordMismatch = values.confirmPassword.length > 0 && values.confirmPassword !== values.password;
  const passwordInvalid = Boolean(fieldErrors.password) || passwordWeak || passwordMismatch;
  const confirmationInvalid = Boolean(fieldErrors.confirmPassword) || passwordMismatch;
  return (
    <Card className="auth-form border-0 shadow-none">
      <CardHeader className="px-0 pt-0 pb-docket-sm">
        <CardTitle role="heading" aria-level={1} className="text-2xl sm:text-3xl">Create a customer account</CardTitle>
        <CardDescription>Set up your account to ship, track, and get delivery updates.</CardDescription>
      </CardHeader>
      <CardContent className="px-0 pb-docket-xs">
        {formError && <Alert variant="destructive" className="mb-docket-md">{formError}</Alert>}
        <form onSubmit={handleSubmit} noValidate>
          <FieldGroup className="gap-[calc(var(--space-sm)+var(--space-xs))] [&_[data-slot=field]]:gap-docket-xs">
            <Field data-invalid={Boolean(fieldErrors.firstName || fieldErrors.lastName)}>
              <FieldLabel htmlFor="fullName">Full name <span className="text-destructive">*</span></FieldLabel>
              <InputGroup className="h-11">
                <InputGroupAddon><UserRound aria-hidden="true" /></InputGroupAddon>
                <InputGroupInput id="fullName" autoComplete="name" placeholder="e.g., Priya Sharma" value={fullName} required disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.firstName || fieldErrors.lastName)} aria-describedby="fullNameError"
                  onChange={(event) => {
                    const name = event.target.value; setFullName(name);
                    const parts = name.trim().split(/\s+/);
                    handleChange('firstName', parts.shift() ?? '');
                    handleChange('lastName', parts.join(' '));
                  }} />
              </InputGroup>
              {(fieldErrors.firstName || fieldErrors.lastName) && <p id="fullNameError" className="text-sm text-destructive">{fieldErrors.firstName || fieldErrors.lastName}</p>}
            </Field>
            {([
              { key: 'email', label: 'Email address', type: 'email', complete: 'email', placeholder: 'e.g., priya@example.com', icon: Mail },
              { key: 'phoneNumber', label: 'Phone number', type: 'tel', complete: 'tel', placeholder: 'e.g., 98765 43210', icon: Phone },
            ] as const).map(({ key, label, type, complete, placeholder, icon: Icon }) => (
              <Field key={key} data-invalid={Boolean(fieldErrors[key] || (values[key].trim() && validateForm(values)[key]))}>
                <FieldLabel htmlFor={key}>{label} <span className="text-destructive">*</span></FieldLabel>
                {key === 'phoneNumber' && (
                  <Select value={phoneCode} onValueChange={setPhoneCode} disabled={isSubmitting}>
                    <SelectTrigger aria-label="Phone country code" className="mb-docket-xs w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      <SelectGroup>
                        {PHONE_CODES.map((item) => (
                          <SelectItem key={item.code} value={item.code}>{item.label}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
                <InputGroup className="h-11">
                  <InputGroupAddon><Icon aria-hidden="true" /></InputGroupAddon>
                  <InputGroupInput id={key} name={key} type={type} autoComplete={complete} placeholder={placeholder} value={values[key]}
                    onChange={(event) => handleChange(key, event.target.value)} disabled={isSubmitting} required
                    aria-invalid={Boolean(fieldErrors[key] || (values[key].trim() && validateForm(values)[key]))} aria-describedby={`${key}Error`} />
                </InputGroup>
                {fieldErrors[key] && <p id={`${key}Error`} className="text-sm text-destructive">{fieldErrors[key]}</p>}
              </Field>
            ))}
            <div className="grid items-start gap-docket-sm sm:grid-cols-2">
            <Field data-invalid={passwordInvalid}>
              <FieldLabel htmlFor="password">Password <span className="text-destructive">*</span></FieldLabel>
              <InputGroup className="h-11">
                <InputGroupAddon><LockKeyhole aria-hidden="true" /></InputGroupAddon>
                <InputGroupInput id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Create a password" required
                  value={values.password} onChange={(event) => handleChange('password', event.target.value)} disabled={isSubmitting}
                  aria-invalid={passwordInvalid} aria-describedby={fieldErrors.password ? 'passwordError' : undefined} />
                <InputGroupAddon align="inline-end"><Button type="button" variant="ghost" size="icon" disabled={isSubmitting}
                  onClick={() => setShowPassword((previous) => !previous)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </Button></InputGroupAddon>
              </InputGroup>

              {fieldErrors.password && <p id="passwordError" className="text-sm text-destructive">{fieldErrors.password}</p>}
            </Field>
            <Field data-invalid={confirmationInvalid}>
              <FieldLabel htmlFor="confirmPassword">Confirm password</FieldLabel>
              <InputGroup className="h-11"><InputGroupAddon><LockKeyhole aria-hidden="true" /></InputGroupAddon>
                <InputGroupInput id="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Re-enter your password" required disabled={isSubmitting}
                  value={values.confirmPassword} onChange={(event) => handleChange('confirmPassword', event.target.value)} aria-invalid={confirmationInvalid} aria-describedby={fieldErrors.confirmPassword ? 'confirmPasswordError' : undefined} />
              </InputGroup>
              {fieldErrors.confirmPassword && <p id="confirmPasswordError" className="text-sm text-destructive">{fieldErrors.confirmPassword}</p>}
            </Field>
            </div>
            <Field className="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-docket-sm">
              <Checkbox
                id="terms"
                checked={agreed}
                onCheckedChange={(checked) => setAgreed(checked === true)}
                disabled={isSubmitting}
                required
                className="mt-0.5"
              />
              <FieldLabel htmlFor="terms" className="min-w-0 cursor-pointer text-xs leading-5">I agree to Docket&apos;s Terms of Service and Privacy Policy.</FieldLabel>
            </Field>
            <Button type="submit" className="w-full disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={isSubmitting || !agreed || Object.keys(validateForm(values)).length > 0}>
              {isSubmitting ? <><Spinner data-icon="inline-start" aria-hidden="true" />Creating account</> : <>Create account<ArrowRight data-icon="inline-end" aria-hidden="true" /></>}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter className="flex-wrap justify-center gap-docket-xs px-0 pt-0 pb-0 text-sm">
        <span className="text-muted-foreground">Already have an account?</span><Link to={claimToken ? `/login?claimToken=${encodeURIComponent(claimToken)}` : '/login'} className="inline-flex min-h-11 items-center rounded-sm px-docket-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Sign in</Link>
      </CardFooter>
    </Card>
  );
}
