"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "../../_components/Icon";
import { ApprovalDecisionModal } from "./ApprovalDecisionModal";
import { CandidateApprovalsModal } from "./CandidateApprovalsModal";
import {
  getApprovalStatusDisplay,
  matchesApprovalTab,
  summarizeApprovals,
} from "./utils";
import type {
  ApprovalActionResponse,
  ApprovalItem,
  ApprovalPlanStep,
  ApprovalsResponse,
  ApprovalTab,
  CandidateApprovalGroup,
  TabId,
} from "./types";

interface ApprovalsProps {
  search: string;
  onClearSearch: () => void;
  onChanged: () => void;
  onNavigate: (tab: TabId) => void;
}

interface ApprovalKpi {
  label: string;
  value: number;
  icon: IconName;
  tone: "purple" | "ready" | "rose" | "amber";
  delta: string;
}

const ZERO_SUMMARY = {
  total: 0,
  pending: 0,
  approved: 0,
  rejected: 0,
  returned: 0,
};

const DEFAULT_PLAN: ApprovalPlanStep[] = [
  {
    level: 1,
    levelName: "Hiring Manager",
    ownerRole: "hiring_manager",
    ruleReason: "Default approval matrix - level 1",
  },
  {
    level: 2,
    levelName: "Business Head",
    ownerRole: "business_head",
    ruleReason: "Default approval matrix - level 2",
  },
  {
    level: 3,
    levelName: "Vice President",
    ownerRole: "vice_president",
    ruleReason: "Default approval matrix - level 3",
  },
];

async function fetchApprovals(): Promise<ApprovalsResponse> {
  const response = await fetch("/api/approvals", { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  if (!data || !Array.isArray(data.items)) {
    throw new Error("Unexpected response from the server.");
  }
  const plan = Array.isArray(data.plan) && data.plan.length > 0
    ? (data.plan as ApprovalPlanStep[])
    : DEFAULT_PLAN;
  return {
    items: data.items as ApprovalItem[],
    summary: data.summary,
    plan,
  };
}

function loadErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";
  return `Could not load approvals: ${message}`;
}

function buildCandidateApprovalGroups(items: ApprovalItem[]): CandidateApprovalGroup[] {
  const groups = new Map<string, CandidateApprovalGroup>();
  for (const item of items) {
    let group = groups.get(item.candidateId);
    if (!group) {
      group = {
        candidateId: item.candidateId,
        candidateName: item.candidateName,
        candidateEmail: item.candidateEmail,
        candidatePosition: item.candidatePosition,
        candidateClient: item.candidateClient,
        candidateHiringType: item.candidateHiringType,
        candidateStatus: item.candidateStatus,
        candidateStage: item.candidateStage,
        approvals: [],
        summary: ZERO_SUMMARY,
      };
      groups.set(item.candidateId, group);
    }
    group.approvals.push(item);
  }

  return Array.from(groups.values())
    .map((group) => {
      const approvals = [...group.approvals].sort((a, b) => a.level - b.level);
      return { ...group, approvals, summary: summarizeApprovals(approvals) };
    })
    .sort((a, b) => {
      const rankDiff = approvalUrgencyRank(a) - approvalUrgencyRank(b);
      if (rankDiff !== 0) return rankDiff;
      return a.candidateName.localeCompare(b.candidateName);
    });
}

function approvalUrgencyRank(group: CandidateApprovalGroup): number {
  if (group.approvals.some((item) => item.status === "REJECTED")) return 0;
  if (group.approvals.some((item) => item.status === "RETURNED")) return 1;
  if (group.approvals.some((item) => item.status === "PENDING")) return 2;
  return 3;
}

interface ChainState {
  label: string;
  tone: string;
  detail: string;
}

function chainStateFor(group: CandidateApprovalGroup, totalLevels: number): ChainState {
  const rejected = group.approvals.find((item) => item.status === "REJECTED");
  if (rejected) {
    return {
      label: "Rejected",
      tone: "rejected",
      detail: `Rejected at ${rejected.levelName}`,
    };
  }
  const returned = group.approvals.find((item) => item.status === "RETURNED");
  if (returned) {
    return {
      label: "Returned",
      tone: "returned",
      detail: `Returned at ${returned.levelName}`,
    };
  }
  const pending = [...group.approvals]
    .filter((item) => item.status === "PENDING")
    .sort((a, b) => a.level - b.level)[0];
  if (pending) {
    return {
      label: "Pending",
      tone: "pending",
      detail: `Awaiting ${pending.levelName}`,
    };
  }
  if (totalLevels > 0 && group.approvals.filter((item) => item.status === "APPROVED").length >= totalLevels) {
    return { label: "Approved", tone: "approved", detail: "All approvals completed" };
  }
  return { label: "Pending", tone: "pending", detail: "Awaiting next approval" };
}

function matchesCandidateGroup(
  group: CandidateApprovalGroup,
  plan: ApprovalPlanStep[],
  query: string,
): boolean {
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
    ...plan.map((step) => `${step.levelName} ${step.ownerRole}`),
  ]
    .join(" ")
    .toLowerCase();
  if (candidateText.includes(needle)) return true;

  return group.approvals.some((item) =>
    [
      item.levelName,
      item.ownerRole,
      item.ruleReason,
      item.status,
      getApprovalStatusDisplay(item.status).label,
      item.decidedBy ?? "",
      item.comment ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle),
  );
}

