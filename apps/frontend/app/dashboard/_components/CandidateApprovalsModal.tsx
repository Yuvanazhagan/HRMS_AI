"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../_components/Icon";
import {
  formatDateTime,
  formatShortDate,
  getApprovalStatusDisplay,
  getInitials,
  matchesApprovalTab,
} from "./utils";
import type {
  ApprovalItem,
  ApprovalPlanStep,
  ApprovalTab,
  Candidate,
  CandidateApprovalGroup,
} from "./types";

interface CandidateApprovalsModalProps {
  group: CandidateApprovalGroup;
  plan: ApprovalPlanStep[];
  activeTab: ApprovalTab;
  decisionOpen: boolean;
  onClose: () => void;
  onDecide: (approval: ApprovalItem) => void;
}

function stepMeta(step: ApprovalPlanStep, approval: ApprovalItem | null): string {
  if (!approval) {
    return `Upcoming — routed to ${step.levelName} after the previous approval.`;
  }
  switch (approval.status) {
    case "PENDING":
      return [
        `Awaiting approval from ${step.levelName}`,
        approval.openedAt ? `Opened ${formatShortDate(approval.openedAt)}` : "",
        approval.dueAt ? `Due ${formatShortDate(approval.dueAt)}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
    case "APPROVED":
      return [
        `Approved by ${approval.decidedBy || "—"}`,
        approval.decidedAt ? formatDateTime(approval.decidedAt) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    case "REJECTED":
      return [
        `Rejected by ${approval.decidedBy || "—"}`,
        approval.decidedAt ? formatDateTime(approval.decidedAt) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    case "RETURNED":
      return [
        `Returned by ${approval.decidedBy || "—"}`,
        approval.decidedAt ? formatDateTime(approval.decidedAt) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    default:
      return getApprovalStatusDisplay(approval.status).label;
  }
}

export function CandidateApprovalsModal({
  group,
  plan,
  activeTab,
  decisionOpen,
  onClose,
  onDecide,
}: CandidateApprovalsModalProps) {
  const [candidate, setCandidate] = useState<Candidate | null>(null);

  const syncKey = group.approvals
    .map((item) => `${item.id}:${item.status}:${item.decidedAt ?? ""}`)
    .join("|");

  const onCloseRef = useRef(onClose);
  const decisionOpenRef = useRef(decisionOpen);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    decisionOpenRef.current = decisionOpen;
  }, [decisionOpen]);

  // Mount-only scroll lock: the child decision modal toggles body overflow while
  // this modal stays open, so the original value must be restored on unmount.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !decisionOpenRef.current) onCloseRef.current();
    };
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/candidates/${encodeURIComponent(group.candidateId)}`, {
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data) setCandidate(data as Candidate);
      })
      .catch(() => {
        /* fall back to the approval-row candidate fields */
      });
    return () => {
      cancelled = true;
    };
  }, [group.candidateId, syncKey]);

  const orderedSteps = useMemo(
    () =>
      [...plan]
        .sort((a, b) => a.level - b.level)
        .map((step) => ({
          step,
          approval: group.approvals.find((item) => item.level === step.level) ?? null,
        })),
    [plan, group.approvals],
  );

  const totalLevels = orderedSteps.length;
  const approvedCount = group.approvals.filter((item) => item.status === "APPROVED").length;
  const percent = totalLevels ? Math.round((approvedCount / totalLevels) * 100) : 0;
  const pendingStep = orderedSteps.find(({ approval }) => approval?.status === "PENDING");
  const attentionStep = orderedSteps.find(
    ({ approval }) => approval?.status === "REJECTED" || approval?.status === "RETURNED",
  );

  let nextSummary = "";
  if (pendingStep) {
    nextSummary = `Next approver: ${pendingStep.step.levelName}`;
  } else if (attentionStep?.approval) {
    nextSummary = `${getApprovalStatusDisplay(attentionStep.approval.status).label} at ${attentionStep.step.levelName}`;
  } else if (totalLevels > 0 && approvedCount === totalLevels) {
    nextSummary = "All approvals completed";
  }

  const email = candidate?.email ?? group.candidateEmail;
  const mobile = candidate?.mobile ?? "—";
  const position = candidate?.position ?? group.candidatePosition;
  const client = candidate?.client ?? group.candidateClient;
  const hiringType = candidate?.hiringType ?? group.candidateHiringType;
  const currentStage = candidate
    ? `${candidate.status} · ${candidate.stage}`
    : `${group.candidateStatus} · ${group.candidateStage}`;
  const createdDate = candidate?.createdAt ?? "—";
  const documentsText = candidate
    ? `${candidate.documentsVerified ?? 0} of ${candidate.documentsTotal ?? 0} verified`
    : "Loading…";
  const location = candidate?.location ?? "—";
  const joiningDate = candidate?.joiningDate
    ? formatShortDate(candidate.joiningDate)
    : "—";

  return (
    <div
      className="hr-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="hr-modal hr-candidate-approvals-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hr-candidate-approvals-title"
      >
        <div className="hr-modal-head">
          <div className="hr-modal-person">
            <span className="hr-modal-avatar">{getInitials(group.candidateName)}</span>
            <div>
              <h2 id="hr-candidate-approvals-title">{group.candidateName}</h2>
              <p>
                {group.candidateId} · {position}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="hr-modal-close"
            onClick={onClose}
            aria-label="Close candidate approvals"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="hr-modal-status-row">
          <span className="hr-pill hr-pill-neutral">{currentStage}</span>
          <div className="hr-modal-progress">
            <div className="hr-progress-track">
              <span style={{ width: `${percent}%` }} />
            </div>
            <strong>{percent}%</strong>
          </div>
        </div>

        <div className="hr-modal-grid">
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="mail" size={14} />
              Email
            </span>
            <span className="hr-detail-value hr-break">{email}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="phone" size={14} />
              Mobile
            </span>
            <span className="hr-detail-value">{mobile}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="briefcase-business" size={14} />
              Position
            </span>
            <span className="hr-detail-value hr-break">{position}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="building-2" size={14} />
              Client
            </span>
            <span className="hr-detail-value">{client}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="user-check" size={14} />
              Hiring Type
            </span>
            <span className="hr-detail-value">{hiringType}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="layers" size={14} />
              Current Stage
            </span>
            <span className="hr-detail-value">{currentStage}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="calendar-days" size={14} />
              Created Date
            </span>
            <span className="hr-detail-value">{createdDate}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="file-check-2" size={14} />
              Documents Verified
            </span>
            <span className="hr-detail-value">{documentsText}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="map-pin" size={14} />
              Location
            </span>
            <span className="hr-detail-value">{location}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="calendar-days" size={14} />
              Joining Date
            </span>
            <span className="hr-detail-value">{joiningDate}</span>
          </div>
        </div>

        <div className="hr-approval-chain-head">
          <div>
            <h3>Approval Chain</h3>
            <p>
              {approvedCount} of {totalLevels} approvals completed
              {nextSummary ? ` · ${nextSummary}` : ""}
            </p>
          </div>
        </div>

        <div className="hr-approval-chain">
          {orderedSteps.map(({ step, approval }) => {
            const status = approval
              ? getApprovalStatusDisplay(approval.status)
              : { label: "Not Started", tone: "neutral" as const };
            const matchesTab =
              activeTab !== "ALL" &&
              approval !== null &&
              matchesApprovalTab(approval.status, activeTab);
            const canAct =
              approval !== null &&
              (approval.status === "PENDING" ||
                approval.status === "REJECTED" ||
                approval.status === "RETURNED");

            const stateClass = !approval
              ? "is-waiting"
              : approval.status === "PENDING"
                ? "is-current"
                : approval.status === "APPROVED"
                  ? "is-approved"
                  : approval.status === "REJECTED"
                    ? "is-rejected"
                    : approval.status === "RETURNED"
                      ? "is-returned"
                      : "";

            return (
              <article
                key={step.level}
                className={`hr-approval-step ${stateClass}${matchesTab ? " is-highlighted" : ""}`}
              >
                <span className={`hr-doc-icon hr-approval-step-badge tone-${status.tone}`}>
                  L{step.level}
                </span>
                <div className="hr-approval-step-main">
                  <div className="hr-approval-step-top">
                    <div className="hr-approval-step-title">
                      <strong>{step.levelName}</strong>
                      <span className={`hr-pill hr-pill-${status.tone}`}>
                        {status.label}
                      </span>
                    </div>
                    {approval && canAct && (
                      <button
                        type="button"
                        className={`hr-btn hr-btn-sm ${
                          approval.status === "PENDING"
                            ? "hr-btn-primary"
                            : "hr-btn-ghost"
                        }`}
                        onClick={() => onDecide(approval)}
                      >
                        {approval.status === "PENDING" ? "Decide" : "Review"}
                        <Icon name="arrow-right" size={14} />
                      </button>
                    )}
                  </div>
                  <p className="hr-approval-step-meta">
                    {stepMeta(step, approval)}
                  </p>
                  {approval?.comment && (
                    <div className="hr-approval-step-comment">
                      <Icon name="file-text" size={14} />
                      <span>“{approval.comment}”</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <div className="hr-modal-foot">
          <p>
            <Icon name="info" size={14} />
            Approvals run in order — Hiring Manager, then Business Head, then Vice
            President.
          </p>
          <button type="button" className="hr-btn hr-btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
