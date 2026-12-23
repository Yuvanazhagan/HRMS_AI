"use client";

import { Icon } from "../../_components/Icon";
import { formatDate, getCandidateProgress, getStatusDisplay } from "./utils";
import type { Candidate } from "./types";

interface CandidatesTableProps {
  candidates: Candidate[];
  variant: "recent" | "full";
  onView: (candidate: Candidate) => void;
}

export function CandidatesTable({ candidates, variant, onView }: CandidatesTableProps) {
  const isFull = variant === "full";

  return (
    <div className="hr-table-scroll">
      <table className={`hr-table ${isFull ? "hr-table-full" : "hr-table-recent"}`}>
        <colgroup>
          {(isFull
            ? ["14%", "17.5%", "9%", "13%", "12%", "12.5%", "12%", "10%"]
            : ["14%", "17.5%", "9%", "12.5%", "11.5%", "12.5%", "12.5%", "10.5%"]
          ).map((width, index) => (
            <col key={index} style={{ width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Candidate Name</th>
            <th scope="col">Email</th>
            {isFull ? (
              <>
                <th scope="col">Client</th>
                <th scope="col">Position</th>
                <th scope="col">Stage</th>
              </>
            ) : (
              <>
                <th scope="col">Client</th>
                <th scope="col">Position</th>
                <th scope="col">Created Date</th>
              </>
            )}
            <th scope="col">Status</th>
            <th scope="col">Progress</th>
            <th scope="col" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {candidates.map((candidate) => {
            const status = getStatusDisplay(candidate.status);
            const progress = getCandidateProgress(candidate);

            return (
              <tr key={candidate.id}>
                <td>
                  <div className="hr-cand-name">{candidate.name}</div>
                  {isFull && <div className="hr-cand-id">{candidate.id}</div>}
                </td>
                <td className="hr-cell-muted">{candidate.email}</td>
                {isFull ? (
                  <td>
                    <div className="hr-cell-strong">{candidate.client}</div>
                    <div className="hr-cell-sub">{candidate.hiringType}</div>
                  </td>
                ) : (
                  <td className="hr-cell-strong">{candidate.client}</td>
                )}
                <td className="hr-cell-strong hr-cell-position">{candidate.position}</td>
                {isFull ? (
                  <td className="hr-cell-muted hr-nowrap">{candidate.stage}</td>
                ) : (
                  <td className="hr-cell-muted hr-nowrap">{formatDate(candidate)}</td>
                )}
                <td>
                  <span className={`hr-pill hr-pill-${status.tone}`}>{status.label}</span>
                </td>
                <td>
                  <div className="hr-progress-cell">
                    <div
                      className="hr-progress-track"
                      role="progressbar"
                      aria-valuenow={progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${candidate.name} preboarding progress`}
                    >
                      <span style={{ width: `${progress}%` }} />
                    </div>
                    <span className="hr-progress-value">{progress}%</span>
                  </div>
                </td>
                <td>
                  <div className="hr-row-actions">
                    <button
                      type="button"
                      className="hr-view-btn"
                      onClick={() => onView(candidate)}
                    >
                      View
                    </button>
                    <button
                      type="button"
                      className="hr-more-btn"
                      aria-label={`Open details for ${candidate.name}`}
                      onClick={() => onView(candidate)}
                    >
                      <Icon name="ellipsis" size={18} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
