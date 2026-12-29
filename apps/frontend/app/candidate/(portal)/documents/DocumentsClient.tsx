"use client";

import { useCallback, useMemo, useState } from "react";
import { Icon, type IconName } from "../../../_components/Icon";
import { CandidateDocumentModal } from "../../_components/CandidateDocumentModal";
import { useCandidatePortal } from "../../_components/CandidateContext";
import type { ReviewDocument } from "../../../dashboard/_components/types";
import { formatShortDate } from "../../../dashboard/_components/utils";
import {
  canCandidateReupload,
  canCandidateUpload,
  getDocumentStatusForCandidate,
  sortDocumentsForCandidate,
} from "../../_components/utils";

type DocTab = "ALL" | "UPLOAD" | "REVIEW" | "ATTENTION" | "VERIFIED";

interface DocKpi {
  label: string;
  value: number;
  icon: IconName;
  tone: "ready" | "blue" | "purple" | "amber";
  delta: string;
}

export default function CandidateDocumentsPage() {
  const { candidate, documents, documentSummary, refresh, openChat } = useCandidatePortal();

  const [activeTab, setActiveTab] = useState<DocTab>("ALL");
  const [activeModal, setActiveModal] = useState<{
    doc: ReviewDocument;
    mode: "upload" | "view";
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const sortedDocuments = useMemo(() => sortDocumentsForCandidate(documents), [documents]);

  const attentionCount = documentSummary.clarification + documentSummary.rejected;
  const percent = (value: number) =>
    documentSummary.total ? Math.round((value / documentSummary.total) * 100) : 0;

  const kpis: DocKpi[] = [
    {
      label: "Verified Documents",
      value: documentSummary.verified,
      icon: "circle-check",
      tone: "ready",
      delta: `${percent(documentSummary.verified)}% of required documents`,
    },
    {
      label: "Under Review",
      value: documentSummary.inReview,
      icon: "file-search",
      tone: "blue",
      delta: `${percent(documentSummary.inReview)}% of required documents`,
    },
    {
      label: "Upload Pending",
      value: documentSummary.awaitingUpload,
      icon: "cloud-upload",
      tone: "purple",
      delta: `${percent(documentSummary.awaitingUpload)}% of required documents`,
    },
    {
      label: "Needs Attention",
      value: attentionCount,
      icon: "triangle-alert",
      tone: "amber",
      delta: `${documentSummary.clarification} clarification · ${documentSummary.rejected} re-upload`,
    },
  ];

  const tabs: { id: DocTab; label: string; count: number }[] = [
    { id: "ALL", label: "All Documents", count: documentSummary.total },
    { id: "UPLOAD", label: "Upload Pending", count: documentSummary.awaitingUpload },
    { id: "REVIEW", label: "Under Review", count: documentSummary.inReview },
    { id: "ATTENTION", label: "Action Needed", count: attentionCount },
    { id: "VERIFIED", label: "Verified", count: documentSummary.verified },
  ];

  const filtered = useMemo(
    () =>
      sortedDocuments.filter((doc) => {
        if (activeTab === "UPLOAD") return doc.status === "STAGED";
        if (activeTab === "REVIEW") return doc.status === "REVIEW" || doc.status === "VALIDATING";
        if (activeTab === "ATTENTION") return doc.status === "CLARIFY" || doc.status === "REJECTED";
        if (activeTab === "VERIFIED") return doc.status === "VERIFIED";
        return true;
      }),
    [sortedDocuments, activeTab],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  const handleSubmitted = (message: string) => {
    setActiveModal(null);
    setNotice(message);
    setActiveTab("ALL");
    void refresh();
  };

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">My Documents</h1>
          <p className="hr-page-sub">
            Upload the documents required for your preboarding and track HR verification.
          </p>
        </div>
        <div className="hr-head-actions">
          <button
            type="button"
            className="hr-btn hr-btn-ghost"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
          >
            <Icon name="refresh-cw" size={16} className={refreshing ? "hr-spin" : undefined} />
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
          <button type="button" className="hr-btn hr-btn-ghost" onClick={openChat}>
            <Icon name="bot" size={16} />
            Ask AI Assistant
          </button>
        </div>
      </div>

      {notice && (
        <div className="hr-banner hr-banner-success" role="status">
          <Icon name="circle-check" size={18} />
          <span>{notice}</span>
          <button
            type="button"
            className="hr-banner-close"
            onClick={() => setNotice("")}
            aria-label="Dismiss message"
          >
            <Icon name="x" size={15} />
          </button>
        </div>
      )}

      <div className="hr-kpi-grid">
        {kpis.map((kpi) => (
          <article key={kpi.label} className={`hr-kpi hr-kpi-${kpi.tone}`}>
            <span className="hr-kpi-icon">
              <Icon
                name={kpi.icon}
                size={23}
                strokeWidth={kpi.tone === "ready" ? 2.5 : 2.05}
              />
            </span>
            <div className="hr-kpi-main">
              <p className="hr-kpi-label">{kpi.label}</p>
              <div className="hr-kpi-value-row">
                <strong className="hr-kpi-value">{kpi.value.toLocaleString()}</strong>
                <span className="hr-kpi-delta">
                  <i className="hr-delta-dot" aria-hidden="true" />
                  {kpi.delta}
                </span>
              </div>
            </div>
          </article>
        ))}
      </div>

      <section className="hr-card hr-docs-card" aria-label="My documents">
        <div className="hr-tabs-bar">
          <div className="hr-tabs" role="tablist" aria-label="Filter documents by status">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`hr-tab${activeTab === tab.id ? " is-active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
                <span className="hr-tab-count">{tab.count}</span>
              </button>
            ))}
          </div>
          <span className="hr-result-count">
            Showing <strong>{filtered.length}</strong> of <strong>{documents.length}</strong>{" "}
            document{documents.length === 1 ? "" : "s"}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="hr-empty">
            <span className="hr-empty-icon">
              <Icon name={documents.length === 0 ? "file-text" : "search"} size={21} />
            </span>
            <strong>
              {documents.length === 0
                ? "No documents assigned yet"
                : "No documents in this status"}
            </strong>
            <p>
              {documents.length === 0
                ? "Your HR/TA team will add the required document checklist here after your profile is created."
                : "Try another status tab to see the rest of your document checklist."}
            </p>
            {documents.length > 0 && (
              <button
                type="button"
                className="hr-btn hr-btn-ghost hr-btn-sm"
                onClick={() => setActiveTab("ALL")}
              >
                Show all documents
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="cp-doc-grid">
              {filtered.map((doc) => {
                const status = getDocumentStatusForCandidate(doc.status);
                const canUpload = canCandidateUpload(doc);
                const canReupload = canCandidateReupload(doc);
                const canView = doc.status !== "STAGED" && Boolean(doc.fileName);
                return (
                  <article key={doc.id} className="cp-doc-card">
                    <div className="cp-doc-card-head">
                      <span className={`hr-doc-icon tone-${status.tone}`}>
                        <Icon name="file-text" size={18} />
                      </span>
                      <div className="cp-doc-info">
                        <h3 className="cp-doc-name">{doc.docLabel}</h3>
                        <p className="cp-doc-meta">
                          Required document · Version {doc.version}
                        </p>
                      </div>
                      <span className={`hr-pill hr-pill-${status.tone}`}>{status.label}</span>
                    </div>

                    <p className="cp-doc-hint">{status.hint}</p>

                    {doc.reviewNote && (doc.status === "CLARIFY" || doc.status === "REJECTED") && (
                      <div className="cp-doc-note" role="note">
                        <Icon name="info" size={15} />
                        <span>
                          <strong>HR/TA note:</strong> {doc.reviewNote}
                        </span>
                      </div>
                    )}

                    {doc.fileName && (
                      <div className="cp-doc-file">
                        <Icon name="file-text" size={14} />
                        <span>{doc.fileName}</span>
                        {doc.uploadedAt && <small>{formatShortDate(doc.uploadedAt)}</small>}
                      </div>
                    )}

                    <div className="cp-doc-card-foot">
                      <span className="cp-doc-updated">
                        {doc.updatedAt ? `Updated ${formatShortDate(doc.updatedAt)}` : ""}
                      </span>
                      <div className="cp-doc-card-actions">
                        {canView && (
                          <button
                            type="button"
                            className="hr-btn hr-btn-ghost hr-btn-sm"
                            onClick={() => setActiveModal({ doc, mode: "view" })}
                          >
                            <Icon name="eye" size={14} />
                            View
                          </button>
                        )}
                        {(canUpload || canReupload) && (
                          <button
                            type="button"
                            className="hr-btn hr-btn-primary hr-btn-sm"
                            onClick={() => setActiveModal({ doc, mode: "upload" })}
                          >
                            <Icon name="upload" size={14} />
                            {doc.status === "STAGED" ? "Upload" : "Re-upload"}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="hr-table-footer">
              <span>
                Showing {filtered.length} of {documents.length} required document
                {documents.length === 1 ? "" : "s"} · {candidate.id}
              </span>
              <span className="hr-table-hint">
                <Icon name="info" size={13} />
                Submitted documents move to Under Review for HR/TA verification.
              </span>
            </div>
          </>
        )}
      </section>

      {activeModal && (
        <CandidateDocumentModal
          key={`${activeModal.doc.id}-${activeModal.doc.status}-${activeModal.mode}`}
          doc={activeModal.doc}
          mode={activeModal.mode}
          onClose={() => setActiveModal(null)}
          onSubmitted={handleSubmitted}
        />
      )}
    </>
  );
}
