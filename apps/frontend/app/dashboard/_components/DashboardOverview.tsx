"use client";

import { Icon, type IconName } from "../../_components/Icon";
import { CandidatesTable } from "./CandidatesTable";
import { PreboardingChart } from "./PreboardingChart";
import { StatusDonut, type DonutSegment } from "./StatusDonut";
import {
  averageProgress,
  buildActivities,
  buildProgressSeries,
  countRecentCandidates,
  matchesSearch,
  statusCounts,
} from "./utils";
import type { Candidate, DateRange, TabId } from "./types";

interface DashboardOverviewProps {
  candidates: Candidate[];
  referenceTime: number | null;
  dateRange: DateRange;
  onDateRangeChange: (range: DateRange) => void;
  search: string;
  onClearSearch: () => void;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  onNavigate: (tab: TabId) => void;
  onOpenCandidate: (candidate: Candidate) => void;
}

interface KpiCard {
  label: string;
  value: number;
  icon: IconName;
  tone: "green" | "blue" | "purple" | "ready";
  delta: string;
  deltaMode: "triangle" | "dot";
}

const SPARK_PATHS: Record<KpiCard["tone"], { stroke: string; d: string }> = {
  green: {
    stroke: "#4c9d3e",
    d: "M2 36 C10 36 13 27 21 29 C29 31 31 36 38 30 C45 24 46 16 54 19 C62 22 65 10 74 8 C78 7 81 5 84 3",
  },
  blue: {
    stroke: "#4a9fdf",
    d: "M2 34 C10 31 14 23 22 26 C30 29 36 33 42 22 C48 11 55 20 62 15 C69 10 76 8 84 4",
  },
  purple: {
    stroke: "#9975cf",
    d: "M2 35 C9 34 14 27 21 28 C28 29 34 23 41 25 C48 27 54 13 61 18 C68 23 74 12 84 4",
  },
  ready: {
    stroke: "#4c9d3e",
    d: "M2 35 C11 33 15 25 23 28 C31 31 34 34 41 26 C48 18 52 24 60 20 C68 16 76 8 84 4",
  },
};