export function Approvals({ search, onClearSearch, onChanged, onNavigate }: ApprovalsProps) {
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [plan, setPlan] = useState<ApprovalPlanStep[]>(DEFAULT_PLAN);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ApprovalTab>("ALL");
  const [selected, setSelected] = useState<ApprovalItem | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;

    fetchApprovals()
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setPlan(data.plan ?? DEFAULT_PLAN);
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
    if (items.length === 0) return ZERO_SUMMARY;
    return summarizeApprovals(items);
  }, [items]);

  const candidateGroups = useMemo(() => buildCandidateApprovalGroups(items), [items]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const data = await fetchApprovals();
      setItems(data.items);
      setPlan(data.plan ?? DEFAULT_PLAN);
      onChanged();
    } catch (error) {
      setLoadError(loadErrorMessage(error));
    } finally {
      setRefreshing(false);
    }
  }, [onChanged]);

  const handleUpdated = (result: ApprovalActionResponse, message: string) => {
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
      return next;
    });
    setSelected(null);
    setNotice(message);
    onChanged();
    void refresh();
  };

  const trimmedSearch = search.trim();
  const searchFilteredGroups = useMemo(
    () => candidateGroups.filter((group) => matchesCandidateGroup(group, plan, search)),
    [candidateGroups, plan, search],
  );
  const filteredGroups = useMemo(
    () =>
      searchFilteredGroups.filter(
        (group) =>
          activeTab === "ALL" ||
          group.approvals.some((item) => matchesApprovalTab(item.status, activeTab)),
      ),
    [searchFilteredGroups, activeTab],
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

  const openCandidate = (candidateId: string) => {
    setSelectedCandidateId(candidateId);
  };

  const closeCandidateModal = () => {
    setSelectedCandidateId(null);
    setSelected(null);
  };

  const totalLevels = plan.length;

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
              <div className="hr-tabs" role="tablist" aria-label="Filter candidates by approval status">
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
                Showing <strong>{filteredGroups.length}</strong> of{" "}
                <strong>{candidateGroups.length}</strong> candidate
                {candidateGroups.length === 1 ? "" : "s"}
                {items.length > 0 && (
                  <>
                    {" "}
                    · {items.length} approval step{items.length === 1 ? "" : "s"}
                  </>
                )}
              </span>
            </div>

            {filteredGroups.length === 0 ? (
              <div className="hr-empty">
                <span className="hr-empty-icon">
                  <Icon name={items.length === 0 ? "inbox" : "search"} size={21} />
                </span>
                <strong>
                  {items.length === 0
                    ? "No approvals in the queue yet"
                    : "No candidates match your filters"}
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
                        <th scope="col">Approval Progress</th>
                        <th scope="col">Status</th>
                        <th scope="col" aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {filteredGroups.map((group) => {
                        const approvedCount = group.approvals.filter(
                          (item) => item.status === "APPROVED",
                        ).length;
                        const percent = totalLevels
                          ? Math.round((approvedCount / totalLevels) * 100)
                          : 0;
                        const chainState = chainStateFor(group, totalLevels);

                        return (
                          <tr key={group.candidateId}>
                            <td>
                              <button
                                type="button"
                                className="hr-cand-link"
                                onClick={() => openCandidate(group.candidateId)}
                                title={`View approvals for ${group.candidateName}`}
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
                                {approvedCount} of {totalLevels} approvals approved
                              </div>
                            </td>
                            <td>
                              <div className="hr-pill-stack">
                                <span className={`hr-pill hr-pill-${chainState.tone}`}>
                                  {chainState.label}
                                </span>
                              </div>
                              <div className="hr-cell-sub">{chainState.detail}</div>
                            </td>
                            <td>
                              <div className="hr-row-actions">
                                <button
                                  type="button"
                                  className="hr-view-btn"
                                  onClick={() => openCandidate(group.candidateId)}
                                >
                                  View details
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
                    {candidateGroups.length === 1 ? "" : "s"} · {items.length} approval step
                    {items.length === 1 ? "" : "s"}
                  </span>
                  <span className="hr-table-hint">
                    <Icon name="info" size={13} />
                    Click a candidate name to see the full approval chain and who needs to
                    approve next.
                  </span>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {selectedGroup && (
        <CandidateApprovalsModal
          key={selectedGroup.candidateId}
          group={selectedGroup}
          plan={plan}
          activeTab={activeTab}
          decisionOpen={selected !== null}
          onClose={closeCandidateModal}
          onDecide={(approval) => setSelected(approval)}
        />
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
