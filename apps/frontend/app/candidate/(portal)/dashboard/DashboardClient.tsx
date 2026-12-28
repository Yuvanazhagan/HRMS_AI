"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { Icon } from "../../../_components/Icon";
import { CandidateJourney } from "../../_components/CandidateJourney";
import { useCandidatePortal } from "../../_components/CandidateContext";
import {
  canCandidateUpload,
  formatJoiningDate,
  getDocumentStatusForCandidate,
  getJourneySteps,
  getNextAction,
  getOverallProgress,
  getProfileSummary,
  getSubmissionChecklist,
  sortDocumentsForCandidate,
} from "../../_components/utils";
import { getInitials } from "../../../dashboard/_components/utils";

export default function CandidateDashboard() {
  const { candidate, profile, documents, approvals, openChat } = useCandidatePortal();

  const profileSummary = getProfileSummary(profile);
  const percent = getOverallProgress(profile, documents, approvals);
  const steps = getJourneySteps(candidate, profile, documents, approvals);
  const completedSteps = steps.filter((step) => step.status === "completed").length;
  const next = getNextAction(steps);
  const checklist = getSubmissionChecklist(profile, documents, approvals);
  const topDocuments = sortDocumentsForCandidate(documents).slice(0, 4);
  const joiningDate = formatJoiningDate(candidate.joiningDate);
  const pendingUploads = documents.filter(canCandidateUpload).length;

  return (
    <>
      <div className="hr-page-head cp-dashboard-head">
        <div>
          <span className="cp-welcome-eyebrow">Candidate Dashboard</span>
          <h1 className="hr-page-title">Welcome, {candidate.name}!</h1>
          <p className="hr-page-sub">
            Complete your preboarding steps to get ready for Day One at TechStar
            {pendingUploads > 0
              ? ` — ${pendingUploads} document${pendingUploads === 1 ? "" : "s"} still need your attention.`
              : "."}
          </p>
        </div>
        <span className="hr-pill outline cp-id-pill">
          <Icon name="badge-check" size={15} />
          Candidate ID · {candidate.id}
        </span>
      </div>

      <div className="cp-top-grid">
        <section className="hr-card cp-progress-card" aria-label="Onboarding progress">
          <div
            className="cp-ring"
            style={{ "--pct": percent } as CSSProperties}
            role="img"
            aria-label={`${percent}% of preboarding complete`}
          >
            <div className="cp-ring-inner">
              <span className="cp-ring-value">{percent}%</span>
              <span className="cp-ring-label">Complete</span>
            </div>
          </div>
          <div className="cp-progress-main">
            <span className="cp-progress-kicker">Your Onboarding Progress</span>
            <h2 className="cp-progress-title">
              {completedSteps} of {steps.length} steps completed
            </h2>
            <p className="cp-progress-sub">{next.text}</p>
            <div className="cp-progress-bar" aria-hidden="true">
              <span style={{ width: `${percent}%` }} />
            </div>
          </div>
          <Link href={next.href} className="hr-btn hr-btn-primary hr-btn-sm cp-progress-action">
            {next.label}
            <Icon name="arrow-right" size={14} />
          </Link>
        </section>

        <section className="hr-card cp-date-card" aria-label="Expected joining date">
          <span className="cp-date-icon">
            <Icon name="calendar-days" size={23} />
          </span>
          <div>
            <div className="cp-date-label">Expected Joining Date</div>
            <div className="cp-date-value">{joiningDate ?? "To be confirmed"}</div>
            <p className="cp-date-sub">
              {joiningDate
                ? "Keep an eye on your email for Day One instructions."
                : "Your HR/TA team will confirm this after approvals."}
            </p>
          </div>
        </section>
      </div>

      <div className="cp-dash-grid">
        <section className="hr-card cp-dash-card" aria-label="Your profile">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="user-round" size={19} />
              Your Profile
            </h2>
            <Link href="/candidate/profile" className="hr-link-btn">
              Edit Profile
              <Icon name="arrow-right" size={14} />
            </Link>
          </div>
          <div className="cp-profile-body">
            <div className="cp-profile-top">
              <span className="cp-profile-avatar">{getInitials(candidate.name)}</span>
              <div className="cp-profile-text">
                <h3 className="cp-profile-name">{candidate.name}</h3>
                <p className="cp-profile-role">{candidate.position}</p>
                <p className="cp-profile-company">
                  {candidate.client} · {candidate.hiringType}
                </p>
              </div>
            </div>

            <ul className="cp-profile-details">
              <li>
                <Icon name="mail" size={15} />
                <span>{candidate.email}</span>
              </li>
              <li>
                <Icon name="phone" size={15} />
                <span>{candidate.mobile}</span>
              </li>
              {candidate.location && (
                <li>
                  <Icon name="map-pin" size={15} />
                  <span>{candidate.location}</span>
                </li>
              )}
              <li>
                <Icon name="badge-check" size={15} />
                <span>Candidate ID: {candidate.id}</span>
              </li>
            </ul>

            <div className="cp-profile-foot">
              <span
                className={`hr-pill hr-pill-${
                  profileSummary.submitted
                    ? "approved"
                    : profileSummary.percent > 0
                      ? "progress"
                      : "pending"
                }`}
              >
                {profileSummary.submitted
                  ? "Profile submitted"
                  : profileSummary.percent > 0
                    ? `Profile ${profileSummary.percent}% complete`
                    : "Profile not started"}
              </span>
            </div>
          </div>
        </section>

        <section className="hr-card cp-dash-card" aria-label="Document submission checklist">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="clipboard-check" size={19} />
              Document Submission
            </h2>
            <Link href="/candidate/documents" className="hr-link-btn">
              View All
              <Icon name="arrow-right" size={14} />
            </Link>
          </div>
          <ul className="cp-check-list">
            {checklist.map((item) => {
              const pillLabel =
                item.status === "completed"
                  ? "Completed"
                  : item.status === "progress"
                    ? "In Progress"
                    : "Pending";
              const showNote = item.note.toLowerCase() !== pillLabel.toLowerCase();
              return (
                <li key={item.id} className="cp-check-row">
                  <span className={`cp-check-icon is-${item.status}`}>
                    {item.status === "completed" ? (
                      <Icon name="check" size={14} />
                    ) : item.status === "progress" ? (
                      <Icon name="clock-3" size={14} />
                    ) : (
                      <span className="cp-check-dot" />
                    )}
                  </span>
                  <div className="cp-check-main">
                    <span className="cp-check-label">{item.label}</span>
                    {showNote && <span className="cp-check-note">{item.note}</span>}
                  </div>
                  <span
                    className={`hr-pill hr-pill-${
                      item.status === "completed"
                        ? "approved"
                        : item.status === "progress"
                          ? "progress"
                          : "neutral"
                    }`}
                  >
                    {pillLabel}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="hr-card cp-dash-card" aria-label="Required documents">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="file-check-2" size={19} />
              Required Documents
            </h2>
            <Link href="/candidate/documents" className="hr-link-btn">
              All {documents.length}
              <Icon name="arrow-right" size={14} />
            </Link>
          </div>

          {topDocuments.length === 0 ? (
            <div className="hr-report-empty">
              <strong>No documents assigned yet</strong>
              <p>Your HR/TA team will add your required documents here.</p>
            </div>
          ) : (
            <div className="cp-mini-docs">
              {topDocuments.map((doc) => {
                const status = getDocumentStatusForCandidate(doc.status);
                const canUpload = canCandidateUpload(doc);
                return (
                  <div key={doc.id} className="cp-mini-doc">
                    <span className={`hr-doc-icon tone-${status.tone}`}>
                      <Icon name="file-text" size={16} />
                    </span>
                    <div className="cp-mini-doc-main">
                      <div className="cp-mini-doc-name">{doc.docLabel}</div>
                      <div className="cp-mini-doc-status">
                        {status.label}
                        {doc.fileName ? ` · ${doc.fileName}` : ""}
                      </div>
                    </div>
                    <Link href="/candidate/documents" className="hr-view-btn cp-doc-link">
                      {canUpload ? "Upload" : "View"}
                    </Link>
                  </div>
                );
              })}
              {documents.length > topDocuments.length && (
                <p className="cp-mini-more">
                  +{documents.length - topDocuments.length} more document
                  {documents.length - topDocuments.length === 1 ? "" : "s"} in Documents
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="cp-dash-bottom">
        <section className="hr-card cp-timeline-card" aria-label="Onboarding timeline">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="chart-no-axes-column" size={19} />
              Onboarding Timeline
            </h2>
            <Link href="/candidate/onboarding-progress" className="hr-link-btn">
              View Progress
              <Icon name="arrow-right" size={14} />
            </Link>
          </div>
          <div className="cp-timeline-body">
            <CandidateJourney steps={steps} variant="horizontal" />
          </div>
        </section>

        <section className="hr-card cp-help-card" aria-label="Need help">
          <svg
            className="cp-help-art"
            viewBox="0 0 420 200"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <circle cx="370" cy="28" r="92" fill="#ffffff" opacity=".3" />
            <path
              d="M120 200 C 180 138 292 128 420 166 L420 200 Z"
              fill="#bfe2ac"
              opacity=".55"
            />
            <circle cx="338" cy="142" r="46" fill="#a9d693" opacity=".4" />
          </svg>
          <div className="cp-help-content">
            <span className="cp-help-icon">
              <Icon name="life-buoy" size={22} />
            </span>
            <div>
              <h2>Need Help?</h2>
              <p>
                Contact HR Support for any queries about your preboarding process, or ask the AI
                Assistant for a quick answer.
              </p>
            </div>
          </div>
          <div className="cp-help-actions">
            <Link href="/candidate/support" className="hr-btn hr-btn-primary hr-btn-sm">
              Get Support
              <Icon name="arrow-right" size={14} />
            </Link>
            <button
              type="button"
              className="hr-btn hr-btn-ghost hr-btn-sm"
              onClick={openChat}
            >
              <Icon name="bot" size={15} />
              Ask AI Assistant
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
