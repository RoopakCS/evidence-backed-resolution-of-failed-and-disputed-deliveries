import { useState, type FormEvent } from 'react';
import { AuthApiError, clearAuthSession, registerCustomer } from '../api/authApi';
import type { LoginResponse } from '../types/auth';
import './RegisterPage.css';

interface RegisterPageProps {
  initialSession: LoginResponse | null;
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

export function RegisterPage({ initialSession }: RegisterPageProps) {
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [session, setSession] = useState<LoginResponse | null>(initialSession);

  const handleChange = (field: keyof FormValues, value: string) => {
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
      setSession(response);
      setValues(INITIAL_VALUES);
      setFieldErrors({});
    } catch (error) {
      if (error instanceof AuthApiError) {
        if (error.fieldErrors) {
          setFieldErrors((prev) => ({ ...prev, ...error.fieldErrors }));
        }
        setFormError(error.message);
      } else {
        setFormError('Unable to create your account right now. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = () => {
    clearAuthSession();
    setSession(null);
    setFormError(null);
  };

  return (
    <div className="register-shell">
      <header className="register-header">
        <div className="register-header-inner">
          <div className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">
              D
            </span>
            <span className="brand-name">Docket</span>
          </div>
          <span className="portal-badge">Customer portal</span>
        </div>
      </header>

      <main className="register-main">
        <section className="register-intro" aria-labelledby="register-hero-title">
          <h1 id="register-hero-title" className="intro-title">
            Every delivery attempt, backed by proof.
          </h1>
          <p className="intro-subtitle">
            Register a customer account to inspect timestamped attempt logs, verify driver
            photo and location records, and open disputes tied directly to your shipment.
          </p>

          <div className="docket-preview" aria-label="Sample delivery evidence docket">
            <div className="docket-preview-head">
              <div>
                <span className="docket-id tabular">Shipment #DKT-4829</span>
                <p className="docket-route">Austin Hub to 412 Congress Ave</p>
              </div>
              <span className="evidence-badge">Evidence logged</span>
            </div>

            <ol className="route-timeline">
              <li className="route-step">
                <span className="route-node" aria-hidden="true" />
                <div className="route-body">
                  <div className="route-row">
                    <span className="route-label">Out for delivery</span>
                    <span className="route-time tabular">09:14</span>
                  </div>
                  <p className="route-meta">Courier #118 departed South Austin depot</p>
                </div>
              </li>
              <li className="route-step is-flagged">
                <span className="route-node is-accent" aria-hidden="true" />
                <div className="route-body">
                  <div className="route-row">
                    <span className="route-label">Attempt 2 — Gate access required</span>
                    <span className="route-time tabular">14:22</span>
                  </div>
                  <p className="route-meta">
                    Door photo and GPS coordinates attached · Dispute window open
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </section>

        <section className="register-card" aria-label="Customer registration">
          {session ? (
            <div>
              <span className="success-badge">Account active</span>
              <h2 className="card-title">Customer account</h2>
              <p className="card-subtitle">
                Registered as {session.user.firstName} {session.user.lastName}
              </p>

              <div className="profile-summary">
                <div className="profile-row">
                  <span className="profile-key">Full name</span>
                  <span className="profile-val">
                    {session.user.firstName} {session.user.lastName}
                  </span>
                </div>
                <div className="profile-row">
                  <span className="profile-key">Email</span>
                  <span className="profile-val">{session.user.email}</span>
                </div>
                <div className="profile-row">
                  <span className="profile-key">Phone</span>
                  <span className="profile-val tabular">{session.user.phoneNumber}</span>
                </div>
                <div className="profile-row">
                  <span className="profile-key">Role</span>
                  <span className="profile-val">{session.user.role}</span>
                </div>
                <div className="profile-row">
                  <span className="profile-key">Session expires</span>
                  <span className="profile-val tabular">
                    {new Date(session.accessTokenExpiresAt).toLocaleString()}
                  </span>
                </div>
              </div>

              <button type="button" className="btn-outlined" onClick={handleSignOut}>
                Sign out and register another account
              </button>
            </div>
          ) : (
            <div>
              <div className="card-header">
                <h2 className="card-title">Create customer account</h2>
                <p className="card-subtitle">
                  Enter your contact details to access shipment records
                </p>
              </div>

              {formError && (
                <div className="form-error-banner" role="alert">
                  {formError}
                </div>
              )}

              <form className="register-form" onSubmit={handleSubmit} noValidate>
                <div className="form-row-two">
                  <div className="field-group">
                    <label className="field-label" htmlFor="firstName">
                      First name
                    </label>
                    <input
                      id="firstName"
                      name="firstName"
                      type="text"
                      autoComplete="given-name"
                      placeholder="Ava"
                      className={`field-input ${fieldErrors.firstName ? 'has-error' : ''}`}
                      value={values.firstName}
                      onChange={(e) => handleChange('firstName', e.target.value)}
                      disabled={isSubmitting}
                      required
                    />
                    {fieldErrors.firstName && (
                      <span className="field-error">{fieldErrors.firstName}</span>
                    )}
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="lastName">
                      Last name
                    </label>
                    <input
                      id="lastName"
                      name="lastName"
                      type="text"
                      autoComplete="family-name"
                      placeholder="Patel"
                      className={`field-input ${fieldErrors.lastName ? 'has-error' : ''}`}
                      value={values.lastName}
                      onChange={(e) => handleChange('lastName', e.target.value)}
                      disabled={isSubmitting}
                      required
                    />
                    {fieldErrors.lastName && (
                      <span className="field-error">{fieldErrors.lastName}</span>
                    )}
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="email">
                    Email address
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="ava.patel@example.com"
                    className={`field-input ${fieldErrors.email ? 'has-error' : ''}`}
                    value={values.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                  {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="phoneNumber">
                    Phone number
                  </label>
                  <input
                    id="phoneNumber"
                    name="phoneNumber"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+1 555 019 2834"
                    className={`field-input ${fieldErrors.phoneNumber ? 'has-error' : ''}`}
                    value={values.phoneNumber}
                    onChange={(e) => handleChange('phoneNumber', e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                  {fieldErrors.phoneNumber && (
                    <span className="field-error">{fieldErrors.phoneNumber}</span>
                  )}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="password">
                    Password
                  </label>
                  <div className="field-input-wrap">
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="8 to 100 characters"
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
                  {fieldErrors.password ? (
                    <span className="field-error">{fieldErrors.password}</span>
                  ) : (
                    <span className="field-hint">8 to 100 characters</span>
                  )}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="confirmPassword">
                    Confirm password
                  </label>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    className={`field-input ${fieldErrors.confirmPassword ? 'has-error' : ''}`}
                    value={values.confirmPassword}
                    onChange={(e) => handleChange('confirmPassword', e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                  {fieldErrors.confirmPassword && (
                    <span className="field-error">{fieldErrors.confirmPassword}</span>
                  )}
                </div>

                <button type="submit" className="btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Creating account...' : 'Create customer account'}
                </button>
              </form>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
