"use client";

import { Icon } from "../../_components/Icon";
import type { CandidateFormValues } from "./types";

interface CandidateFormProps {
  form: CandidateFormValues;
  onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onReset: () => void;
  onBack: () => void;
  submitting: boolean;
  error: string;
}

export function CandidateForm({
  form,
  onChange,
  onSubmit,
  onReset,
  onBack,
  submitting,
  error,
}: CandidateFormProps) {
  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">Create Candidate</h1>
          <p className="hr-page-sub">
            Enter candidate details to create a preboarding profile and send the welcome email.
          </p>
        </div>
        <button type="button" className="hr-btn hr-btn-ghost" onClick={onBack}>
          <Icon name="arrow-left" size={16} />
          Back to Dashboard
        </button>
      </div>

      <div className="hr-form-layout">
        <form className="hr-card hr-form-card" onSubmit={onSubmit}>
          <div className="hr-form-section-head">
            <span className="hr-form-section-icon">
              <Icon name="user-plus" size={18} />
            </span>
            <div>
              <h2>Candidate Basic Details</h2>
              <p>All fields marked with an asterisk are required.</p>
            </div>
          </div>

          <div className="hr-form-grid">
            <div className="hr-field">
              <label className="hr-label" htmlFor="candidate-name">
                Candidate Name <span className="hr-req">*</span>
              </label>
              <div className="hr-input-wrap">
                <Icon name="user-round" size={17} />
                <input
                  id="candidate-name"
                  className="hr-input"
                  name="name"
                  value={form.name}
                  onChange={onChange}
                  placeholder="Enter candidate name"
                  autoComplete="off"
                  required
                />
              </div>
            </div>

            <div className="hr-field">
              <label className="hr-label" htmlFor="candidate-mobile">
                Mobile Number <span className="hr-req">*</span>
              </label>
              <div className="hr-input-wrap">
                <Icon name="phone" size={17} />
                <input
                  id="candidate-mobile"
                  className="hr-input"
                  name="mobile"
                  type="tel"
                  inputMode="numeric"
                  value={form.mobile}
                  onChange={onChange}
                  placeholder="Enter 10-digit mobile number"
                  maxLength={10}
                  autoComplete="off"
                  required
                />
              </div>
            </div>

            <div className="hr-field">
              <label className="hr-label" htmlFor="candidate-email">
                Email Address <span className="hr-req">*</span>
              </label>
              <div className="hr-input-wrap">
                <Icon name="mail" size={17} />
                <input
                  id="candidate-email"
                  className="hr-input"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={onChange}
                  placeholder="Enter email address"
                  autoComplete="off"
                  required
                />
              </div>
            </div>

            <div className="hr-field">
              <label className="hr-label" htmlFor="candidate-position">
                Position <span className="hr-req">*</span>
              </label>
              <div className="hr-input-wrap">
                <Icon name="briefcase-business" size={17} />
                <input
                  id="candidate-position"
                  className="hr-input"
                  name="position"
                  value={form.position}
                  onChange={onChange}
                  placeholder="Enter job position"
                  autoComplete="off"
                  required
                />
              </div>
            </div>

            <div className="hr-field">
              <label className="hr-label" htmlFor="candidate-client">
                Client <span className="hr-req">*</span>
              </label>
              <div className="hr-input-wrap hr-select-wrap">
                <Icon name="building-2" size={17} />
                <select
                  id="candidate-client"
                  className="hr-input hr-select"
                  name="client"
                  value={form.client}
                  onChange={onChange}
                  required
                >
                  <option value="">Select Client</option>
                  <option value="Client A">Client A</option>
                  <option value="Client B">Client B</option>
                  <option value="Client C">Client C</option>
                </select>
                <Icon name="chevron-down" size={15} />
              </div>
            </div>

            <div className="hr-field">
              <label className="hr-label" htmlFor="candidate-hiring-type">
                Hiring Type <span className="hr-req">*</span>
              </label>
              <div className="hr-input-wrap hr-select-wrap">
                <Icon name="user-check" size={17} />
                <select
                  id="candidate-hiring-type"
                  className="hr-input hr-select"
                  name="hiringType"
                  value={form.hiringType}
                  onChange={onChange}
                  required
                >
                  <option value="">Select Hiring Type</option>
                  <option value="Internal">Internal</option>
                  <option value="Client">Client</option>
                </select>
                <Icon name="chevron-down" size={15} />
              </div>
            </div>
          </div>

          {error && (
            <div className="hr-form-error" role="alert">
              <Icon name="circle-alert" size={17} />
              <span>{error}</span>
            </div>
          )}

          <div className="hr-form-actions">
            <button
              type="button"
              className="hr-btn hr-btn-ghost"
              onClick={onReset}
              disabled={submitting}
            >
              Reset
            </button>
            <button type="submit" className="hr-btn hr-btn-primary" disabled={submitting}>
              {submitting ? (
                <>
                  <span className="hr-spinner hr-spinner-sm" />
                  Creating…
                </>
              ) : (
                <>
                  <Icon name="check" size={16} />
                  Create Candidate &amp; Save
                </>
              )}
            </button>
          </div>
          <p className="hr-form-note">
            <Icon name="info" size={14} />
            A unique candidate ID is generated automatically and a welcome email is sent after
            the profile is saved.
          </p>
        </form>

        <aside className="hr-form-side">
          <section className="hr-card hr-next-card">
            <h2 className="hr-card-title">
              <Icon name="sparkles" size={19} />
              What happens next
            </h2>
            <ol className="hr-next-list">
              <li>
                <span className="hr-step-num">1</span>
                <div>
                  <strong>Candidate profile created</strong>
                  <p>A unique TS-XXXXXXXX candidate ID is assigned instantly.</p>
                </div>
              </li>
              <li>
                <span className="hr-step-num">2</span>
                <div>
                  <strong>Welcome email sent</strong>
                  <p>The candidate receives their preboarding invite and next steps.</p>
                </div>
              </li>
              <li>
                <span className="hr-step-num">3</span>
                <div>
                  <strong>Preboarding begins</strong>
                  <p>Track documents, approvals and joining readiness from the dashboard.</p>
                </div>
              </li>
            </ol>
          </section>

          <div className="hr-card hr-tip-card">
            <span className="hr-tip-icon">
              <Icon name="shield-check" size={18} />
            </span>
            <div>
              <strong>One connected workspace</strong>
              <p>
                The new candidate appears immediately in the pipeline and in recent activity.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
