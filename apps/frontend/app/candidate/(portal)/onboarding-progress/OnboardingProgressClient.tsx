"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { Icon } from "../../../_components/Icon";
import { CandidateJourney } from "../../_components/CandidateJourney";
import { useCandidatePortal } from "../../_components/CandidateContext";
import {
  getDocumentStatusForCandidate,
  getJourneySteps,
  getNextAction,
  getOverallProgress,
  getProfileSummary,
  sortDocumentsForCandidate,
} from "../../_components/utils";
import { summarizeApprovals, summarizeDocuments } from "../../../dashboard/_components/utils";

export default function CandidateProgressPage() {
  const { candidate, profile, documents, approvals, openChat } = useCandidatePortal();

  const profileSummary = getProfileSummary(profile);
  const docSummary = summarizeDocuments(documents);
  const approvalSummary = summarizeApprovals(approvals);
  const percent = getOverallProgress(profile, documents, approvals);
  const steps = getJourneySteps(candidate, profile, documents, approvals);
  const completedSteps = steps.filter((step) => step.status === "completed").length;
  const next = getNextAction(steps);
  const sortedDocuments = sortDocumentsForCandidate(documents);

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">Onboarding Progress</h1>
          <p className="hr-page-sub">
            Track every step from profile completion to your first day with TechStar.
          </p>
        </div>
        <div className="hr-head-actions">
          <button type="button" className="hr-btn hr-btn-ghost" onClick={openChat}>
            <Icon name="bot" size={16} />
            Ask AI Assistant
          </button>
        </div>
      </div>

      <section className="hr-card cp-progress-hero" aria-label="Overall onboarding progress">
        <div
          className="cp-ring cp-ring-lg"
          style={{ "--pct": percent } as CSSProperties}
          role="img"
          aria-label={`${percent}% of preboarding complete`}
        >
          <div className="cp-ring-inner">
            <span className="cp-ring-value">{percent}%</span>
            <span className="cp-ring-label">Complete</span>
          </div>
        </div>

        <div className="cp-progress-hero-main">
          <span className="cp-progress-kicker">Overall Progress</span>
          <h2 className="cp-progress-hero-title">
            {percent === 100
              ? "You're all set for Day One!"
              : `You're ${percent}% ready for Day One`}
          </h2>
          <p className="cp-progress-sub">{next.text}</p>
          <div className="cp-progress-bar" aria-hidden="true">
            <span style={{ width: `${percent}%` }} />
          </div>
          <div className="cp-progress-hero-foot">
            <span>
              <Icon name="check-check" size={15} />
              {completedSteps} of {steps.length} stages completed
            </span>
            <Link href={next.href} className="hr-btn hr-btn-primary hr-btn-sm">
              {next.label}
              <Icon name="arrow-right" size={14} />
            </Link>
          </div>
        </div>

        <div className="cp-hero-stats">
          <div className="cp-hero-stat">
            <span className="cp-hero-stat-icon tone-green">
              <Icon name="user-round" size={18} />
            </span>
            <div>
              <strong>{profileSummary.percent}%</strong>
              <span>Profile completed</span>
            </div>
          </div>
          <div className="cp-hero-stat">
            <span className="cp-hero-stat-icon tone-blue">
              <Icon name="file-check-2" size={18} />
            </span>
            <div>
              <strong>
                {docSummary.verified} / {docSummary.total}
              </strong>
              <span>Documents verified</span>
            </div>
          </div>
          <div className="cp-hero-stat">
            <span className="cp-hero-stat-icon tone-purple">
              <Icon name="workflow" size={18} />
            </span>
            <div>
              <strong>
                {approvalSummary.approved} / {approvalSummary.total}
              </strong>
              <span>Approvals cleared</span>
            </div>
          </div>
        </div>
      </section>

      <div className="cp-progress-grid">
        <section className="hr-card cp-journey-card" aria-label="Onboarding journey">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="chart-no-axes-column" size={19} />
              Your Onboarding Journey
            </h2>
            <span className="hr-pill outline">Stage · {candidate.stage}</span>
          </div>
          <div className="cp-journey-body">
            <CandidateJourney steps={steps} variant="vertical" />
          </div>
          <div className="hr-table-footer">
            <span>
              Progress is based on profile completion (20%), verified documents (45%) and
              approved HR steps (35%).
            </span>
          </div>
        </section>

        <div className="cp-progress-side">
          <section className="hr-card cp-snapshot-card" aria-label="Documents snapshot">
            <div className="hr-card-head">
              <h2 className="hr-card-title">
                <Icon name="file-text" size={19} />
                Documents Snapshot
              </h2>
              <Link href="/candidate/documents" className="hr-link-btn">
                Manage
                <Icon name="arrow-right" size={14} />
              </Link>
            </div>
            <div className="cp-snapshot-body">
              {sortedDocuments.length === 0 ? (
                <p className="hr-report-muted">No documents have been assigned yet.</p>
              ) : (
                <ul className="cp-snapshot-list">
                  {sortedDocuments.map((doc) => {
                    const status = getDocumentStatusForCandidate(doc.status);
                    return (
                      <li key={doc.id}>
                        <span className={`cp-snapshot-dot tone-${status.tone}`} aria-hidden="true" />
                        <span className="cp-snapshot-name" title={doc.docLabel}>
                          {doc.docLabel}
                        </span>
                        <span className={`hr-pill hr-pill-${status.tone}`}>{status.label}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          <section className="hr-card cp-snapshot-card" aria-label="Approval status">
            <div className="hr-card-head">
              <h2 className="hr-card-title">
                <Icon name="workflow" size={19} />
                Approval Status
              </h2>
              <span className="hr-pill outline">
                {approvalSummary.approved} / {approvalSummary.total} approved
              </span>
            </div>
            <div className="cp-snapshot-body">
              {approvals.length === 0 ? (
                <p className="hr-report-muted">No approval steps are required right now.</p>
              ) : (
                <ul className="cp-approval-snapshot">
                  {approvals.map((approval) => {
                    const tone =
                      approval.status === "APPROVED"
                        ? "approved"
                        : approval.status === "PENDING"
                          ? "progress"
                          : approval.status === "REJECTED"
                            ? "rejected"
                            : "pending";
                    const label =
                      approval.status === "APPROVED"
                        ? "Approved"
                        : approval.status === "PENDING"
                          ? "Pending"
                          : approval.status === "REJECTED"
                            ? "Rejected"
                            : approval.status === "RETURNED"
                              ? "Returned"
                              : "Skipped";
                    return (
                      <li key={approval.id}>
                        <span className="cp-approval-level">L{approval.level}</span>
                        <div className="cp-approval-info">
                          <strong>{approval.levelName}</strong>
                          <small>
                            {approval.status === "APPROVED" && approval.decidedBy
                              ? `Approved by ${approval.decidedBy}`
                              : approval.status === "PENDING"
                                ? "Awaiting HR/TA decision"
                                : approval.comment || approval.ruleReason}
                          </small>
                        </div>
                        <span className={`hr-pill hr-pill-${tone}`}>{label}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
