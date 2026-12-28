"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "../../_components/Icon";
import { CandidateDocumentsModal } from "./CandidateDocumentsModal";
import { DocumentReviewModal } from "./DocumentReviewModal";
import {
  getAgentConfidenceDisplay,
  getDocumentStatusDisplay,
  isLowConfidenceDoc,
  matchesDocumentTab,
  summarizeDocuments,
} from "./utils";
import type {
  CandidateDocumentGroup,
  DocumentReviewTab,
  DocumentSummary,
  DocumentsResponse,
  ReviewDocument,
  TabId,
} from "./types";

interface DocumentReviewProps {
  search: string;
  onClearSearch: () => void;
  onChanged: () => void;
  onNavigate: (tab: TabId) => void;
}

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

function matchesCandidateGroup(group: CandidateDocumentGroup, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;

  const candidateText = [
    group.candidateName,
    group.candidateId,
    group.candidateEmail,
    group.candidatePosition,
    group.candidateClient,
    group.candidateHiringType,
    group.candidateStatus,
    group.candidateStage,
  ]
    .join(" ")
    .toLowerCase();
  if (candidateText.includes(needle)) return true;

  return group.docs.some((doc) =>
    [
      doc.docLabel,
      doc.docType,
      doc.status,
      getDocumentStatusDisplay(doc.status).label,
      doc.reviewedBy ?? "",
      doc.reviewNote ?? "",
      doc.agentConfidence !== null && doc.agentConfidence !== undefined
        ? getAgentConfidenceDisplay(doc.agentConfidence).label
        : "",
      doc.validation ? `${doc.validation.score} ${doc.validation.band}` : "",
      doc.validation?.summary ?? "",
      ...(doc.validation?.reasons ?? []),
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle),
  );
}

function urgencyRank(group: CandidateDocumentGroup): number {
  const attention = group.summary.clarification + group.summary.rejected;
  if (attention > 0) return 0;
  if (group.summary.inReview > 0) return 1;
  return 2;
}

