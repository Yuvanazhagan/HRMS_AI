"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "../../_components/Icon";
import { ApprovalDecisionModal } from "./ApprovalDecisionModal";
import {
  formatDateTime,
  formatShortDate,
  getApprovalStatusDisplay,
  summarizeApprovals,
} from "./utils";
import type {
  ApprovalActionResponse,
  ApprovalItem,
  ApprovalsResponse,
  TabId,
} from "./types";

interface ApprovalsProps {
  search: string;
  onClearSearch: () => void;
  onChanged: () => void;
  onNavigate: (tab: TabId) => void;
}

type ApprovalTab = "ALL" | "PENDING" | "APPROVED" | "REJECTED" | "RETURNED";

interface ApprovalKpi {
  label: string;
  value: number;
  icon: IconName;
  tone: "purple" | "ready" | "rose" | "amber";
  delta: string;
}

async function fetchApprovals(): Promise<ApprovalsResponse> {
  const response = await fetch("/api/approvals", { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  if (!data || !Array.isArray(data.items)) {
    throw new Error("Unexpected response from the server.");
  }
  return { items: data.items as ApprovalItem[], summary: data.summary };
}

function loadErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";
  return `Could not load approvals: ${message}`;
}

function matchesApproval(approval: ApprovalItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [
    approval.candidateName,
    approval.candidateId,
    approval.candidateEmail,
    approval.candidatePosition,
    approval.candidateClient,
    approval.candidateHiringType,
    approval.levelName,
    approval.ownerRole,
    approval.ruleReason,
    approval.status,
    getApprovalStatusDisplay(approval.status).label,
    approval.comment ?? "",
    approval.decidedBy ?? "",
  ]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

export function Approvals({ search, onClearSearch, onChanged, onNavigate }: ApprovalsProps) {
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ApprovalTab>("ALL");
  const [selected, setSelected] = useState<ApprovalItem | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;

    fetchApprovals()
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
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

  const summary = useMemo(() => summarizeApprovals(items), [items]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const data = await fetchApprovals();
      setItems(data.items);
      onChanged();
    } catch (error) {
      setLoadError(loadErrorMessage(error));
    } finally {
      setRefreshing(false);
    }
  }, [onChanged]);

  const handleUpdated = (result: ApprovalActionResponse, message: string) => {
    const rank: Record<string, number> = { PENDING: 0, RETURNED: 1, REJECTED: 2 };
    setItems((previous) => {
      let next = previous.map((item) =>
        item.id === result.approval.id ? result.approval : item,
      );
      if (
        result.nextApproval &&
        !next.some((item) => item.id === result.nextApproval?.id)
      ) {
        next = [...next, result.nextApproval];
      }
      return [...next].sort((a, b) => {
        const byStatus = (rank[a.status] ?? 3) - (rank[b.status] ?? 3);
        if (byStatus !== 0) return byStatus;
        return new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime();
      });
    });
    setSelected(null);
    setNotice(message);
    onChanged();
  };

  const trimmedSearch = search.trim();
  const searchFiltered = useMemo(
    () => items.filter((item) => matchesApproval(item, search)),
    [items, search],
  );
  const filtered = useMemo(
    () =>
      searchFiltered.filter(
        (item) => activeTab === "ALL" || item.status === activeTab,
      ),
    [searchFiltered, activeTab],
  );

  const percentOfTotal = (value: number) =>
    summary.total ? Math.round((value / summary.total) * 100) : 0;

  const kpis: ApprovalKpi[] = [
    {
      label: "Pending Approvals",
      value: summary.pending,
      icon: "clock-3",
      tone: "purple",
      delta: `${percentOfTotal(summary.pending)}% of all approvals`,
    },
    {
      label: "Approved",
      value: summary.approved,
      icon: "circle-check",
      tone: "ready",
      delta: `${percentOfTotal(summary.approved)}% of all approvals`,
    },
    {
      label: "Rejected",
      value: summary.rejected,
      icon: "circle-alert",
      tone: "rose",
      delta: `${percentOfTotal(summary.rejected)}% of all approvals`,
    },
    {
      label: "Returned",
      value: summary.returned,
      icon: "refresh-cw",
      tone: "amber",
      delta: `${percentOfTotal(summary.returned)}% of all approvals`,
    },
  ];

  const tabs: { id: ApprovalTab; label: string; count: number }[] = [
    { id: "ALL", label: "All Approvals", count: summary.total },
    { id: "PENDING", label: "Pending", count: summary.pending },
    { id: "APPROVED", label: "Approved", count: summary.approved },
    { id: "REJECTED", label: "Rejected", count: summary.rejected },
    { id: "RETURNED", label: "Returned", count: summary.returned },
  ];

  const clearFilters = () => {
    setActiveTab("ALL");
    onClearSearch();
  };

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">Approvals</h1>
          <p className="hr-page-sub">
            Review candidate preboarding approvals and keep every joining on track.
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
            <strong>Loading approval queue…</strong>
            <p>Fetching pending and completed approval decisions.</p>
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

          <section className="hr-card hr-approvals-card" aria-label="Approval queue">
            <div className="hr-tabs-bar">
              <div className="hr-tabs" role="tablist" aria-label="Filter approvals by status">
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
                Showing <strong>{filtered.length}</strong> of <strong>{items.length}</strong>{" "}
                approval step{items.length === 1 ? "" : "s"}
              </span>
            </div>

            {filtered.length === 0 ? (
              <div className="hr-empty">
                <span className="hr-empty-icon">
                  <Icon name={items.length === 0 ? "inbox" : "search"} size={21} />
                </span>
                <strong>
                  {items.length === 0
                    ? "No approvals in the queue yet"
                    : "No approvals match your filters"}
                </strong>
                <p>
                  {items.length === 0
                    ? "Approval steps are created automatically when a candidate is added to preboarding."
                    : trimmedSearch
                      ? `Nothing matched “${trimmedSearch}” in this tab. Try another status or clear the search.`
                      : "Try another status tab to see the rest of the approval history."}
                </p>
                {items.length === 0 ? (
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
                <div className="hr-approval-list">
                  {filtered.map((approval) => {
                    const status = getApprovalStatusDisplay(approval.status);
                    const actionLabel =
                      approval.status === "PENDING"
                        ? "Decide"
                        : approval.status === "APPROVED"
                          ? "View"
                          : "Review";
                    return (
                      <article key={approval.id} className="hr-approval-row">
                        <div className="hr-approval-level-col">
                          <span className="hr-approval-level-badge">L{approval.level}</span>
                        </div>

                        <div className="hr-approval-main">
                          <div className="hr-approval-top">
                            <div className="hr-approval-person">
                              <span className="hr-approval-name">{approval.candidateName}</span>
                              <span className={`hr-pill hr-pill-${status.tone}`}>
                                {status.label}
                              </span>
                              <span className="hr-approval-level-tag">
                                {approval.levelName}
                              </span>
                            </div>
                            <span className="hr-approval-date">
                              {approval.status === "PENDING"
                                ? approval.dueAt
                                  ? `Due ${formatShortDate(approval.dueAt)}`
                                  : `Opened ${formatShortDate(approval.openedAt)}`
                                : approval.decidedAt
                                  ? `Decided ${formatShortDate(approval.decidedAt)}`
                                  : ""}
                            </span>
                          </div>

                          <div className="hr-approval-sub">
                            {approval.candidateId} · {approval.candidatePosition} ·{" "}
                            {approval.candidateClient} · {approval.candidateHiringType}
                          </div>

                          <div className="hr-approval-rule">
                            <Icon name="info" size={14} />
                            <span>{approval.ruleReason}</span>
                          </div>

                          {approval.comment && (
                            <div className="hr-approval-comment">
                              <Icon name="file-text" size={14} />
                              <span>
                                “{approval.comment}”
                                {approval.decidedBy ? (
                                  <em>
                                    {" "}
                                    — {approval.decidedBy}
                                    {approval.decidedAt
                                      ? `, ${formatDateTime(approval.decidedAt)}`
                                      : ""}
                                  </em>
                                ) : null}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="hr-approval-action">
                          <button
                            type="button"
                            className={`hr-btn hr-btn-sm ${
                              approval.status === "PENDING"
                                ? "hr-btn-primary"
                                : "hr-btn-ghost"
                            }`}
                            onClick={() => setSelected(approval)}
                          >
                            {actionLabel}
                            <Icon name="arrow-right" size={14} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
                <div className="hr-table-footer">
                  <span>
                    Showing {filtered.length} of {items.length} approval step
                    {items.length === 1 ? "" : "s"}
                  </span>
                  <span className="hr-table-hint">
                    <Icon name="info" size={13} />
                    Approving Hiring Manager unlocks HR approval; final approval completes the
                    candidate once documents are verified.
                  </span>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {selected && (
        <ApprovalDecisionModal
          key={`${selected.id}-${selected.status}-${selected.decidedAt ?? selected.openedAt}`}
          approval={selected}
          onClose={() => setSelected(null)}
          onUpdated={handleUpdated}
        />
      )}
    </>
  );
}
