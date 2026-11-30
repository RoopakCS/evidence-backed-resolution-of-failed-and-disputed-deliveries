import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import '../pages/RegisterPage.css';

interface AuthLayoutProps {
  children: ReactNode;
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const { pathname } = useLocation();
  const isRegister = pathname.toLowerCase().startsWith('/register');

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
          <div className="header-actions">
            <Link to={isRegister ? '/login' : '/register'} className="header-link-btn">
              {isRegister ? 'Sign in' : 'Create account'}
            </Link>
            <span className="portal-badge">Customer portal</span>
          </div>
        </div>
      </header>

      <main className="register-main">
        <section className="register-intro" aria-labelledby="auth-hero-title">
          <h1 id="auth-hero-title" className="intro-title">
            Every delivery attempt, backed by proof.
          </h1>
          <p className="intro-subtitle">
            Inspect timestamped attempt logs, verify driver photo and location records, and open
            disputes tied directly to your shipment.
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

        <section
          className="register-card"
          aria-label={isRegister ? 'Customer registration' : 'Customer sign in'}
        >
          {children}
        </section>
      </main>
    </div>
  );
}