function Sparkline({ tone }: { tone: KpiCard["tone"] }) {
  const spark = SPARK_PATHS[tone];
  return (
    <svg viewBox="0 0 86 42" aria-hidden="true">
      <path
        d={spark.d}
        fill="none"
        stroke={spark.stroke}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DashboardOverview({
  candidates,
  referenceTime,
  dateRange,
  onDateRangeChange,
  search,
  onClearSearch,
  loading,
  loadError,
  onRetry,
  onNavigate,
  onOpenCandidate,
}: DashboardOverviewProps) {
  const total = candidates.length;
  const counts = statusCounts(candidates);
  const recentCount = countRecentCandidates(candidates, 30, referenceTime);
  const percentOfTotal = (value: number) => (total ? Math.round((value / total) * 100) : 0);

  const kpis: KpiCard[] = [
    {
      label: "Total Candidates",
      value: total,
      icon: "users-round",
      tone: "green",
      delta: `+${recentCount} new`,
      deltaMode: "triangle",
    },
    {
      label: "Awaiting Documents",
      value: counts.awaiting,
      icon: "cloud-upload",
      tone: "blue",
      delta: `${percentOfTotal(counts.awaiting)}% of total`,
      deltaMode: "dot",
    },
    {
      label: "Documents Under Review",
      value: counts.inProgress,
      icon: "file-check-2",
      tone: "purple",
      delta: `${percentOfTotal(counts.inProgress)}% of total`,
      deltaMode: "dot",
    },
    {
      label: "Ready to Join",
      value: counts.completed,
      icon: "check",
      tone: "ready",
      delta: `${percentOfTotal(counts.completed)}% of total`,
      deltaMode: "dot",
    },
  ];

  const segments: DonutSegment[] = [
    { label: "Completed", value: counts.completed, color: "#3f8f2f" },
    { label: "In Progress", value: counts.inProgress, color: "#3f8fd9" },
    { label: "Awaiting Docs", value: counts.awaiting, color: "#f2a33b" },
    { label: "Other", value: counts.other, color: "#9aa2ab" },
  ];

  const avgProgress = averageProgress(candidates);
  const progressSeries = buildProgressSeries(avgProgress);
  const activities = buildActivities(candidates, 5, referenceTime);
  const searchFiltered = candidates.filter((candidate) => matchesSearch(candidate, search));
  const recentCandidates = searchFiltered.slice(0, 5);
  const trimmedSearch = search.trim();

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">HR / TA Dashboard</h1>
          <p className="hr-page-sub">
            Monitor preboarding progress and manage candidate onboarding
          </p>
        </div>

        <label className="hr-date-select">
          <Icon name="calendar-days" size={16} />
          <select
            value={dateRange}
            onChange={(event) => onDateRangeChange(event.target.value as DateRange)}
            aria-label="Dashboard date range"
          >
            <option value="30d">Last 30 Days</option>
            <option value="month">This Month</option>
            <option value="all">All Time</option>
          </select>
          <Icon name="chevron-down" size={14} />
        </label>
      </div>

      {loadError && (
        <div className="hr-banner hr-banner-error" role="alert">
          <Icon name="circle-alert" size={18} />
          <span>{loadError}</span>
          <button type="button" className="hr-btn hr-btn-ghost hr-btn-sm" onClick={onRetry}>
            <Icon name="refresh-cw" size={14} />
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="hr-card hr-loading-panel" role="status" aria-live="polite">
          <span className="hr-spinner" />
          <div>
            <strong>Loading your preboarding workspace…</strong>
            <p>Fetching the latest candidates and activity.</p>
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
                    strokeWidth={kpi.tone === "ready" ? 2.6 : 2.05}
                  />
                </span>
                <div className="hr-kpi-main">
                  <p className="hr-kpi-label">{kpi.label}</p>
                  <div className="hr-kpi-value-row">
                    <strong className="hr-kpi-value">{kpi.value.toLocaleString()}</strong>
                    <span className="hr-kpi-delta">
                      {kpi.deltaMode === "triangle" ? (
                        <i className="hr-tri" aria-hidden="true" />
                      ) : (
                        <i className="hr-delta-dot" aria-hidden="true" />
                      )}
                      {kpi.delta}
                    </span>
                  </div>
                </div>
                <span className="hr-kpi-spark">
                  <Sparkline tone={kpi.tone} />
                </span>
              </article>
            ))}
          </div>

          <div className="hr-mid-grid">
            <section className="hr-card hr-progress-card" aria-label="Preboarding progress">
              <div className="hr-card-head">
                <h2 className="hr-card-title">
                  <Icon name="chart-no-axes-column" size={19} />
                  Preboarding Progress
                </h2>
                <div className="hr-legend-inline">
                  <span>
                    <i className="hr-legend-dot" style={{ background: "#3f8f2f" }} />
                    Current Period
                  </span>
                  <span>
                    <i className="hr-legend-dot" style={{ background: "#a4cf88" }} />
                    Previous Period
                  </span>
                </div>
              </div>
              <div className="hr-chart-wrap">
                <PreboardingChart
                  current={progressSeries.current}
                  previous={progressSeries.previous}
                />
                {total === 0 && (
                  <div className="hr-chart-empty">
                    <span className="hr-empty-icon">
                      <Icon name="chart-no-axes-column" size={20} />
                    </span>
                    <strong>No preboarding data yet</strong>
                    <p>Create your first candidate to start tracking progress.</p>
                    <button
                      type="button"
                      className="hr-btn hr-btn-primary hr-btn-sm"
                      onClick={() => onNavigate("create")}
                    >
                      <Icon name="plus" size={15} />
                      Create Candidate
                    </button>
                  </div>
                )}
              </div>
            </section>

            <section className="hr-card hr-status-card" aria-label="Candidate status">
              <div className="hr-card-head">
                <h2 className="hr-card-title">
                  <Icon name="chart-pie" size={19} />
                  Candidate Status
                </h2>
              </div>
              <div className="hr-status-body">
                <div className="hr-donut">
                  <StatusDonut segments={segments} total={total} />
                </div>
                <ul className="hr-status-legend">
                  {segments.map((segment) => (
                    <li key={segment.label} className="hr-status-item">
                      <i className="hr-legend-dot" style={{ background: segment.color }} />
                      <div>
                        <span className="hr-status-name">{segment.label}</span>
                        <span className="hr-status-meta">
                          {segment.value.toLocaleString()} (
                          {total ? Math.round((segment.value / total) * 100) : 0}%)
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <section className="hr-card hr-activities-card" aria-label="Recent activities">
              <div className="hr-card-head">
                <h2 className="hr-card-title">
                  <Icon name="clipboard-list" size={19} />
                  Recent Activities
                </h2>
                <button
                  type="button"
                  className="hr-link-btn"
                  onClick={() => onNavigate("pipeline")}
                >
                  View All
                  <Icon name="arrow-right" size={14} />
                </button>
              </div>

              {activities.length === 0 ? (
                <div className="hr-empty-inline">
                  <span className="hr-empty-icon">
                    <Icon name="clipboard-list" size={18} />
                  </span>
                  <strong>No activity yet</strong>
                  <p>Candidate updates will appear here automatically.</p>
                </div>
              ) : (
                <div className="hr-activities">
                  {activities.map((activity) => {
                    const candidate = candidates.find((item) => item.id === activity.candidateId);
                    return (
                      <button
                        key={activity.id}
                        type="button"
                        className="hr-activity hr-activity-btn"
                        title={activity.text}
                        onClick={() => candidate && onOpenCandidate(candidate)}
                      >
                        <span className={`hr-activity-icon ${activity.tone}`}>
                          <Icon name={activity.icon} size={14} />
                        </span>
                        <span className="hr-activity-text">{activity.text}</span>
                        <span className="hr-activity-time">{activity.time}</span>
                      </button>
                    );
                  })}
                  {activities.length < 5 && (
                    <div className="hr-activity-hint">
                      <Icon name="sparkles" size={15} />
                      New candidate activity will appear here automatically.
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          <section className="hr-card hr-table-card" aria-label="Recent candidates">
            <div className="hr-card-head hr-table-head">
              <h2 className="hr-card-title">
                <Icon name="users-round" size={19} />
                Recent Candidates
              </h2>
              <button
                type="button"
                className="hr-link-btn"
                onClick={() => onNavigate("pipeline")}
              >
                View All Candidates
                <Icon name="arrow-right" size={14} />
              </button>
            </div>

            {recentCandidates.length === 0 ? (
              <div className="hr-empty">
                <span className="hr-empty-icon">
                  <Icon name={trimmedSearch ? "search" : "users-round"} size={21} />
                </span>
                <strong>
                  {trimmedSearch ? `No candidates match “${trimmedSearch}”` : "No candidates yet"}
                </strong>
                <p>
                  {trimmedSearch
                    ? "Try a different name, candidate ID, email, client or role."
                    : "Create your first candidate to begin preboarding."}
                </p>
                {trimmedSearch ? (
                  <button type="button" className="hr-btn hr-btn-ghost hr-btn-sm" onClick={onClearSearch}>
                    Clear search
                  </button>
                ) : (
                  <button
                    type="button"
                    className="hr-btn hr-btn-primary hr-btn-sm"
                    onClick={() => onNavigate("create")}
                  >
                    <Icon name="plus" size={15} />
                    Create Candidate
                  </button>
                )}
              </div>
            ) : (
              <>
                <CandidatesTable
                  candidates={recentCandidates}
                  variant="recent"
                  onView={onOpenCandidate}
                />
                <div className="hr-table-footer">
                  <span>
                    Showing {recentCandidates.length} of {searchFiltered.length} candidate
                    {searchFiltered.length === 1 ? "" : "s"}
                    {trimmedSearch ? ` matching “${trimmedSearch}”` : " in this period"}
                  </span>
                  <button
                    type="button"
                    className="hr-link-btn"
                    onClick={() => onNavigate("pipeline")}
                  >
                    Open full pipeline
                    <Icon name="arrow-right" size={14} />
                  </button>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}
