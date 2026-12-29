"use client";

import { useEffect, useState } from "react";
import { Icon, type IconName } from "../../_components/Icon";
import {
  formatDateTime,
  formatShortDate,
  getAgentConfidenceDisplay,
  getDocumentAgentConfidence,
  getDocumentStatusDisplay,
  getValidationActionLabel,
  getValidationAgentSource,
  getValidationAiFallbackNote,
  getValidationBandLabel,
  getValidationTone,
} from "./utils";
import type {
  DocumentAction,
  DocumentActionResponse,
  ReviewDocument,
} from "./types";

interface ActionConfig {
  action: DocumentAction;
  label: string;
  icon: IconName;
  requireNote?: boolean;
  variant: "primary" | "ghost" | "danger";
}

function actionsForStatus(status: string): ActionConfig[] {
  switch (status) {
    case "STAGED":
      return [
        { action: "MARK_RECEIVED", label: "Mark as Received", icon: "inbox", variant: "primary" },
        {
          action: "REQUEST_CLARIFICATION",
          label: "Request Clarification",
          icon: "circle-alert",
          requireNote: true,
          variant: "ghost",
        },
        { action: "REJECT", label: "Reject", icon: "x", requireNote: true, variant: "danger" },
      ];
    case "REVIEW":
    case "VALIDATING":
      return [
        { action: "VERIFY", label: "Verify Document", icon: "check", variant: "primary" },
        {
          action: "REQUEST_CLARIFICATION",
          label: "Request Clarification",
          icon: "circle-alert",
          requireNote: true,
          variant: "ghost",
        },
        { action: "REJECT", label: "Reject", icon: "x", requireNote: true, variant: "danger" },
      ];
    case "CLARIFY":
      return [
        { action: "MARK_RECEIVED", label: "Mark as Received", icon: "inbox", variant: "primary" },
        { action: "REJECT", label: "Reject", icon: "x", requireNote: true, variant: "danger" },
      ];
    case "VERIFIED":
    case "REJECTED":
      return [
        { action: "REOPEN", label: "Reopen Review", icon: "refresh-cw", variant: "ghost" },
      ];
    default:
      return [];
  }
}

function getPreviewKind(doc: ReviewDocument): "image" | "pdf" | null {
  if (!doc.fileName || !doc.validation) return null;
  const kind = (doc.validation.file?.kind || "").toLowerCase();
  const format = (doc.validation.file?.format || "").toLowerCase();
  if (kind === "pdf" || format === "pdf") return "pdf";
  if (kind === "image" || format === "png" || format === "jpeg" || format === "jpg") {
    return "image";
  }
  return null;
}

interface DocumentReviewModalProps {
  doc: ReviewDocument;
  onClose: () => void;
  onUpdated: (document: ReviewDocument, message: string) => void;
}

