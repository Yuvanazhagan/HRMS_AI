"use client";

import { useEffect } from "react";
import { Icon } from "../../_components/Icon";
import {
  formatDate,
  getCandidateProgress,
  getInitials,
  getStatusDisplay,
} from "./utils";
import type { Candidate } from "./types";

interface CandidateModalProps {
  candidate: Candidate | null;
  onClose: () => void;
}

export function CandidateModal({ candidate, onClose }: CandidateModalProps) {
  useEffect(() => {
    if (!candidate) return;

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
  }, [candidate, onClose]);

  if (!candidate) return null;

  const status = getStatusDisplay(candidate.status);
  const progress = getCandidateProgress(candidate);

  return (
    <div
      className="hr-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="hr-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hr-candidate-modal-title"
      >
        <div className="hr-modal-head">
          <div className="hr-modal-person">
            <span className="hr-modal-avatar">{getInitials(candidate.name)}</span>
            <div>
              <h2 id="hr-candidate-modal-title">{candidate.name}</h2>
              <p>{candidate.id}</p>
            </div>
          </div>
          <button
            type="button"
            className="hr-modal-close"
            onClick={onClose}
            aria-label="Close candidate details"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="hr-modal-status-row">
          <span className={`hr-pill hr-pill-${status.tone}`}>{status.label}</span>
          <div className="hr-modal-progress">
            <div className="hr-progress-track">
              <span style={{ width: `${progress}%` }} />
            </div>
            <strong>{progress}%</strong>
          </div>
        </div>

        <div className="hr-modal-grid">
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="mail" size={14} />
              Email
            </span>
            <span className="hr-detail-value hr-break">{candidate.email}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="phone" size={14} />
              Mobile
            </span>
            <span className="hr-detail-value">{candidate.mobile}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="building-2" size={14} />
              Client
            </span>
            <span className="hr-detail-value">{candidate.client}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="user-check" size={14} />
              Hiring Type
            </span>
            <span className="hr-detail-value">{candidate.hiringType}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="briefcase-business" size={14} />
              Position
            </span>
            <span className="hr-detail-value hr-break">{candidate.position}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="layers" size={14} />
              Current Stage
            </span>
            <span className="hr-detail-value">{candidate.stage}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="calendar-days" size={14} />
              Created Date
            </span>
            <span className="hr-detail-value">{formatDate(candidate)}</span>
          </div>
          <div className="hr-detail">
            <span className="hr-detail-label">
              <Icon name="clock-3" size={14} />
              Last Updated
            </span>
            <span className="hr-detail-value">
              {candidate.updatedAt
                ? new Date(candidate.updatedAt).toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })
                : formatDate(candidate)}
            </span>
          </div>
        </div>

        <div className="hr-modal-foot">
          <p>
            <Icon name="info" size={14} />
            Preboarding steps will update here as the candidate progresses.
          </p>
          <button type="button" className="hr-btn hr-btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