function buildCandidateGroups(docs: ReviewDocument[]): CandidateDocumentGroup[] {
  const groups = new Map<string, CandidateDocumentGroup>();
  for (const doc of docs) {
    let group = groups.get(doc.candidateId);
    if (!group) {
      group = {
        candidateId: doc.candidateId,
        candidateName: doc.candidateName,
        candidateEmail: doc.candidateEmail,
        candidatePosition: doc.candidatePosition,
        candidateClient: doc.candidateClient,
        candidateHiringType: doc.candidateHiringType,
        candidateStatus: doc.candidateStatus,
        candidateStage: doc.candidateStage,
        docs: [],
        summary: ZERO_SUMMARY,
      };
      groups.set(doc.candidateId, group);
    }
    group.docs.push(doc);
  }

  return Array.from(groups.values())
    .map((group) => ({ ...group, summary: summarizeDocuments(group.docs) }))
    .sort((a, b) => {
      const rankDiff = urgencyRank(a) - urgencyRank(b);
      if (rankDiff !== 0) return rankDiff;
      return a.candidateName.localeCompare(b.candidateName);
    });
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
  const [activeTab, setActiveTab] = useState<DocumentReviewTab>("ALL");
  const [lowOnly, setLowOnly] = useState(false);
  const [selected, setSelected] = useState<ReviewDocument | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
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

  const candidateGroups = useMemo(() => buildCandidateGroups(docs), [docs]);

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
    // Candidate status/stage can change with a document action; refetch so every
    // document in the group carries the fresh candidate fields.
    void refresh();
  };

  const trimmedSearch = search.trim();
  const searchFilteredGroups = useMemo(
    () => candidateGroups.filter((group) => matchesCandidateGroup(group, search)),
    [candidateGroups, search],
  );
  const filteredGroups = useMemo(
    () =>
      searchFilteredGroups.filter(
        (group) =>
          (activeTab === "ALL" ||
            group.docs.some((doc) => matchesDocumentTab(doc.status, activeTab))) &&
          (!lowOnly || group.docs.some(isLowConfidenceDoc)),
      ),
    [searchFilteredGroups, activeTab, lowOnly],
  );

  const lowConfidenceCount = useMemo(
    () => docs.filter(isLowConfidenceDoc).length,
    [docs],
  );

  const selectedGroup = useMemo(
    () =>
      selectedCandidateId
        ? candidateGroups.find((group) => group.candidateId === selectedCandidateId) ?? null
        : null,
    [candidateGroups, selectedCandidateId],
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

  const tabs: { id: DocumentReviewTab; label: string; count: number }[] = [
    { id: "ALL", label: "All Documents", count: summary.total },
    { id: "IN_REVIEW", label: "In Review", count: summary.inReview },
    { id: "STAGED", label: "Awaiting Upload", count: summary.awaitingUpload },
    { id: "CLARIFY", label: "Clarification", count: summary.clarification },
    { id: "REJECTED", label: "Rejected", count: summary.rejected },
    { id: "VERIFIED", label: "Verified", count: summary.verified },
  ];

  const clearFilters = () => {
    setActiveTab("ALL");
    setLowOnly(false);
    onClearSearch();
  };

  const openCandidate = (candidateId: string) => {
    setSelectedCandidateId(candidateId);
  };

  const closeCandidateModal = () => {
    setSelectedCandidateId(null);
    setSelected(null);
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
              <div className="hr-tabs" role="tablist" aria-label="Filter candidates by document status">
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
              <div className="hr-docs-toolbar-meta">
                <button
                  type="button"
                  className={`hr-ai-filter${lowOnly ? " is-active" : ""}`}
                  aria-pressed={lowOnly}
                  onClick={() => setLowOnly((active) => !active)}
                  title="Show only candidates with a low-confidence document from the local validation agent"
                >
                  <Icon name="bot" size={14} />
                  Low confidence
                  <span className="hr-ai-filter-count">{lowConfidenceCount}</span>
                </button>
                <span className="hr-result-count">
                  Showing <strong>{filteredGroups.length}</strong> of{" "}
                  <strong>{candidateGroups.length}</strong> candidate
                  {candidateGroups.length === 1 ? "" : "s"}
                  {docs.length > 0 && (
                    <>
                      {" "}
                      · {docs.length} document{docs.length === 1 ? "" : "s"}
                    </>
                  )}
                </span>
              </div>
            </div>

            {filteredGroups.length === 0 ? (
              <div className="hr-empty">
                <span className="hr-empty-icon">
                  <Icon name={docs.length === 0 ? "file-text" : "search"} size={21} />
                </span>
                <strong>
                  {docs.length === 0
                    ? "No documents in the review queue yet"
                    : lowOnly && searchFilteredGroups.length > 0
                      ? "No low-confidence candidates in this view"
                      : "No candidates match your filters"}
                </strong>
                <p>
                  {docs.length === 0
                    ? "Create a candidate to generate their preboarding document checklist automatically."
                    : lowOnly && searchFilteredGroups.length > 0
                      ? "No documents in this status tab are rated Low confidence by the AI pre-check. Untick Low confidence to see every candidate again."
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
                      {["24%", "21%", "21%", "22%", "12%"].map((width, index) => (
                        <col key={index} style={{ width }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">Candidate</th>
                        <th scope="col">Role / Client</th>
                        <th scope="col">Document Progress</th>
                        <th scope="col">Status</th>
                        <th scope="col" aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {filteredGroups.map((group) => {
                        const { summary: groupSummary } = group;
                        const percent = groupSummary.total
                          ? Math.round((groupSummary.verified / groupSummary.total) * 100)
                          : 0;
                        const attention =
                          groupSummary.clarification + groupSummary.rejected;
                        const allVerified =
                          groupSummary.total > 0 &&
                          groupSummary.verified === groupSummary.total;
                        const lowConfidenceDocs = group.docs.filter(isLowConfidenceDoc).length;

                        return (
                          <tr key={group.candidateId}>
                            <td>
                              <button
                                type="button"
                                className="hr-cand-link"
                                onClick={() => openCandidate(group.candidateId)}
                                title={`View documents for ${group.candidateName}`}
                              >
                                {group.candidateName}
                              </button>
                              <div className="hr-cand-id">{group.candidateId}</div>
                            </td>
                            <td>
                              <div
                                className="hr-cell-strong"
                                title={group.candidatePosition}
                              >
                                {group.candidatePosition}
                              </div>
                              <div className="hr-cell-sub" title={group.candidateClient}>
                                {group.candidateClient} · {group.candidateHiringType}
                              </div>
                            </td>
                            <td>
                              <div className="hr-progress-cell">
                                <div className="hr-progress-track">
                                  <span style={{ width: `${percent}%` }} />
                                </div>
                                <span className="hr-progress-value">{percent}%</span>
                              </div>
                              <div className="hr-cell-sub">
                                {groupSummary.verified} of {groupSummary.total} verified
                              </div>
                            </td>
                            <td>
                              <div className="hr-pill-stack">
                                {groupSummary.inReview > 0 && (
                                  <span className="hr-pill hr-pill-progress">
                                    {groupSummary.inReview} in review
                                  </span>
                                )}
                                {groupSummary.awaitingUpload > 0 && (
                                  <span className="hr-pill hr-pill-neutral">
                                    {groupSummary.awaitingUpload} awaiting upload
                                  </span>
                                )}
                                {attention > 0 && (
                                  <span className="hr-pill hr-pill-pending">
                                    {attention} needs attention
                                  </span>
                                )}
                                {allVerified && (
                                  <span className="hr-pill hr-pill-approved">All verified</span>
                                )}
                                {lowConfidenceDocs > 0 && (
                                  <span
                                    className="hr-pill hr-pill-rejected"
                                    title="AI pre-check flagged low confidence — review these documents closely"
                                  >
                                    {lowConfidenceDocs} low confidence
                                  </span>
                                )}
                                {groupSummary.inReview === 0 &&
                                  groupSummary.awaitingUpload === 0 &&
                                  attention === 0 &&
                                  !allVerified && (
                                    <span className="hr-pill hr-pill-neutral">
                                      {groupSummary.verified} verified
                                    </span>
                                  )}
                              </div>
                            </td>
                            <td>
                              <div className="hr-row-actions">
                                <button
                                  type="button"
                                  className="hr-view-btn"
                                  onClick={() => openCandidate(group.candidateId)}
                                >
                                  View documents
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
                    Showing {filteredGroups.length} of {candidateGroups.length} candidate
                    {candidateGroups.length === 1 ? "" : "s"} · {docs.length} document
                    {docs.length === 1 ? "" : "s"}
                  </span>
                  <span className="hr-table-hint">
                    <Icon name="bot" size={13} />
                    AI confidence is advisory — open a candidate to review documents; HR/TA decides.
                  </span>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {selectedGroup && (
        <CandidateDocumentsModal
          key={selectedGroup.candidateId}
          group={selectedGroup}
          activeTab={activeTab}
          docModalOpen={selected !== null}
          onClose={closeCandidateModal}
          onSelectDocument={(doc) => setSelected(doc)}
        />
      )}

      {selected && (
        <DocumentReviewModal
          key={`${selected.id}-${selected.status}-${selected.updatedAt}-${selected.validation?.runId ?? "none"}`}
          doc={selected}
          onClose={() => setSelected(null)}
          onUpdated={handleUpdated}
        />
      )}
    </>
  );
}
