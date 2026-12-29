"use client";

import { useEffect, useState } from "react";
import { Icon } from "../../_components/Icon";
import type { ReviewDocument } from "../../dashboard/_components/types";
import { formatDateTime, formatShortDate } from "../../dashboard/_components/utils";
import { useCandidatePortal } from "./CandidateContext";
import { getDocumentStatusForCandidate } from "./utils";

interface CandidateDocumentModalProps {
  doc: ReviewDocument;
  mode: "upload" | "view";
  onClose: () => void;
  onSubmitted: (message: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getPreviewKind(name: string, type?: string): "image" | "pdf" | null {
  const lowerName = name.toLowerCase();
  const lowerType = (type || "").toLowerCase();
  if (lowerType === "application/pdf" || lowerName.endsWith(".pdf")) return "pdf";
  if (lowerType.startsWith("image/") || /\.(png|jpe?g)$/.test(lowerName)) return "image";
  return null;
}

export function CandidateDocumentModal({
  doc,
  mode,
  onClose,
  onSubmitted,
}: CandidateDocumentModalProps) {
  const { candidate } = useCandidatePortal();
  const [modalMode, setModalMode] = useState<"upload" | "view">(mode);
  const [file, setFile] = useState<File | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [selectedPreviewError, setSelectedPreviewError] = useState(false);
  const [storedPreviewError, setStoredPreviewError] = useState(false);

  const status = getDocumentStatusForCandidate(doc.status);
  const isResubmission = doc.status !== "STAGED";
  const storedPreviewKind = doc.fileName ? getPreviewKind(doc.fileName) : null;
  const storedPreviewUrl = `/api/documents/${encodeURIComponent(doc.id)}/file`;
  const selectedPreviewKind = file ? getPreviewKind(file.name, file.type) : null;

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

  useEffect(() => {
    if (!objectUrl) return;
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  const handleFileChange = (selected: File | null) => {
    setFile(selected);
    setObjectUrl(selected ? URL.createObjectURL(selected) : null);
    setSelectedPreviewError(false);
    if (error) setError("");
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) {
      setError("Choose a file before submitting this document.");
      return;
    }
    if (file.size === 0) {
      setError("The selected file is empty. Choose another file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("File is too large. Maximum size is 10 MB.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", file, file.name);
      formData.append("note", note.trim());
      formData.append("actor", candidate.name);
      const response = await fetch(`/api/documents/${encodeURIComponent(doc.id)}/submit`, {
        method: "POST",
        body: formData,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || `Could not submit the document (HTTP ${response.status}).`);
        return;
      }
      onSubmitted(`${doc.docLabel} submitted for HR review.`);
    } catch {
      setError("Could not reach the backend API. Make sure the backend is running on port 7071.");
    } finally {
      setSubmitting(false);
    }
  };

  const openUploadMode = () => {
    setError("");
    setModalMode("upload");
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
        aria-labelledby="cp-doc-modal-title"
      >
        <div className="hr-modal-head">
          <div className="hr-modal-person">
            <span className={`hr-modal-avatar hr-doc-modal-avatar tone-${status.tone}`}>
              <Icon name="file-text" size={21} />
            </span>
            <div>
              <h2 id="cp-doc-modal-title">
                {modalMode === "upload"
                  ? `${isResubmission ? "Re-upload" : "Upload"} ${doc.docLabel}`
                  : doc.docLabel}
              </h2>
              <p>
                {candidate.name} · {candidate.id} · v{doc.version}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="hr-modal-close"
            onClick={onClose}
            aria-label="Close document window"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="hr-modal-status-row">
          <span className={`hr-pill hr-pill-${status.tone}`}>{status.label}</span>
          <span className="hr-modal-status-meta">
            {doc.fileName
              ? `Last file: ${doc.fileName}`
              : `Updated ${formatShortDate(doc.updatedAt)}`}
          </span>
        </div>

        {doc.reviewNote && (doc.status === "CLARIFY" || doc.status === "REJECTED") && (
          <div className="hr-note-callout" role="note">
            <Icon name="info" size={16} />
            <div>
              <strong>HR/TA note</strong>
              <p>{doc.reviewNote}</p>
            </div>
          </div>
        )}

        {modalMode === "view" ? (
          <>
            {storedPreviewKind && (
              <section className="hr-doc-preview" aria-label="Uploaded document preview">
                <div className="hr-doc-preview-head">
                  <span>
                    <Icon name="file-text" size={15} />
                    Document Preview
                  </span>
                  {!storedPreviewError && (
                    <a
                      className="hr-doc-preview-open"
                      href={storedPreviewUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in new tab
                      <Icon name="arrow-up-right" size={14} />
                    </a>
                  )}
                </div>
                {storedPreviewError ? (
                  <p className="cp-preview-fallback">
                    <Icon name="info" size={15} />
                    Preview isn’t available for this earlier upload. Re-upload a new copy to
                    enable preview.
                  </p>
                ) : storedPreviewKind === "image" ? (
                  <a
                    className="hr-doc-preview-media"
                    href={storedPreviewUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="Open full image in a new tab"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={storedPreviewUrl}
                      alt={`Uploaded ${doc.docLabel} preview`}
                      loading="eager"
                      onError={() => setStoredPreviewError(true)}
                    />
                  </a>
                ) : (
                  <iframe
                    className="hr-doc-preview-frame"
                    src={storedPreviewUrl}
                    title={`Uploaded ${doc.docLabel} preview`}
                  />
                )}
              </section>
            )}

            <div className="hr-modal-grid">
              <div className="hr-detail">
                <span className="hr-detail-label">
                  <Icon name="file-text" size={14} />
                  Document
                </span>
                <span className="hr-detail-value">{doc.docLabel}</span>
              </div>
              <div className="hr-detail">
                <span className="hr-detail-label">
                  <Icon name="layers" size={14} />
                  Version
                </span>
                <span className="hr-detail-value">Version {doc.version}</span>
              </div>
              <div className="hr-detail">
                <span className="hr-detail-label">
                  <Icon name="upload" size={14} />
                  Submitted file
                </span>
                <span className="hr-detail-value hr-break">{doc.fileName || "—"}</span>
              </div>
              <div className="hr-detail">
                <span className="hr-detail-label">
                  <Icon name="clock-3" size={14} />
                  Submitted on
                </span>
                <span className="hr-detail-value">
                  {doc.uploadedAt ? formatDateTime(doc.uploadedAt) : formatShortDate(doc.updatedAt)}
                </span>
              </div>
              <div className="hr-detail">
                <span className="hr-detail-label">
                  <Icon name="user-check" size={14} />
                  Reviewed by
                </span>
                <span className="hr-detail-value">{doc.reviewedBy || "Pending HR review"}</span>
              </div>
              <div className="hr-detail">
                <span className="hr-detail-label">
                  <Icon name="calendar-days" size={14} />
                  Last update
                </span>
                <span className="hr-detail-value">
                  {doc.reviewedAt ? formatDateTime(doc.reviewedAt) : formatShortDate(doc.updatedAt)}
                </span>
              </div>
            </div>
            {doc.candidateNote && (
              <div className="hr-note-callout cp-upload-note" role="note">
                <Icon name="message-square" size={16} />
                <div>
                  <strong>Your note to HR</strong>
                  <p>{doc.candidateNote}</p>
                </div>
              </div>
            )}
            <div className="hr-modal-foot hr-doc-modal-foot">
              <button type="button" className="hr-btn hr-btn-ghost" onClick={onClose}>
                Close
              </button>
              <div className="hr-modal-actions">
                <button
                  type="button"
                  className="hr-btn hr-btn-primary hr-btn-sm"
                  onClick={openUploadMode}
                >
                  <Icon name="upload" size={15} />
                  Re-upload New Version
                </button>
              </div>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            {isResubmission && (
              <div className="hr-note-callout cp-upload-note" role="note">
                <Icon name="info" size={16} />
                <div>
                  <strong>Re-uploading a new version</strong>
                  <p>
                    {doc.status === "VERIFIED"
                      ? "Submitting a new file replaces the verified copy and sends this document back to HR for review."
                      : "Submitting a new file replaces the current upload and sends the latest version to HR for review."}
                  </p>
                </div>
              </div>
            )}

            <div className="cp-file-field">
              <label className="hr-label" htmlFor="candidate-document-file">
                Upload file <span className="hr-req">*</span>
              </label>
              <label className="cp-file-drop" htmlFor="candidate-document-file">
                <input
                  id="candidate-document-file"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
                />
                <span className="cp-file-drop-icon">
                  <Icon name="upload" size={20} />
                </span>
                {file ? (
                  <span className="cp-file-chosen">
                    <strong>{file.name}</strong>
                    <small>{formatBytes(file.size)} · click to choose a different file</small>
                  </span>
                ) : (
                  <span className="cp-file-chosen">
                    <strong>Choose a file to upload</strong>
                    <small>PDF, JPG or PNG · up to 10 MB</small>
                  </span>
                )}
              </label>
              <p className="cp-file-hint">
                <Icon name="info" size={14} />
                Your file is uploaded securely and pre-checked automatically for readability and
                matching details. HR/TA makes the final verification decision.
              </p>
            </div>

            {file && objectUrl && selectedPreviewKind && (
              <section className="hr-doc-preview cp-file-preview" aria-label="Selected file preview">
                <div className="hr-doc-preview-head">
                  <span>
                    <Icon name="file-text" size={15} />
                    Selected File Preview
                  </span>
                  {!selectedPreviewError && (
                    <a
                      className="hr-doc-preview-open"
                      href={objectUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in new tab
                      <Icon name="arrow-up-right" size={14} />
                    </a>
                  )}
                </div>
                {selectedPreviewError ? (
                  <p className="cp-preview-fallback">
                    <Icon name="info" size={15} />
                    Preview isn’t available for this file. Check the filename and try another copy.
                  </p>
                ) : selectedPreviewKind === "image" ? (
                  <a
                    className="hr-doc-preview-media"
                    href={objectUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="Open full image in a new tab"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={objectUrl}
                      alt="Selected file preview"
                      onError={() => setSelectedPreviewError(true)}
                    />
                  </a>
                ) : (
                  <iframe
                    className="hr-doc-preview-frame"
                    src={objectUrl}
                    title="Selected file preview"
                  />
                )}
              </section>
            )}

            <div className="hr-field hr-doc-note-field">
              <label className="hr-label" htmlFor="candidate-document-note">
                Note for HR/TA <span className="cp-optional">(optional)</span>
              </label>
              <textarea
                id="candidate-document-note"
                className="hr-textarea"
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Add any context that helps HR verify this document…"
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
                Cancel
              </button>
              <div className="hr-modal-actions">
                <button
                  type="submit"
                  className="hr-btn hr-btn-primary hr-btn-sm"
                  disabled={!file || submitting}
                >
                  {submitting ? (
                    <>
                      <span className="hr-spinner hr-spinner-sm" />
                      Submitting…
                    </>
                  ) : (
                    <>
                      <Icon name="check" size={15} />
                      Submit for Review
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
