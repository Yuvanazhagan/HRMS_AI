"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "../../_components/Icon";
import { StatusDonut, type DonutSegment } from "./StatusDonut";
import { formatDateTime } from "./utils";
import type { ReportRange, ReportSummary, TabId } from "./types";

interface ReportsProps {
  onNavigate: (tab: TabId) => void;
}

interface ReportKpi {
  label: string;
  value: string;
  icon: IconName;
  tone: "green" | "ready" | "blue" | "purple";
  delta: string;
}

const RANGE_LABELS: Record<ReportRange, string> = {
  "30d": "Last 30 Days",
  month: "This Month",
  all: "All Time",
};

async function fetchReport(range: ReportRange): Promise<ReportSummary> {
  const response = await fetch(`/api/reports/summary?range=${range}`, { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  if (!data || !data.totals) {
    throw new Error("Unexpected response from the server.");
  }
  return data as ReportSummary;
}

function loadErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";
  return `Could not build the report: ${message}`;
}

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export function Reports({ onNavigate }: ReportsProps) {
  const [range, setRange] = useState<ReportRange>("30d");
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetchReport(range)
      .then((data) => {
        if (cancelled) return;
        setReport(data);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(loadErrorMessage(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [range]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchReport(range);
      setReport(data);
    } catch (err) {
      setError(loadErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [range]);

  const handleRangeChange = (nextRange: ReportRange) => {
    if (nextRange === range) return;
    setLoading(true);
    setError(null);
    setRange(nextRange);
  };

  const statusSegments: DonutSegment[] = useMemo(() => {
    if (!report) return [];
    return [
      { label: "Completed", value: report.totals.completed, color: "#3f8f2f" },
      { label: "In Progress", value: report.totals.inProgress, color: "#3f8fd9" },
      { label: "Awaiting Documents", value: report.totals.draft, color: "#f2a33b" },
    ];
  }, [report]);

  const approvalRows = useMemo(() => {
    if (!report) return [];
    const t = report.totals;
    return [
      { label: "Pending", value: t.approvalsPending, color: "#f2a33b" },
      { label: "Approved", value: t.approvalsApproved, color: "#3f8f2f" },
      { label: "Rejected", value: t.approvalsRejected, color: "#e54865" },
      { label: "Returned", value: t.approvalsReturned, color: "#7357e8" },
    ];
  }, [report]);

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">Reports</h1>
          <p className="hr-page-sub">
            Preboarding performance, document readiness and approval activity.
          </p>
        </div>
        <div className="hr-head-actions">
          <label className="hr-date-select">
            <Icon name="calendar-days" size={16} />
            <select
              value={range}
              onChange={(event) => handleRangeChange(event.target.value as ReportRange)}
              aria-label="Report date range"
            >
              <option value="30d">Last 30 Days</option>
              <option value="month">This Month</option>
              <option value="all">All Time</option>
            </select>
            <Icon name="chevron-down" size={14} />
          </label>
          <a
            className="hr-btn hr-btn-primary hr-report-export"
            href={`/api/reports/export?range=${range}`}
            download
          >
            <Icon name="download" size={16} />
            Export CSV
          </a>
        </div>
      </div>

      {error && (
        <div className="hr-banner hr-banner-error" role="alert">
          <Icon name="circle-alert" size={18} />
          <span>{error}</span>
          <button type="button" className="hr-btn hr-btn-ghost hr-btn-sm" onClick={() => void reload()}>
            <Icon name="refresh-cw" size={14} />
            Retry
          </button>
        </div>
      )}

      {loading || !report ? (
        <div className="hr-card hr-loading-panel" role="status" aria-live="polite">
          <span className="hr-spinner" />
          <div>
            <strong>Building preboarding report…</strong>
            <p>Aggregating candidates, documents and approvals for {RANGE_LABELS[range]}.</p>
          </div>
        </div>
      ) : (
        <ReportContent
          report={report}
          statusSegments={statusSegments}
          approvalRows={approvalRows}
          onNavigate={onNavigate}
        />
      )}
    </>
  );
}

interface ReportContentProps {
  report: ReportSummary;
  statusSegments: DonutSegment[];
  approvalRows: { label: string; value: number; color: string }[];
  onNavigate: (tab: TabId) => void;
}

function ReportContent({ report, statusSegments, approvalRows, onNavigate }: ReportContentProps) {
  const t = report.totals;
  const isEmpty = t.candidates === 0;

  const kpis: ReportKpi[] = [
    {
      label: "Total Candidates",
      value: t.candidates.toLocaleString(),
      icon: "users-round",
      tone: "green",
      delta: `${t.inProgress} in progress · ${t.completed} completed`,
    },
    {
      label: "Completion Rate",
      value: `${t.completionRate}%`,
      icon: "target",
      tone: "ready",
      delta: `${t.completed} of ${t.candidates} ready to join`,
    },
    {
      label: "Documents Verified",
      value: `${t.documentsVerified} / ${t.documentsTotal}`,
      icon: "file-check-2",
      tone: "blue",
      delta: `${t.documentVerificationRate}% of required docs`,
    },
    {
      label: "Pending Approvals",
      value: t.approvalsPending.toLocaleString(),
      icon: "clock-3",
      tone: "purple",
      delta: `${t.approvalsApproved} approved · ${t.approvalsRejected} rejected`,
    },
  ];

  const maxMonth = Math.max(...report.byMonth.map((item) => item.count), 1);
  const approvalsTotal = approvalRows.reduce((sum, row) => sum + row.value, 0);
  const maxClient = Math.max(...report.byClient.map((item) => item.count), 1);
  const hiringTotal = report.byHiringType.reduce((sum, item) => sum + item.count, 0);
  const hiringColors = ["#3f8f2f", "#3f8fd9", "#7357e8", "#f2a33b", "#e9899c"];

  return (
    <>
      <div className="hr-kpi-grid">
        {kpis.map((kpi) => (
          <article key={kpi.label} className={`hr-kpi hr-kpi-${kpi.tone}`}>
            <span className="hr-kpi-icon">
              <Icon
                name={kpi.icon}
                size={23}
                strokeWidth={kpi.tone === "ready" ? 2.3 : 2.05}
              />
            </span>
            <div className="hr-kpi-main">
              <p className="hr-kpi-label">{kpi.label}</p>
              <div className="hr-kpi-value-row">
                <strong className="hr-kpi-value">{kpi.value}</strong>
                <span className="hr-kpi-delta">
                  <i className="hr-delta-dot" aria-hidden="true" />
                  {kpi.delta}
                </span>
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="hr-reports-grid">
        <section className="hr-card hr-report-card" aria-label="Candidate status">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="chart-pie" size={19} />
              Candidate Status
            </h2>
          </div>
          <div className="hr-status-body">
            <div className="hr-donut">
              <StatusDonut segments={statusSegments} total={t.candidates} />
            </div>
            <ul className="hr-status-legend">
              {statusSegments.map((segment) => (
                <li key={segment.label} className="hr-status-item">
                  <i className="hr-legend-dot" style={{ background: segment.color }} />
                  <div>
                    <span className="hr-status-name">{segment.label}</span>
                    <span className="hr-status-meta">
                      {segment.value.toLocaleString()} ({percent(segment.value, t.candidates)}%)
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="hr-card hr-report-card" aria-label="Candidate intake by month">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="chart-no-axes-column" size={19} />
              Candidate Intake
            </h2>
            <span className="hr-report-meta">By creation month</span>
          </div>
          {report.byMonth.length === 0 ? (
            <div className="hr-report-empty">
              <strong>No candidate intake in this range</strong>
              <p>New candidate profiles will appear here by month.</p>
            </div>
          ) : (
            <div className="hr-bar-chart" role="img" aria-label="Candidate intake by month">
              {report.byMonth.map((item) => {
                const heightPct = Math.max(8, Math.round((item.count / maxMonth) * 100));
                return (
                  <div key={item.month} className="hr-bar-col" title={`${item.label}: ${item.count} candidates`}>
                    <span className="hr-bar-value">{item.count}</span>
                    <div className="hr-bar-area">
                      <div className="hr-bar-fill" style={{ height: `${heightPct}%` }} />
                    </div>
                    <span className="hr-bar-label">{item.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="hr-card hr-report-card" aria-label="Approval pipeline">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="workflow" size={19} />
              Approval Pipeline
            </h2>
            <span className="hr-report-meta">
              {approvalsTotal} step{approvalsTotal === 1 ? "" : "s"}
            </span>
          </div>
          <div className="hr-report-body">
            {approvalsTotal === 0 ? (
              <div className="hr-report-empty">
                <strong>No approval activity yet</strong>
                <p>Approval steps appear when candidates enter preboarding.</p>
              </div>
            ) : (
              <>
                <div className="hr-stack-bar hr-stack-bar-lg" aria-hidden="true">
                  {approvalRows
                    .filter((row) => row.value > 0)
                    .map((row) => (
                      <span
                        key={row.label}
                        style={{
                          width: `${(row.value / approvalsTotal) * 100}%`,
                          background: row.color,
                        }}
                      />
                    ))}
                </div>
                <ul className="hr-report-legend">
                  {approvalRows.map((row) => (
                    <li key={row.label}>
                      <i className="hr-legend-dot" style={{ background: row.color }} />
                      <span className="hr-report-legend-name">{row.label}</span>
                      <strong>{row.value}</strong>
                      <span className="hr-report-legend-pct">
                        {percent(row.value, approvalsTotal)}%
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="hr-report-insight">
                  <Icon name="info" size={15} />
                  <span>
                    {t.approvalsPending > 0
                      ? `${t.approvalsPending} approval step${t.approvalsPending === 1 ? "" : "s"} awaiting a decision.`
                      : "No approvals are waiting for a decision."}
                  </span>
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      <div className="hr-reports-grid-2">
        <section className="hr-card hr-report-card" aria-label="Document verification by type">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="file-search" size={19} />
              Document Verification by Type
            </h2>
            <div className="hr-legend-inline">
              <span>
                <i className="hr-legend-dot" style={{ background: "#3f8f2f" }} />
                Verified
              </span>
              <span>
                <i className="hr-legend-dot" style={{ background: "#3f8fd9" }} />
                In Review
              </span>
              <span>
                <i className="hr-legend-dot" style={{ background: "#d5ddd2" }} />
                Awaiting
              </span>
              <span>
                <i className="hr-legend-dot" style={{ background: "#f2a33b" }} />
                Attention
              </span>
            </div>
          </div>
          <div className="hr-report-body">
            {report.documentsByType.length === 0 ? (
              <div className="hr-report-empty">
                <strong>No documents in this range</strong>
                <p>Create a candidate to generate their required document checklist.</p>
              </div>
            ) : (
              <div className="hr-doc-type-list">
                {report.documentsByType.map((doc) => {
                  const attention = doc.clarification + doc.rejected;
                  const segments = [
                    { key: "verified", value: doc.verified, color: "#3f8f2f" },
                    { key: "review", value: doc.inReview, color: "#3f8fd9" },
                    { key: "awaiting", value: doc.awaiting, color: "#d5ddd2" },
                    { key: "attention", value: attention, color: "#f2a33b" },
                  ].filter((segment) => segment.value > 0);
                  return (
                    <div key={doc.docType} className="hr-doc-type-row">
                      <div className="hr-doc-type-head">
                        <span className="hr-doc-type-name">{doc.label}</span>
                        <span className="hr-doc-type-count">
                          <strong>{doc.verified}</strong> / {doc.total} verified
                        </span>
                      </div>
                      <div
                        className="hr-stack-bar"
                        role="img"
                        aria-label={`${doc.label}: ${doc.verified} verified, ${doc.inReview} in review, ${doc.awaiting} awaiting upload, ${attention} needing attention`}
                      >
                        {segments.map((segment) => (
                          <span
                            key={segment.key}
                            title={`${segment.key}: ${segment.value}`}
                            style={{
                              width: `${(segment.value / doc.total) * 100}%`,
                              background: segment.color,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="hr-card hr-report-card" aria-label="Candidates by client and hiring type">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="building-2" size={19} />
              Clients &amp; Hiring Mix
            </h2>
          </div>
          <div className="hr-report-body hr-report-split">
            <div>
              <h3 className="hr-report-subtitle">Candidates by Client</h3>
              {report.byClient.length === 0 ? (
                <p className="hr-report-muted">No client data for this range.</p>
              ) : (
                <div className="hr-client-bars">
                  {report.byClient.map((item) => (
                    <div key={item.client} className="hr-client-row">
                      <div className="hr-client-top">
                        <span className="hr-client-name">{item.client}</span>
                        <strong>{item.count}</strong>
                      </div>
                      <div className="hr-client-track">
                        <span style={{ width: `${(item.count / maxClient) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="hr-report-divider" />

            <div>
              <h3 className="hr-report-subtitle">Hiring Type</h3>
              {hiringTotal === 0 ? (
                <p className="hr-report-muted">No hiring type data for this range.</p>
              ) : (
                <>
                  <div className="hr-stack-bar hr-stack-bar-lg">
                    {report.byHiringType.map((item, index) => (
                      <span
                        key={item.hiringType}
                        title={`${item.hiringType}: ${item.count}`}
                        style={{
                          width: `${(item.count / hiringTotal) * 100}%`,
                          background: hiringColors[index % hiringColors.length],
                        }}
                      />
                    ))}
                  </div>
                  <ul className="hr-hiring-legend">
                    {report.byHiringType.map((item, index) => (
                      <li key={item.hiringType}>
                        <i
                          className="hr-legend-dot"
                          style={{ background: hiringColors[index % hiringColors.length] }}
                        />
                        <span>{item.hiringType}</span>
                        <strong>
                          {item.count} · {percent(item.count, hiringTotal)}%
                        </strong>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        </section>
      </div>

      {isEmpty && (
        <div className="hr-card hr-report-zero">
          <span className="hr-empty-icon">
            <Icon name="chart-no-axes-column" size={20} />
          </span>
          <div>
            <strong>No candidates in this range yet</strong>
            <p>Switch the date range or create a candidate to populate this report.</p>
          </div>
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

      <p className="hr-report-footnote">
        <Icon name="info" size={14} />
        Aggregates live from candidates, documents and approvals · Report generated{" "}
        {formatDateTime(report.generatedAt)}
      </p>
    </>
  );
}
