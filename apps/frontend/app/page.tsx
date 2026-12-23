"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BrandLockup } from "./_components/BrandLogo";
import { Icon } from "./_components/Icon";

export default function LoginPage() {
  const router = useRouter();

  const [employeeId, setEmployeeId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice("");

    if (!employeeId.trim() || !password) {
      setError("Please enter Employee ID and Password.");
      return;
    }

    setError("");
    setSubmitting(true);

    // Temporary frontend navigation, same as before; backend mock auth accepts any password.
    router.push("/dashboard");
  };

  return (
    <main className="hr-login">
      <div className="hr-login-shell">
        <section className="hrl-hero" aria-label="TechStar Preboarding workspace">
          <svg
            className="hrl-hero-art"
            viewBox="0 0 640 760"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <circle cx="560" cy="92" r="190" fill="#ffffff" opacity=".28" />
            <circle cx="600" cy="670" r="260" fill="#c6e6b4" opacity=".45" />
            <path
              d="M0 760 C 130 610 300 565 470 640 C 548 675 602 672 640 640 L640 760 Z"
              fill="#bfe2ac"
              opacity=".55"
            />
            <path
              d="M230 760 C 320 660 470 636 640 700 L640 760 Z"
              fill="#a9d693"
              opacity=".5"
            />
          </svg>

          <div className="hrl-brand">
            <BrandLockup size="lg" />
          </div>

          <div className="hrl-hero-copy">
            <span className="hrl-eyebrow">
              <Icon name="sparkles" size={14} />
              HR &amp; TA Workspace
            </span>
            <h1>
              Smart Preboarding.
              <br />
              Seamless Onboarding.
            </h1>
            <p>
              Welcome back. Sign in to TechStar Preboarding to track candidate progress,
              manage document collection and get every new joiner ready for day one.
            </p>
          </div>

          <ul className="hrl-features">
            <li>
              <span className="hrl-feature-icon">
                <Icon name="users-round" size={19} />
              </span>
              <div>
                <strong>Candidate overview</strong>
                <p>Monitor every candidate&apos;s preboarding progress at a glance.</p>
              </div>
            </li>
            <li>
              <span className="hrl-feature-icon">
                <Icon name="file-check-2" size={19} />
              </span>
              <div>
                <strong>Documents &amp; approvals</strong>
                <p>Keep verification and readiness checks moving in one place.</p>
              </div>
            </li>
            <li>
              <span className="hrl-feature-icon">
                <Icon name="rocket" size={19} />
              </span>
              <div>
                <strong>Ready-to-join visibility</strong>
                <p>See who is cleared for their joining date in real time.</p>
              </div>
            </li>
          </ul>

          <div className="hrl-hero-strip">
            <span className="hrl-hero-chip">
              <i className="hrl-chip-dot" />
              Secure HR / TA access
            </span>
            <span className="hrl-hero-chip">
              <Icon name="shield-check" size={14} />
              Preboarding command center
            </span>
          </div>
        </section>

        <section className="hrl-panel">
          <div className="hrl-card">
            <div className="hrl-mobile-brand">
              <BrandLockup size="md" />
            </div>

            <div className="hrl-card-head">
              <span className="hrl-card-icon">
                <Icon name="lock-keyhole" size={21} />
              </span>
              <h2>HR / TA Login</h2>
              <p>Sign in using your employee credentials</p>
            </div>

            <form className="hrl-form" onSubmit={handleLogin} noValidate>
              <div className="hr-field">
                <label className="hr-label" htmlFor="employee-id">
                  Employee ID
                </label>
                <div className="hr-input-wrap">
                  <Icon name="user-round" size={17} />
                  <input
                    id="employee-id"
                    className="hr-input hrl-input"
                    type="text"
                    placeholder="Enter Employee ID"
                    value={employeeId}
                    onChange={(event) => {
                      setEmployeeId(event.target.value);
                      if (error) setError("");
                      if (notice) setNotice("");
                    }}
                    autoComplete="username"
                  />
                </div>
              </div>

              <div className="hr-field">
                <label className="hr-label" htmlFor="employee-password">
                  Password
                </label>
                <div className="hr-input-wrap">
                  <Icon name="lock-keyhole" size={17} />
                  <input
                    id="employee-password"
                    className="hr-input hrl-input hrl-input-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter Password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (error) setError("");
                      if (notice) setNotice("");
                    }}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="hrl-eye"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    <Icon name={showPassword ? "eye-off" : "eye"} size={17} />
                    <span>{showPassword ? "Hide" : "Show"}</span>
                  </button>
                </div>
              </div>

              <div className="hrl-row">
                <label className="hrl-check">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(event) => setRememberMe(event.target.checked)}
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  className="hrl-link-btn"
                  onClick={() => {
                    setNotice("Contact your HR administrator to reset your password.");
                    setError("");
                  }}
                >
                  Forgot Password?
                </button>
              </div>

              {error && (
                <div className="hrl-alert hrl-alert-error" role="alert">
                  <Icon name="circle-alert" size={16} />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="hrl-alert hrl-alert-info" role="status">
                  <Icon name="info" size={16} />
                  <span>{notice}</span>
                </div>
              )}

              <button
                type="submit"
                className="hr-btn hr-btn-primary hrl-submit"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <span className="hr-spinner hr-spinner-sm" />
                    Signing in…
                  </>
                ) : (
                  <>
                    Login
                    <Icon name="arrow-right" size={17} />
                  </>
                )}
              </button>
            </form>

            <p className="hrl-demo-hint">
              <Icon name="info" size={14} />
              POC demo login: enter any Employee ID and any non-empty password.
            </p>

            <div className="hrl-divider" />

            <p className="hrl-candidate-link">
              Are you a candidate?{" "}
              <a href="/candidate/login">
                Go to the candidate portal
                <Icon name="arrow-up-right" size={14} />
              </a>
            </p>
          </div>

          <p className="hrl-copyright">
            © 2026 TechStar Group. All rights reserved.
          </p>
        </section>
      </div>
    </main>
  );
}