export function DocumentReviewModal({
  doc,
  onClose,
  onUpdated,
}: DocumentReviewModalProps) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pendingAction, setPendingAction] = useState<DocumentAction | null>(null);

  const status = getDocumentStatusDisplay(doc.status);
  const confidence = getAgentConfidenceDisplay(getDocumentAgentConfidence(doc));
  const previewKind = getPreviewKind(doc);
  const previewUrl = `/api/documents/${encodeURIComponent(doc.id)}/file`;
  const aiNote = getValidationAiFallbackNote(doc.validation);
  const actions = actionsForStatus(doc.status);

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
    const cleanNote = note.trim().replace(/\s+/g, " ");
    if (config.requireNote && !cleanNote) {
      setError(`Please add a note before choosing “${config.label}”.`);
      return;
    }

    setPendingAction(config.action);
    setError("");

    try {
      const response = await fetch(`/api/documents/${encodeURIComponent(doc.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: config.action,
          note: cleanNote || undefined,
          actor: "Ravi",
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(data.error || `Could not update the document (HTTP ${response.status}).`);
        return;
      }

      const result = data as DocumentActionResponse;
      const updated = result.document;
      const updatedStatus = getDocumentStatusDisplay(updated.status).label;
      let message = `${updated.docLabel} for ${updated.candidateName} updated to “${updatedStatus}”.`;
      if (result.candidate?.status === "Completed") {
        message += " Candidate is now ready to join.";
      } else if (result.candidate?.stage === "Approval Workflow") {
        message += " All documents are verified — approvals are next.";
      }
      onUpdated(updated, message);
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
        aria-labelledby="hr-doc-modal-title"
      >
        <div className="hr-modal-head">
          <div className="hr-modal-person">
            <span className={`hr-modal-avatar hr-doc-modal-avatar tone-${status.tone}`}>
              <Icon name="file-text" size={21} />
            </span>
            <div>
              <h2 id="hr-doc-modal-title">{doc.docLabel}</h2>
              <p>
                {doc.candidateName} · {doc.candidateId} · v{doc.version}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="hr-modal-close"
            onClick={onClose}
            aria-label="Close document review"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="hr-modal-status-row">
          <span className="hr-pill-stack">
            <span className={`hr-pill hr-pill-${status.tone}`}>{status.label}</span>
            <span
              className={`hr-pill hr-pill-${confidence.tone}`}
              title="AI agent confidence score"
            >
              {confidence.label}
            </span>
          </span>
          <span className="hr-modal-status-meta">
            {doc.reviewedBy && doc.reviewedAt
              ? `Last action by ${doc.reviewedBy} · ${formatDateTime(doc.reviewedAt)}`
              : `Updated ${formatShortDate(doc.updatedAt)}`}
          </span>
        </div>

        {doc.reviewNote && (
          <div className="hr-note-callout" role="note">
            <Icon name="info" size={16} />
            <div>
              <strong>Reviewer note</strong>
              <p>{doc.reviewNote}</p>
            </div>
          </div>
        )}

        {doc.fileName && (
          <div className="hr-note-callout hr-upload-callout" role="note">
            <Icon name="file-up" size={16} />
            <div>
              <strong>Candidate upload</strong>
              <p>
                {doc.fileName}
                {doc.uploadedAt ? ` · submitted ${formatDateTime(doc.uploadedAt)}` : ""}
              </p>
              {doc.candidateNote && <p>Candidate note: {doc.candidateNote}</p>}
            </div>
          </div>
        )}

        {previewKind && (
          <section className="hr-doc-preview" aria-label="Uploaded document preview">
            <div className="hr-doc-preview-head">
              <span>
                <Icon name="file-text" size={15} />
                Document Preview
              </span>
              <a
                className="hr-doc-preview-open"
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open in new tab
                <Icon name="arrow-up-right" size={14} />
              </a>
            </div>
            {previewKind === "image" ? (
              <a
                className="hr-doc-preview-media"
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
                title="Open full image in a new tab"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt={`Uploaded ${doc.docLabel} preview`}
                  loading="eager"
                />
              </a>
            ) : (
              <iframe
                className="hr-doc-preview-frame"
                src={previewUrl}
                title={`Uploaded ${doc.docLabel} preview`}
              />
            )}
          </section>
        )}

        {doc.validation ? (
          <section
            className={`hr-ai-card tone-${getValidationTone(doc.validation.band)}`}
            aria-label="AI pre-check"
          >
            <div className="hr-ai-card-head">
              <span className="hr-ai-card-icon">
                <Icon name="bot" size={18} />
              </span>
              <div className="hr-ai-card-title">
                <strong>AI Pre-Check</strong>
                <span>
                  {doc.validation.agent?.displayName ||
                    doc.validation.agent?.name ||
                    "Local Validation Agent"}{" "}
                  · v{doc.validation.agent?.version || "1.1.0"} ·{" "}
                  {getValidationAgentSource(doc.validation)}
                </span>
              </div>
              <div className={`hr-ai-score tone-${getValidationTone(doc.validation.band)}`}>
                <strong>{doc.validation.score}%</strong>
                <small>{getValidationBandLabel(doc.validation)} confidence</small>
              </div>
            </div>

            <div className="hr-ai-meter" aria-hidden="true">
              <span style={{ width: `${doc.validation.score}%` }} />
            </div>

            <div className="hr-ai-meta-row">
              <span className="hr-ai-suggest">
                <Icon name="sparkles" size={14} />
                {getValidationActionLabel(doc.validation)}
              </span>
              {doc.validation.completedAt && (
                <span className="hr-ai-time">
                  Checked {formatDateTime(doc.validation.completedAt)}
                </span>
              )}
            </div>

            {doc.validation.summary && (
              <p className="hr-ai-summary">{doc.validation.summary}</p>
            )}

            {aiNote && <p className="hr-ai-ai-note">{aiNote}</p>}

            {doc.validation.checks.length > 0 && (
              <ul className="hr-ai-checks">
                {doc.validation.checks.map((check) => {
                  const checkTone =
                    check.status === "pass"
                      ? "approved"
                      : check.status === "warn"
                        ? "pending"
                        : check.status === "fail"
                          ? "rejected"
                          : "neutral";
                  const checkIcon =
                    check.status === "pass"
                      ? "circle-check"
                      : check.status === "warn"
                        ? "circle-alert"
                        : check.status === "fail"
                          ? "x"
                          : "info";
                  const checkLabel =
                    check.status === "pass"
                      ? "Pass"
                      : check.status === "warn"
                        ? "Check"
                        : check.status === "fail"
                          ? "Fail"
                          : "Skipped";
                  return (
                    <li key={check.id} className={`is-${check.status}`}>
                      <span className={`hr-ai-check-icon tone-${checkTone}`}>
                        <Icon name={checkIcon} size={14} />
                      </span>
                      <div className="hr-ai-check-body">
                        <strong>{check.label}</strong>
                        <p>{check.message}</p>
                      </div>
                      <span className={`hr-pill hr-pill-${checkTone}`}>{checkLabel}</span>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="hr-ai-disclaimer">
              <Icon name="shield-check" size={14} />
              AI pre-check is advisory only — HR/TA makes the final decision.
            </p>
          </section>
        ) : (
          doc.status !== "STAGED" && (
            <p className="hr-ai-missing">
              <Icon name="bot" size={14} />
              No AI pre-check is available for this submission.
            </p>
          )
        )}

        <div className="hr-modal-grid">
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="user-round" size={14} />
              Candidate
            </span>
            <span className="hr-detail-value">{doc.candidateName}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="mail" size={14} />
              Email
            </span>
            <span className="hr-detail-value hr-break">{doc.candidateEmail}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="briefcase-business" size={14} />
              Position
            </span>
            <span className="hr-detail-value">{doc.candidatePosition}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="building-2" size={14} />
              Client
            </span>
            <span className="hr-detail-value">
              {doc.candidateClient} · {doc.candidateHiringType}
            </span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="layers" size={14} />
              Candidate Stage
            </span>
            <span className="hr-detail-value">
              {doc.candidateStatus} · {doc.candidateStage}
            </span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="clipboard-check" size={14} />
              Checklist
            </span>
            <span className="hr-detail-value">
              {doc.isRequired ? "Required" : "Optional"} · Version {doc.version}
            </span>
          </div>
        </div>

        <div className="hr-field hr-doc-note-field">
          <label className="hr-label" htmlFor="doc-review-note">
            Reviewer note
          </label>
          <textarea
            id="doc-review-note"
            className="hr-textarea"
            rows={3}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              if (error) setError("");
            }}
            placeholder="Add context for this decision (required when requesting clarification or rejecting)…"
          />
        </div>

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
