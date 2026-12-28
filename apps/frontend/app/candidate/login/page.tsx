"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BrandLockup } from "../../_components/BrandLogo";
import { Icon } from "../../_components/Icon";
import { setSessionCandidateId } from "../_components/utils";

interface CandidateLoginResponse {
  ok?: boolean;
  role?: string;
  id?: string;
  name?: string;
  candidate?: { id?: string; name?: string };
  error?: string;
}

export default function CandidateLogin() {
  const router = useRouter();

  const [candidateId, setCandidateId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice("");

    if (!candidateId.trim() || !password) {
      setError("Please enter Candidate ID and Password.");
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "candidate",
          id: candidateId.trim(),
          password,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as CandidateLoginResponse;

      if (!response.ok) {
        setError(data.error || `Could not sign in (HTTP ${response.status}).`);
        return;
      }

      const resolvedId = data.candidate?.id || data.id || candidateId.trim().toUpperCase();
      setSessionCandidateId(resolvedId);
      router.replace("/candidate/dashboard");
    } catch {
      setError("Could not reach the backend API. Make sure the backend is running on port 7071.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="hr-login cp-login">
      <div className="hr-login-shell">
        <section className="hrl-hero cp-login-hero" aria-label="TechStar Preboarding candidate portal">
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
            <BrandLockup size="lg" subtitle="Candidate Portal" />
          </div>

          <div className="hrl-hero-copy">
            <span className="hrl-eyebrow">
              <Icon name="sparkles" size={14} />
              Candidate Portal
            </span>
            <h1>
              Welcome to
              <br />
              TechStar Preboarding.
            </h1>
            <p>
              Sign in with your Candidate ID to complete your profile, upload your
              documents and track every step to Day One.
            </p>
          </div>

          <ul className="hrl-features">
            <li>
              <span className="hrl-feature-icon">
                <Icon name="user-round" size={19} />
              </span>
              <div>
                <strong>Complete your profile</strong>
                <p>Share your education, experience and address details securely.</p>
              </div>
            </li>
            <li>
              <span className="hrl-feature-icon">
                <Icon name="file-check-2" size={19} />
              </span>
              <div>
                <strong>Submit your documents</strong>
                <p>Upload what HR needs and follow verification in real time.</p>
              </div>
            </li>
            <li>
              <span className="hrl-feature-icon">
                <Icon name="rocket" size={19} />
              </span>
              <div>
                <strong>Track joining readiness</strong>
                <p>See your progress from first step to Day One in one place.</p>
              </div>
            </li>
          </ul>

          <div className="hrl-hero-strip">
            <span className="hrl-hero-chip">
              <i className="hrl-chip-dot" />
              Secure candidate access
            </span>
            <span className="hrl-hero-chip">
              <Icon name="bot" size={14} />
              AI Assistant preview
            </span>
          </div>
        </section>

        <section className="hrl-panel">
          <div className="hrl-card">
            <div className="hrl-mobile-brand">
              <BrandLockup size="md" subtitle="Candidate Portal" />
            </div>

            <div className="hrl-card-head">
              <span className="hrl-card-icon">
                <Icon name="circle-user-round" size={22} />
              </span>
              <h2>Candidate Login</h2>
              <p>Sign in with your Candidate ID to continue preboarding</p>
            </div>

            <form className="hrl-form" onSubmit={handleLogin} noValidate>
              <div className="hr-field">
                <label className="hr-label" htmlFor="candidate-id">
                  Candidate ID
                </label>
                <div className="hr-input-wrap">
                  <Icon name="user-round" size={17} />
                  <input
                    id="candidate-id"
                    className="hr-input hrl-input"
                    type="text"
                    placeholder="Enter Candidate ID"
                    value={candidateId}
                    onChange={(event) => {
                      setCandidateId(event.target.value);
                      if (error) setError("");
                      if (notice) setNotice("");
                    }}
                    autoComplete="username"
                    autoCapitalize="characters"
                  />
                </div>
              </div>

              <div className="hr-field">
                <label className="hr-label" htmlFor="candidate-password">
                  Password
                </label>
                <div className="hr-input-wrap">
                  <Icon name="lock-keyhole" size={17} />
                  <input
                    id="candidate-password"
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
                <span className="cp-login-hint">Use the Candidate ID from your welcome email</span>
                <button
                  type="button"
                  className="hrl-link-btn"
                  onClick={() => {
                    setNotice(
                      "Need help signing in? Contact your HR/TA team — your Candidate ID is in your welcome email.",
                    );
                    setError("");
                  }}
                >
                  Need help signing in?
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
                    Sign In
                    <Icon name="arrow-right" size={17} />
                  </>
                )}
              </button>
            </form>

            <p className="hrl-demo-hint">
              <Icon name="info" size={14} />
              POC demo: enter your Candidate ID (e.g., TS-DEMO2345) and any non-empty password.
            </p>

            <div className="hrl-divider" />

            <p className="hrl-candidate-link">
              HR / TA team member?{" "}
              <Link href="/">
                Go to HR / TA login
                <Icon name="arrow-up-right" size={14} />
              </Link>
            </p>
          </div>

          <p className="hrl-copyright">© 2026 TechStar Group. All rights reserved.</p>
        </section>
      </div>
    </main>
  );
}
