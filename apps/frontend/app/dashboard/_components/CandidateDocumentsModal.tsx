"use client";

import { useEffect, useMemo, useRef } from "react";
import { Icon } from "../../_components/Icon";
import {
  formatShortDate,
  getAgentConfidenceDisplay,
  getDocumentAgentConfidence,
  getDocumentStatusDisplay,
  getInitials,
  matchesDocumentTab,
} from "./utils";
import type {
  CandidateDocumentGroup,
  DocumentReviewTab,
  ReviewDocument,
} from "./types";

interface CandidateDocumentsModalProps {
  group: CandidateDocumentGroup;
  activeTab: DocumentReviewTab;
  docModalOpen: boolean;
  onClose: () => void;
  onSelectDocument: (doc: ReviewDocument) => void;
}

const STATUS_PRIORITY: Record<string, number> = {
  REVIEW: 0,
  VALIDATING: 0,
  CLARIFY: 1,
  REJECTED: 2,
  STAGED: 3,
  VERIFIED: 4,
};

export function CandidateDocumentsModal({
  group,
  activeTab,
  docModalOpen,
  onClose,
  onSelectDocument,
}: CandidateDocumentsModalProps) {
  const onCloseRef = useRef(onClose);
  const docModalOpenRef = useRef(docModalOpen);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    docModalOpenRef.current = docModalOpen;
  }, [docModalOpen]);

  // Mount-only scroll lock: nested child modals may change body overflow while
  // this modal stays open, so the original value must be restored on unmount.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !docModalOpenRef.current) onCloseRef.current();
    };
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const orderedDocs = useMemo(() => {
    return [...group.docs].sort((a, b) => {
      const aMatches =
        activeTab === "ALL" || matchesDocumentTab(a.status, activeTab) ? 0 : 1;
      const bMatches =
        activeTab === "ALL" || matchesDocumentTab(b.status, activeTab) ? 0 : 1;
      if (aMatches !== bMatches) return aMatches - bMatches;

      const priorityDiff =
        (STATUS_PRIORITY[a.status] ?? 5) - (STATUS_PRIORITY[b.status] ?? 5);
      if (priorityDiff !== 0) return priorityDiff;

      return a.docLabel.localeCompare(b.docLabel);
    });
  }, [group.docs, activeTab]);

  const { summary } = group;
  const percent = summary.total
    ? Math.round((summary.verified / summary.total) * 100)
    : 0;
  const attention = summary.clarification + summary.rejected;

  return (
    <div
      className="hr-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="hr-modal hr-candidate-docs-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hr-candidate-docs-title"
      >
        <div className="hr-modal-head">
          <div className="hr-modal-person">
            <span className="hr-modal-avatar">{getInitials(group.candidateName)}</span>
            <div>
              <h2 id="hr-candidate-docs-title">{group.candidateName}</h2>
              <p>
                {group.candidateId} · {group.candidatePosition}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="hr-modal-close"
            onClick={onClose}
            aria-label="Close candidate documents"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="hr-modal-status-row">
          <span className="hr-pill hr-pill-neutral">
            {group.candidateStatus} · {group.candidateStage}
          </span>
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
            <span className="hr-detail-value hr-break">{group.candidateEmail}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="building-2" size={14} />
              Client
            </span>
            <span className="hr-detail-value">
              {group.candidateClient} · {group.candidateHiringType}
            </span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="file-check-2" size={14} />
              Documents Verified
            </span>
            <span className="hr-detail-value">
              {summary.verified} of {summary.total} required documents
            </span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="triangle-alert" size={14} />
              Needs Attention
            </span>
            <span className="hr-detail-value">
              {attention === 0
                ? "None"
                : `${attention} document${attention === 1 ? "" : "s"} (${summary.clarification} clarification · ${summary.rejected} rejected)`}
            </span>
          </div>
        </div>

        <div className="hr-candidate-docs-head">
          <div>
            <h3>Documents ({summary.total})</h3>
            <p>
              {activeTab === "ALL"
                ? "Click a document to review or update its status."
                : "Showing all documents — matches for the selected tab are listed first."}
            </p>
          </div>
        </div>

        <div className="hr-candidate-docs-list">
          {orderedDocs.map((doc) => {
            const docStatus = getDocumentStatusDisplay(doc.status);
            const confidence = getAgentConfidenceDisplay(getDocumentAgentConfidence(doc));
            const highlighted =
              activeTab !== "ALL" && matchesDocumentTab(doc.status, activeTab);
            const actionLabel = doc.status === "VERIFIED" ? "View" : "Review";

            return (
              <button
                key={doc.id}
                type="button"
                className={`hr-candidate-doc-row${highlighted ? " is-highlighted" : ""}`}
                onClick={() => onSelectDocument(doc)}
              >
                <span className={`hr-doc-icon tone-${docStatus.tone}`}>
                  <Icon name="file-text" size={17} />
                </span>
                <span className="hr-candidate-doc-main">
                  <span className="hr-doc-name">{doc.docLabel}</span>
                  <span className="hr-doc-sub">
                    Version {doc.version} · {doc.isRequired ? "Required" : "Optional"} ·
                    Updated {formatShortDate(doc.updatedAt)}
                  </span>
                </span>
                <span className="hr-pill-stack">
                  <span className={`hr-pill hr-pill-${docStatus.tone}`}>
                    {docStatus.label}
                  </span>
                  <span
                    className={`hr-pill hr-pill-${confidence.tone}`}
                    title="AI agent confidence score"
                  >
                    {confidence.label}
                  </span>
                </span>
                <span className="hr-candidate-doc-action">
                  {actionLabel}
                  <Icon name="chevron-right" size={15} />
                </span>
              </button>
            );
          })}
        </div>

        <div className="hr-modal-foot">
          <p>
            <Icon name="info" size={14} />
            Click any document to mark received, verify, request clarification or
            reject.
          </p>
          <button type="button" className="hr-btn hr-btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
