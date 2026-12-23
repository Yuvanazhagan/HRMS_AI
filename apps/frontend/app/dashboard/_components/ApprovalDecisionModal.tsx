"use client";

import { useEffect, useState } from "react";
import { Icon, type IconName } from "../../_components/Icon";
import {
  formatDateTime,
  formatShortDate,
  getApprovalStatusDisplay,
  getInitials,
} from "./utils";
import type {
  ApprovalAction,
  ApprovalActionResponse,
  ApprovalItem,
} from "./types";

interface ActionConfig {
  action: ApprovalAction;
  label: string;
  icon: IconName;
  requireComment?: boolean;
  variant: "primary" | "ghost" | "danger";
}

function actionsForStatus(status: string): ActionConfig[] {
  if (status === "PENDING") {
    return [
      { action: "APPROVE", label: "Approve", icon: "check", variant: "primary" },
      {
        action: "RETURN",
        label: "Return for Changes",
        icon: "refresh-cw",
        requireComment: true,
        variant: "ghost",
      },
      { action: "REJECT", label: "Reject", icon: "x", variant: "danger" },
    ];
  }
  if (status === "REJECTED" || status === "RETURNED") {
    return [
      { action: "REOPEN", label: "Reopen Approval", icon: "refresh-cw", variant: "ghost" },
    ];
  }
  return [];
}

interface ApprovalDecisionModalProps {
  approval: ApprovalItem;
  onClose: () => void;
  onUpdated: (result: ApprovalActionResponse, message: string) => void;
}

export function ApprovalDecisionModal({
  approval,
  onClose,
  onUpdated,
}: ApprovalDecisionModalProps) {
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [pendingAction, setPendingAction] = useState<ApprovalAction | null>(null);

  const status = getApprovalStatusDisplay(approval.status);
  const actions = actionsForStatus(approval.status);
  const canDecide = approval.status === "PENDING";

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const runAction = async (config: ActionConfig) => {
    const cleanComment = comment.trim().replace(/\s+/g, " ");
    if (config.requireComment && !cleanComment) {
      setError(`Please add a comment before choosing “${config.label}”.`);
      return;
    }

    setPendingAction(config.action);
    setError("");

    try {
      const response = await fetch(`/api/approvals/${approval.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: config.action,
          comment: cleanComment || undefined,
          actor: "Ravi Menon",
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(data.error || `Could not update the approval (HTTP ${response.status}).`);
        return;
      }

      const result = data as ApprovalActionResponse;
      let message = "";
      if (config.action === "REOPEN") {
        message = `${approval.candidateName}'s ${approval.levelName} approval was reopened and is pending again.`;
      } else {
        const nextStatus = getApprovalStatusDisplay(result.approval.status).label;
        message = `${approval.levelName} approval for ${approval.candidateName} was recorded as ${nextStatus}.`;
        if (result.nextApproval) {
          message += ` ${result.nextApproval.levelName} approval is now pending.`;
        } else if (result.candidate?.status === "Completed") {
          message += " Candidate is now ready to join.";
        }
      }
      onUpdated(result, message);
    } catch {
      setError("Could not reach the backend API. Make sure the backend is running on port 7071.");
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <div
      className="hr-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="hr-modal hr-doc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hr-approval-modal-title"
      >
        <div className="hr-modal-head">
          <div className="hr-modal-person">
            <span className="hr-modal-avatar">{getInitials(approval.candidateName)}</span>
            <div>
              <h2 id="hr-approval-modal-title">{approval.candidateName}</h2>
              <p>
                Level {approval.level} · {approval.levelName} · {approval.candidateId}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="hr-modal-close"
            onClick={onClose}
            aria-label="Close approval details"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="hr-modal-status-row">
          <span className={`hr-pill hr-pill-${status.tone}`}>{status.label}</span>
          <span className="hr-modal-status-meta">
            {approval.status === "PENDING"
              ? `Opened ${formatShortDate(approval.openedAt)}${approval.dueAt ? ` · Due ${formatShortDate(approval.dueAt)}` : ""}`
              : approval.decidedAt
                ? `Decided ${formatDateTime(approval.decidedAt)}${approval.decidedBy ? ` by ${approval.decidedBy}` : ""}`
                : formatShortDate(approval.openedAt)}
          </span>
        </div>

        {approval.comment && !canDecide && (
          <div className="hr-note-callout" role="note">
            <Icon name="info" size={16} />
            <div>
              <strong>Decision note</strong>
              <p>{approval.comment}</p>
            </div>
          </div>
        )}

        <div className="hr-modal-grid">
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="mail" size={14} />
              Email
            </span>
            <span className="hr-detail-value hr-break">{approval.candidateEmail}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="briefcase-business" size={14} />
              Position
            </span>
            <span className="hr-detail-value">{approval.candidatePosition}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="building-2" size={14} />
              Client
            </span>
            <span className="hr-detail-value">{approval.candidateClient}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="user-check" size={14} />
              Hiring Type
            </span>
            <span className="hr-detail-value">{approval.candidateHiringType}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="layers" size={14} />
              Candidate Stage
            </span>
            <span className="hr-detail-value">
              {approval.candidateStatus} · {approval.candidateStage}
            </span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="workflow" size={14} />
              Approval Rule
            </span>
            <span className="hr-detail-value">{approval.ruleReason}</span>
          </div>
        </div>

        {canDecide && (
          <div className="hr-field hr-doc-note-field">
            <label className="hr-label" htmlFor="approval-comment">
              Decision note
            </label>
            <textarea
              id="approval-comment"
              className="hr-textarea"
              rows={3}
              value={comment}
              onChange={(event) => {
                setComment(event.target.value);
                if (error) setError("");
              }}
              placeholder="Add context for this decision (required when returning for changes)…"
            />
          </div>
        )}

        {error && (
          <div className="hr-form-error" role="alert">
            <Icon name="circle-alert" size={17} />
            <span>{error}</span>
          </div>
        )}

        <div className="hr-modal-foot hr-doc-modal-foot">
          <button type="button" className="hr-btn hr-btn-ghost" onClick={onClose}>
            Close
          </button>
          {actions.length > 0 && (
            <div className="hr-modal-actions">
              {actions.map((config) => {
                const variantClass =
                  config.variant === "primary"
                    ? "hr-btn-primary"
                    : config.variant === "danger"
                      ? "hr-btn-danger"
                      : "hr-btn-ghost";
                return (
                  <button
                    key={config.action}
                    type="button"
                    className={`hr-btn ${variantClass} hr-btn-sm`}
                    disabled={pendingAction !== null}
                    onClick={() => void runAction(config)}
                  >
                    {pendingAction === config.action ? (
                      <span className="hr-spinner hr-spinner-sm" />
                    ) : (
                      <Icon name={config.icon} size={15} />
                    )}
                    {pendingAction === config.action ? "Saving…" : config.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
