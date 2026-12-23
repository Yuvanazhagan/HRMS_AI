"use client";

import { Icon } from "../../_components/Icon";
import { CandidatesTable } from "./CandidatesTable";
import { matchesSearch } from "./utils";
import type { Candidate } from "./types";

interface CandidatePipelineProps {
  candidates: Candidate[];
  search: string;
  onClearSearch: () => void;
  filterStage: string;
  onFilterStageChange: (stage: string) => void;
  banner: string;
  onDismissBanner: () => void;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onOpenCandidate: (candidate: Candidate) => void;
}

export function CandidatePipeline({
  candidates,
  search,
  onClearSearch,
  filterStage,
  onFilterStageChange,
  banner,
  onDismissBanner,
  loading,
  loadError,
  onRetry,
  onCreate,
  onOpenCandidate,
}: CandidatePipelineProps) {
  const stages = Array.from(
    new Set(candidates.map((candidate) => candidate.stage).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const searched = candidates.filter((candidate) => matchesSearch(candidate, search));
  const filtered = searched.filter(
    (candidate) => filterStage === "All" || candidate.stage === filterStage,
  );

  const trimmedSearch = search.trim();
  const hasActiveFilters = trimmedSearch.length > 0 || filterStage !== "All";

  const clearAllFilters = () => {
    onClearSearch();
    onFilterStageChange("All");
  };

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">Candidates</h1>
          <p className="hr-page-sub">
            Track every candidate profile and their preboarding progress.
          </p>
        </div>
        <button type="button" className="hr-btn hr-btn-primary" onClick={onCreate}>
          <Icon name="plus" size={16} />
          Add Candidate
        </button>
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

      {banner && (
        <div className="hr-banner hr-banner-success" role="status">
          <Icon name="circle-check" size={18} />
          <span>{banner}</span>
          <button
            type="button"
            className="hr-banner-close"
            onClick={onDismissBanner}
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
            <strong>Loading candidates…</strong>
            <p>Fetching candidate profiles from the preboarding workspace.</p>
          </div>
        </div>
      ) : (
        <section className="hr-card hr-pipeline-card" aria-label="Candidate pipeline">
          <div className="hr-pipeline-toolbar">
            <div className="hr-toolbar-left">
              <label className="hr-filter-select">
                <Icon name="list-filter" size={16} />
                <select
                  value={filterStage}
                  onChange={(event) => onFilterStageChange(event.target.value)}
                  aria-label="Filter by stage"
                >
                  <option value="All">All Stages</option>
                  {stages.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
                <Icon name="chevron-down" size={14} />
              </label>

              {trimmedSearch && (
                <span className="hr-filter-chip">
                  Search: “{trimmedSearch}”
                  <button
                    type="button"
                    onClick={onClearSearch}
                    aria-label="Clear search"
                  >
                    <Icon name="x" size={13} />
                  </button>
                </span>
              )}
            </div>

            <span className="hr-result-count">
              Showing <strong>{filtered.length}</strong> of <strong>{candidates.length}</strong>{" "}
              candidate{candidates.length === 1 ? "" : "s"}
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="hr-empty">
              <span className="hr-empty-icon">
                <Icon name={hasActiveFilters ? "search" : "users-round"} size={21} />
              </span>
              <strong>
                {candidates.length === 0
                  ? "No candidates yet"
                  : "No candidates match your filters"}
              </strong>
              <p>
                {candidates.length === 0
                  ? "Create your first candidate to begin preboarding."
                  : "Try a different search term or reset the stage filter."}
              </p>
              {candidates.length === 0 ? (
                <button type="button" className="hr-btn hr-btn-primary hr-btn-sm" onClick={onCreate}>
                  <Icon name="plus" size={15} />
                  Create Candidate
                </button>
              ) : (
                <button
                  type="button"
                  className="hr-btn hr-btn-ghost hr-btn-sm"
                  onClick={clearAllFilters}
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <>
              <CandidatesTable
                candidates={filtered}
                variant="full"
                onView={onOpenCandidate}
              />
              <div className="hr-table-footer">
                <span>
                  Showing {filtered.length} of {candidates.length} candidate
                  {candidates.length === 1 ? "" : "s"}
                  {hasActiveFilters ? " after filters" : ""}
                </span>
                <span className="hr-table-hint">
                  <Icon name="search" size={13} />
                  Search by name, ID, email, client or role from the top bar
                </span>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
