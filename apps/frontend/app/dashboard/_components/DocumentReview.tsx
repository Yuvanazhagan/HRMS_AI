"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "../../_components/Icon";
import { DocumentReviewModal } from "./DocumentReviewModal";
import {
  formatShortDate,
  getDocumentStatusDisplay,
  summarizeDocuments,
} from "./utils";
import type {
  DocumentsResponse,
  DocumentSummary,
  ReviewDocument,
  TabId,
} from "./types";

interface DocumentReviewProps {
  search: string;
  onClearSearch: () => void;
  onChanged: () => void;
  onNavigate: (tab: TabId) => void;
}

type DocTab = "ALL" | "IN_REVIEW" | "STAGED" | "CLARIFY" | "REJECTED" | "VERIFIED";

interface DocKpi {
  label: string;
  value: number;
  icon: IconName;
  tone: "ready" | "blue" | "purple" | "amber";
  delta: string;
}

const ZERO_SUMMARY: DocumentSummary = {
  total: 0,
  verified: 0,
  inReview: 0,
  awaitingUpload: 0,
  clarification: 0,
  rejected: 0,
};

async function fetchDocuments(): Promise<DocumentsResponse> {
  const response = await fetch("/api/documents", { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  if (!data || !Array.isArray(data.items)) {
    throw new Error("Unexpected response from the server.");
  }
  return { items: data.items as ReviewDocument[], summary: data.summary as DocumentSummary };
}

function loadErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";
  return `Could not load documents: ${message}`;
}

function matchesDocument(doc: ReviewDocument, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [
    doc.docLabel,
    doc.docType,
    doc.candidateName,
    doc.candidateId,
    doc.candidateEmail,
    doc.candidatePosition,
    doc.candidateClient,
    doc.candidateHiringType,
    doc.status,
    getDocumentStatusDisplay(doc.status).label,
    doc.reviewedBy ?? "",
    doc.reviewNote ?? "",
  ]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

function matchesTab(doc: ReviewDocument, tab: DocTab): boolean {
  switch (tab) {
    case "IN_REVIEW":
      return doc.status === "REVIEW" || doc.status === "VALIDATING";
    case "STAGED":
      return doc.status === "STAGED";
    case "CLARIFY":
      return doc.status === "CLARIFY";
    case "REJECTED":
      return doc.status === "REJECTED";
    case "VERIFIED":
      return doc.status === "VERIFIED";
    default:
      return true;
  }
}

export function DocumentReview({
  search,
  onClearSearch,
  onChanged,
  onNavigate,
}: DocumentReviewProps) {
  const [docs, setDocs] = useState<ReviewDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DocTab>("ALL");
  const [selected, setSelected] = useState<ReviewDocument | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;

    fetchDocuments()
      .then((data) => {
        if (cancelled) return;
        setDocs(data.items);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(loadErrorMessage(error));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const summary = useMemo(() => {
    if (docs.length === 0) return ZERO_SUMMARY;
    return summarizeDocuments(docs);
  }, [docs]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const data = await fetchDocuments();
      setDocs(data.items);
      onChanged();
    } catch (error) {
      setLoadError(loadErrorMessage(error));
    } finally {
      setRefreshing(false);
    }
  }, [onChanged]);

  const handleUpdated = (updated: ReviewDocument, message: string) => {
    setDocs((previous) => previous.map((doc) => (doc.id === updated.id ? updated : doc)));
    setSelected(updated);
    setNotice(message);
    onChanged();
  };

  const trimmedSearch = search.trim();
  const searchFiltered = useMemo(
    () => docs.filter((doc) => matchesDocument(doc, search)),
    [docs, search],
  );
  const filtered = useMemo(
    () => searchFiltered.filter((doc) => matchesTab(doc, activeTab)),
    [searchFiltered, activeTab],
  );

  const uniqueCandidates = useMemo(
    () => new Set(docs.map((doc) => doc.candidateId)).size,
    [docs],
  );

  const percentOfTotal = (value: number) =>
    summary.total ? Math.round((value / summary.total) * 100) : 0;

  const kpis: DocKpi[] = [
    {
      label: "Verified Documents",
      value: summary.verified,
      icon: "circle-check",
      tone: "ready",
      delta: `${percentOfTotal(summary.verified)}% of ${summary.total} required docs`,
    },
    {
      label: "In Review",
      value: summary.inReview,
      icon: "file-search",
      tone: "blue",
      delta: `${percentOfTotal(summary.inReview)}% of all documents`,
    },
    {
      label: "Awaiting Upload",
      value: summary.awaitingUpload,
      icon: "cloud-upload",
      tone: "purple",
      delta: `${percentOfTotal(summary.awaitingUpload)}% of all documents`,
    },
    {
      label: "Needs Attention",
      value: summary.clarification + summary.rejected,
      icon: "triangle-alert",
      tone: "amber",
      delta: `${summary.clarification} clarification · ${summary.rejected} rejected`,
    },
  ];

  const tabs: { id: DocTab; label: string; count: number }[] = [
    { id: "ALL", label: "All Documents", count: summary.total },
    { id: "IN_REVIEW", label: "In Review", count: summary.inReview },
    { id: "STAGED", label: "Awaiting Upload", count: summary.awaitingUpload },
    { id: "CLARIFY", label: "Clarification", count: summary.clarification },
    { id: "REJECTED", label: "Rejected", count: summary.rejected },
    { id: "VERIFIED", label: "Verified", count: summary.verified },
  ];

  const clearFilters = () => {
    setActiveTab("ALL");
    onClearSearch();
  };

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">Document Review</h1>
          <p className="hr-page-sub">
            Verify candidate documents, request clarifications and keep preboarding moving.
          </p>
        </div>
        <button
          type="button"
          className="hr-btn hr-btn-ghost"
          onClick={() => void refresh()}
          disabled={refreshing || loading}
        >
          <Icon
            name="refresh-cw"
            size={16}
            className={refreshing ? "hr-spin" : undefined}
          />
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {loadError && (
        <div className="hr-banner hr-banner-error" role="alert">
          <Icon name="circle-alert" size={18} />
          <span>{loadError}</span>
          <button
            type="button"
            className="hr-btn hr-btn-ghost hr-btn-sm"
            onClick={() => void refresh()}
          >
            <Icon name="refresh-cw" size={14} />
            Retry
          </button>
        </div>
      )}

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

      {loading ? (
        <div className="hr-card hr-loading-panel" role="status" aria-live="polite">
          <span className="hr-spinner" />
          <div>
            <strong>Loading document review queue…</strong>
            <p>Fetching required documents and their latest review status.</p>
          </div>
        </div>
      ) : (
        <>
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

          <section className="hr-card hr-docs-card" aria-label="Document review queue">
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
                Showing <strong>{filtered.length}</strong> of <strong>{docs.length}</strong>{" "}
                document{docs.length === 1 ? "" : "s"}
                {docs.length > 0 && (
                  <>
                    {" "}
                    · {uniqueCandidates} candidate{uniqueCandidates === 1 ? "" : "s"}
                  </>
                )}
              </span>
            </div>

            {filtered.length === 0 ? (
              <div className="hr-empty">
                <span className="hr-empty-icon">
                  <Icon name={docs.length === 0 ? "file-text" : "search"} size={21} />
                </span>
                <strong>
                  {docs.length === 0
                    ? "No documents in the review queue yet"
                    : "No documents match your filters"}
                </strong>
                <p>
                  {docs.length === 0
                    ? "Create a candidate to generate their preboarding document checklist automatically."
                    : trimmedSearch
                      ? `Nothing matched “${trimmedSearch}” in this tab. Try another status or clear the search.`
                      : "Try another status tab to see the rest of the review queue."}
                </p>
                {docs.length === 0 ? (
                  <button
                    type="button"
                    className="hr-btn hr-btn-primary hr-btn-sm"
                    onClick={() => onNavigate("pipeline")}
                  >
                    <Icon name="users-round" size={15} />
                    Open Candidates
                  </button>
                ) : (
                  <button
                    type="button"
                    className="hr-btn hr-btn-ghost hr-btn-sm"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="hr-table-scroll">
                  <table className="hr-table hr-table-docs">
                    <colgroup>
                      {["22%", "21%", "16%", "13%", "14%", "14%"].map((width, index) => (
                        <col key={index} style={{ width }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">Document</th>
                        <th scope="col">Candidate</th>
                        <th scope="col">Role / Client</th>
                        <th scope="col">Status</th>
                        <th scope="col">Last Updated</th>
                        <th scope="col" aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((doc) => {
                        const docStatus = getDocumentStatusDisplay(doc.status);
                        const actionLabel = doc.status === "VERIFIED" ? "View" : "Review";
                        return (
                          <tr key={doc.id}>
                            <td>
                              <div className="hr-doc-cell">
                                <span className={`hr-doc-icon tone-${docStatus.tone}`}>
                                  <Icon name="file-text" size={17} />
                                </span>
                                <div className="hr-doc-info">
                                  <div className="hr-doc-name" title={doc.docLabel}>
                                    {doc.docLabel}
                                  </div>
                                  <div className="hr-doc-sub">
                                    Version {doc.version} ·{" "}
                                    {doc.docType === "aadhaar" ? "Front & back" : "Required"}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="hr-cand-name" title={doc.candidateName}>
                                {doc.candidateName}
                              </div>
                              <div className="hr-cand-id">{doc.candidateId}</div>
                            </td>
                            <td>
                              <div className="hr-cell-strong" title={doc.candidatePosition}>
                                {doc.candidatePosition}
                              </div>
                              <div className="hr-cell-sub" title={doc.candidateClient}>
                                {doc.candidateClient} · {doc.candidateHiringType}
                              </div>
                            </td>
                            <td>
                              <span className={`hr-pill hr-pill-${docStatus.tone}`}>
                                {docStatus.label}
                              </span>
                            </td>
                            <td>
                              <div className="hr-cell-strong hr-nowrap">
                                {formatShortDate(doc.updatedAt)}
                              </div>
                              <div className="hr-cell-sub">
                                {doc.reviewedBy
                                  ? doc.reviewedBy
                                  : doc.status === "STAGED"
                                    ? "Not uploaded yet"
                                    : "Awaiting review"}
                              </div>
                            </td>
                            <td>
                              <div className="hr-row-actions">
                                <button
                                  type="button"
                                  className="hr-view-btn"
                                  onClick={() => setSelected(doc)}
                                >
                                  {actionLabel}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="hr-table-footer">
                  <span>
                    Showing {filtered.length} of {docs.length} document
                    {docs.length === 1 ? "" : "s"}
                  </span>
                  <span className="hr-table-hint">
                    <Icon name="file-search" size={13} />
                    Open Review to mark received, verify, request clarification or reject.
                  </span>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {selected && (
        <DocumentReviewModal
          key={`${selected.id}-${selected.status}-${selected.updatedAt}`}
          doc={selected}
          onClose={() => setSelected(null)}
          onUpdated={handleUpdated}
        />
      )}
    </>
  );
}
