import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthApiError, loginCustomer } from '../api/authApi';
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
    <div>
      <div className="card-header">
        <h2 className="card-title">Sign in</h2>
        <p className="card-subtitle">Access your shipments and delivery evidence</p>
      </div>

      {formError && (
        <div className="form-error-banner" role="alert">
          {formError}
        </div>
      )}

      <form className="register-form" onSubmit={handleSubmit} noValidate>
        <div className="field-group">
          <label className="field-label" htmlFor="loginEmailOrPhone">
            Email or phone number
          </label>
          <input
            id="loginEmailOrPhone"
            name="emailOrPhone"
            type="text"
            autoComplete="username"
            placeholder="ava.patel@example.com or +1 555 019 2834"
            className={`field-input ${fieldErrors.emailOrPhone ? 'has-error' : ''}`}
            value={values.emailOrPhone}
            onChange={(e) => handleChange('emailOrPhone', e.target.value)}
            disabled={isSubmitting}
            required
          />
          {fieldErrors.emailOrPhone && (
            <span className="field-error">{fieldErrors.emailOrPhone}</span>
          )}
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="loginPassword">
            Password
          </label>
          <div className="field-input-wrap">
            <input
              id="loginPassword"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter password"
              className={`field-input has-toggle ${fieldErrors.password ? 'has-error' : ''}`}
              value={values.password}
              onChange={(e) => handleChange('password', e.target.value)}
              disabled={isSubmitting}
              required
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {fieldErrors.password && <span className="field-error">{fieldErrors.password}</span>}
        </div>

        <button type="submit" className="btn-primary" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <div className="auth-switch">
        <span>New to Docket?</span>
        <Link to="/register" className="auth-switch-btn">
          Create customer account
        </Link>
      </div>
    </div>
  );
}
