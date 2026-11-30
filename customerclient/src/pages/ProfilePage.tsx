import { useEffect, useState, type FormEvent } from 'react';
import { AuthApiError } from '../api/authApi';
import { getMyProfile, updateMyProfile } from '../api/userApi';
import type { LoginResponse } from '../types/auth';
import './RegisterPage.css';
import './ProfilePage.css';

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
        if (error instanceof AuthApiError) {
          setFormError(error.message);
        }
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
    setValues((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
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
          setFieldErrors((prev) => ({ ...prev, ...error.fieldErrors }));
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

  return (
    <div className="profile-shell">
      <header className="register-header">
        <div className="register-header-inner">
          <div className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">
              D
            </span>
            <span className="brand-name">Docket</span>
          </div>
          <div className="header-actions">
            <span className="portal-badge">Customer portal</span>
            <button
              type="button"
              className="btn-signout-header"
              onClick={handleSignOutClick}
              disabled={isSigningOut}
            >
              {isSigningOut ? 'Signing out...' : 'Sign out'}
            </button>
          </div>
        </div>
      </header>

      <main className="profile-main">
        <aside className="profile-aside-card" aria-label="Account summary">
          <span className="success-badge">
            {session.user.isActive ? 'Account active' : 'Account inactive'}
          </span>
          <h1 className="card-title">
            {session.user.firstName} {session.user.lastName}
          </h1>
          <p className="card-subtitle">Customer account details</p>

          <div className="profile-meta-list">
            <div className="profile-meta-row">
              <span className="profile-meta-label">Email</span>
              <span className="profile-meta-value">{session.user.email}</span>
            </div>
            <div className="profile-meta-row">
              <span className="profile-meta-label">Role</span>
              <span className="profile-meta-value">{session.user.role}</span>
            </div>
            <div className="profile-meta-row">
              <span className="profile-meta-label">Access token expires</span>
              <span className="profile-meta-value tabular">
                {new Date(session.accessTokenExpiresAt).toLocaleString()}
              </span>
            </div>
          </div>
        </aside>

        <section className="profile-form-card" aria-label="Edit customer profile">
          <h2 className="profile-heading">Customer profile</h2>
          <p className="profile-subtext">
            {isLoading
              ? 'Loading latest account details...'
              : 'Keep your contact details and default delivery address current'}
          </p>

          {formError && (
            <div className="form-error-banner" role="alert">
              {formError}
            </div>
          )}

          {saveMessage && (
            <div className="form-success-banner" role="status">
              {saveMessage}
            </div>
          )}

          <form className="register-form" onSubmit={handleSubmit} noValidate>
            <div className="form-row-two">
              <div className="field-group">
                <label className="field-label" htmlFor="profileFirstName">
                  First name
                </label>
                <input
                  id="profileFirstName"
                  name="firstName"
                  type="text"
                  autoComplete="given-name"
                  className={`field-input ${fieldErrors.firstName ? 'has-error' : ''}`}
                  value={values.firstName}
                  onChange={(e) => handleChange('firstName', e.target.value)}
                  disabled={isSaving || isLoading}
                  required
                />
                {fieldErrors.firstName && (
                  <span className="field-error">{fieldErrors.firstName}</span>
                )}
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="profileLastName">
                  Last name
                </label>
                <input
                  id="profileLastName"
                  name="lastName"
                  type="text"
                  autoComplete="family-name"
                  className={`field-input ${fieldErrors.lastName ? 'has-error' : ''}`}
                  value={values.lastName}
                  onChange={(e) => handleChange('lastName', e.target.value)}
                  disabled={isSaving || isLoading}
                  required
                />
                {fieldErrors.lastName && (
                  <span className="field-error">{fieldErrors.lastName}</span>
                )}
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="profilePhoneNumber">
                Phone number
              </label>
              <input
                id="profilePhoneNumber"
                name="phoneNumber"
                type="tel"
                autoComplete="tel"
                className={`field-input ${fieldErrors.phoneNumber ? 'has-error' : ''}`}
                value={values.phoneNumber}
                onChange={(e) => handleChange('phoneNumber', e.target.value)}
                disabled={isSaving || isLoading}
                required
              />
              {fieldErrors.phoneNumber && (
                <span className="field-error">{fieldErrors.phoneNumber}</span>
              )}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="profileAddress">
                Delivery address
              </label>
              <textarea
                id="profileAddress"
                name="address"
                autoComplete="street-address"
                placeholder="412 Congress Ave, Apt 4B, Austin, TX 78701"
                className={`field-textarea ${fieldErrors.address ? 'has-error' : ''}`}
                value={values.address}
                onChange={(e) => handleChange('address', e.target.value)}
                disabled={isSaving || isLoading}
              />
              {fieldErrors.address ? (
                <span className="field-error">{fieldErrors.address}</span>
              ) : (
                <span className="field-hint">Optional, up to 500 characters</span>
              )}
            </div>

            <div className="profile-actions">
              <button type="submit" className="btn-primary btn-save" disabled={isSaving || isLoading}>
                {isSaving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}
