import type {
  ActivityItem,
  ApprovalItem,
  ApprovalSummary,
  ApprovalTab,
  Candidate,
  DateRange,
  DocumentReviewTab,
  DocumentSummary,
  DocumentValidationInfo,
  ReviewDocument,
} from "./types";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const DAY_MS = 24 * 60 * 60 * 1000;

export interface StatusDisplay {
  label: string;
  tone: "pending" | "progress" | "approved" | "neutral";
}

/** Friendly labels for the underlying backend status values. */
export function getStatusDisplay(status: string): StatusDisplay {
  switch (status) {
    case "Draft":
      return { label: "Documents Pending", tone: "pending" };
    case "In Progress":
      return { label: "In Progress", tone: "progress" };
    case "Completed":
      return { label: "Approved", tone: "approved" };
    default:
      return { label: status || "Unknown", tone: "neutral" };
  }
}

/** Fallback progress derived from the candidate's status. */
function getStatusProgress(status: string): number {
  switch (status) {
    case "Completed":
      return 100;
    case "In Progress":
      return 70;
    case "Draft":
      return 40;
    default:
      return 50;
  }
}

/**
 * Real preboarding progress: verified required documents + approved approval
 * levels divided by all required documents + approval levels. Falls back to
 * the status-based estimate for older records without workflow counters.
 */
export function getCandidateProgress(candidate: Candidate): number {
  const totalUnits = (candidate.documentsTotal ?? 0) + (candidate.approvalsTotal ?? 0);
  if (totalUnits > 0) {
    const completedUnits =
      (candidate.documentsVerified ?? 0) + (candidate.approvalsApproved ?? 0);
    return Math.max(0, Math.min(100, Math.round((completedUnits / totalUnits) * 100)));
  }
  return getStatusProgress(candidate.status);
}

export function getCandidateDate(candidate: Candidate): Date | null {
  const raw = candidate.createdAtIso || candidate.updatedAt;
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(candidate.createdAt || "");
  if (match) {
    return new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
  }
  return null;
}

export function formatDate(candidate: Candidate): string {
  const date = getCandidateDate(candidate);
  if (!date) return candidate.createdAt || "—";
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/**
 * `nowMs` is captured on the client after data loads so rendering never reads
 * the current clock directly (Next.js prerenders Client Components).
 */
export function isWithinRange(
  candidate: Candidate,
  range: DateRange,
  nowMs: number | null,
): boolean {
  if (range === "all") return true;
  if (nowMs == null) return true;
  const date = getCandidateDate(candidate);
  if (!date) return true;

  const now = new Date(nowMs);
  if (range === "month") {
    return (
      date.getUTCFullYear() === now.getUTCFullYear() &&
      date.getUTCMonth() === now.getUTCMonth()
    );
  }

  return date.getTime() >= nowMs - 30 * DAY_MS;
}

export function countRecentCandidates(
  candidates: Candidate[],
  days = 30,
  nowMs: number | null = null,
): number {
  if (nowMs == null) return 0;
  const cutoff = nowMs - days * DAY_MS;
  return candidates.filter((candidate) => {
    const date = getCandidateDate(candidate);
    return date ? date.getTime() >= cutoff : false;
  }).length;
}

export function matchesSearch(candidate: Candidate, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;

  const haystack = [
    candidate.name,
    candidate.id,
    candidate.email,
    candidate.mobile,
    candidate.client,
    candidate.hiringType,
    candidate.position,
    candidate.stage,
    candidate.status,
    getStatusDisplay(candidate.status).label,
  ]
    .join(" ")
    .toLowerCase();

  return haystack.includes(needle);
}

export function formatRelativeTime(
  value?: string,
  nowMs: number | null = null,
): string {
  if (!value) return "";
  let date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (!match) return value;
    date = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  }

  if (nowMs == null) {
    return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  }

  const diffMs = nowMs - date.getTime();
  if (diffMs < 60 * 1000) return "Just now";
  const minutes = Math.floor(diffMs / (60 * 1000));
  if (minutes < 60) return `${minutes} min${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function statusCounts(candidates: Candidate[]) {
  return candidates.reduce(
    (acc, candidate) => {
      if (candidate.status === "Completed") acc.completed += 1;
      else if (candidate.status === "In Progress") acc.inProgress += 1;
      else if (candidate.status === "Draft") acc.awaiting += 1;
      else acc.other += 1;
      return acc;
    },
    { completed: 0, inProgress: 0, awaiting: 0, other: 0 },
  );
}

export function averageProgress(candidates: Candidate[]): number {
  if (!candidates.length) return 0;
  const total = candidates.reduce((sum, candidate) => sum + getCandidateProgress(candidate), 0);
  return Math.round(total / candidates.length);
}

/**
 * Builds the 4-week progress chart.
 * The final "Current Period" point is the real average preboarding progress;
 * earlier points use an illustrative ramp so the trend stays readable while
 * the backend only stores current status.
 */
export function buildProgressSeries(avg: number) {
  if (avg <= 0) {
    return { current: [0, 0, 0, 0], previous: [0, 0, 0, 0] };
  }
  const currentCurve = [0.45, 0.68, 0.86, 1];
  const previousCurve = [0.28, 0.48, 0.7, 0.84];
  return {
    current: currentCurve.map((factor) => Math.round(avg * factor)),
    previous: previousCurve.map((factor) => Math.round(avg * factor)),
  };
}

export type WorkflowTone = "pending" | "progress" | "approved" | "neutral" | "rejected" | "returned";

export interface WorkflowStatusDisplay {
  label: string;
  tone: WorkflowTone;
}

export function getDocumentStatusDisplay(status: string): WorkflowStatusDisplay {
  switch (status) {
    case "STAGED":
      return { label: "Awaiting Upload", tone: "neutral" };
    case "REVIEW":
    case "VALIDATING":
      return { label: "In Review", tone: "progress" };
    case "CLARIFY":
      return { label: "Clarification", tone: "pending" };
    case "VERIFIED":
      return { label: "Verified", tone: "approved" };
    case "REJECTED":
      return { label: "Rejected", tone: "rejected" };
    case "SUPERSEDED":
      return { label: "Superseded", tone: "neutral" };
    default:
      return { label: status || "Unknown", tone: "neutral" };
  }
}

export function matchesDocumentTab(status: string, tab: DocumentReviewTab): boolean {
  switch (tab) {
    case "IN_REVIEW":
      return status === "REVIEW" || status === "VALIDATING";
    case "STAGED":
      return status === "STAGED";
    case "CLARIFY":
      return status === "CLARIFY";
    case "REJECTED":
      return status === "REJECTED";
    case "VERIFIED":
      return status === "VERIFIED";
    default:
      return true;
  }
}

export function getApprovalStatusDisplay(status: string): WorkflowStatusDisplay {
  switch (status) {
    case "PENDING":
      return { label: "Pending", tone: "pending" };
    case "APPROVED":
      return { label: "Approved", tone: "approved" };
    case "REJECTED":
      return { label: "Rejected", tone: "rejected" };
    case "RETURNED":
      return { label: "Returned", tone: "returned" };
    case "SKIPPED":
      return { label: "Skipped", tone: "neutral" };
    default:
      return { label: status || "Unknown", tone: "neutral" };
  }
}

export function summarizeDocuments(items: ReviewDocument[]): DocumentSummary {
  return items.reduce<DocumentSummary>(
    (summary, item) => {
      summary.total += 1;
      if (item.status === "VERIFIED") summary.verified += 1;
      else if (item.status === "REVIEW" || item.status === "VALIDATING") summary.inReview += 1;
      else if (item.status === "STAGED") summary.awaitingUpload += 1;
      else if (item.status === "CLARIFY") summary.clarification += 1;
      else if (item.status === "REJECTED") summary.rejected += 1;
      return summary;
    },
    { total: 0, verified: 0, inReview: 0, awaitingUpload: 0, clarification: 0, rejected: 0 },
  );
}

export function getAgentConfidenceDisplay(
  value: number | null | undefined,
): WorkflowStatusDisplay {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return { label: "Awaiting Agent Validation", tone: "neutral" };
  }
  const percent = Math.round(value * 100);
  if (percent >= 85) {
    return { label: `Agent confidence ${percent}%`, tone: "approved" };
  }
  if (percent >= 60) {
    return { label: `Agent confidence ${percent}%`, tone: "pending" };
  }
  return { label: `Agent confidence ${percent}%`, tone: "rejected" };
}

export function matchesApprovalTab(status: string, tab: ApprovalTab): boolean {
  if (tab === "ALL") return true;
  return status === tab;
}

export function summarizeApprovals(items: ApprovalItem[]): ApprovalSummary {
  return items.reduce<ApprovalSummary>(
    (summary, item) => {
      if (item.status === "SKIPPED") return summary;
      summary.total += 1;
      if (item.status === "PENDING") summary.pending += 1;
      else if (item.status === "APPROVED") summary.approved += 1;
      else if (item.status === "REJECTED") summary.rejected += 1;
      else if (item.status === "RETURNED") summary.returned += 1;
      return summary;
    },
    { total: 0, pending: 0, approved: 0, rejected: 0, returned: 0 },
  );
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatShortDate(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function buildActivities(
  candidates: Candidate[],
  limit = 5,
  nowMs: number | null = null,
): ActivityItem[] {
  return [...candidates]
    .sort((a, b) => {
      const aTime = new Date(a.updatedAt || a.createdAtIso || 0).getTime() || 0;
      const bTime = new Date(b.updatedAt || b.createdAtIso || 0).getTime() || 0;
      return bTime - aTime;
    })
    .slice(0, limit)
    .map((candidate) => {
      const time = formatRelativeTime(
        candidate.updatedAt || candidate.createdAtIso || candidate.createdAt,
        nowMs,
      );

      if (candidate.status === "Completed") {
        return {
          id: `${candidate.id}-completed`,
          text: `${candidate.name} is ready to join`,
          time,
          tone: "green",
          icon: "circle-check",
          candidateId: candidate.id,
        };
      }
      if (candidate.status === "In Progress") {
        return {
          id: `${candidate.id}-progress`,
          text: `${candidate.name}'s documents are under review`,
          time,
          tone: "blue",
          icon: "file-search",
          candidateId: candidate.id,
        };
      }
      if (candidate.status === "Draft") {
        return {
          id: `${candidate.id}-draft`,
          text: `${candidate.name} is awaiting document upload`,
          time,
          tone: "amber",
          icon: "clock-3",
          candidateId: candidate.id,
        };
      }
      return {
        id: `${candidate.id}-update`,
        text: `${candidate.name}'s profile was updated`,
        time,
        tone: "blue",
        icon: "user-round",
        candidateId: candidate.id,
      };
    });
}

/* ------------------------------------------------------------------ AI validation */

export function getValidationTone(
  band?: string | null,
): "approved" | "pending" | "rejected" | "neutral" {
  if (band === "HIGH") return "approved";
  if (band === "MEDIUM") return "pending";
  if (band === "LOW") return "rejected";
  return "neutral";
}

export function getValidationBandLabel(validation?: DocumentValidationInfo | null): string {
  if (!validation) return "";
  if (validation.bandLabel) return validation.bandLabel;
  if (validation.band === "HIGH") return "High";
  if (validation.band === "MEDIUM") return "Medium";
  if (validation.band === "LOW") return "Low";
  return validation.band || "";
}

export function getValidationActionLabel(validation?: DocumentValidationInfo | null): string {
  switch (validation?.suggestedAction) {
    case "VERIFY":
      return "AI suggests verifying";
    case "MANUAL_REVIEW":
      return "AI suggests manual review";
    case "REQUEST_CLARIFICATION":
      return "AI suggests clarification / re-upload";
    default:
      return "AI pre-check complete";
  }
}

/** 0..1 confidence from the stored agent_confidence column, falling back to validation details. */
export function getDocumentAgentConfidence(doc: ReviewDocument): number | null {
  if (typeof doc.agentConfidence === "number" && !Number.isNaN(doc.agentConfidence)) {
    return doc.agentConfidence;
  }
  if (doc.validation && typeof doc.validation.score === "number") {
    return doc.validation.score / 100;
  }
  return null;
}

export function isLowConfidenceDoc(doc: ReviewDocument): boolean {
  const value = getDocumentAgentConfidence(doc);
  return value !== null && value < 0.6;
}

/** Which validation engine produced this result: local rules or hybrid AI (with model names). */
export function getValidationAgentSource(
  validation?: DocumentValidationInfo | null,
): string {
  const agent = validation?.agent;
  if (!agent) return "Local rules (no external AI)";
  if (agent.mode && agent.mode !== "local-rules") {
    const vision = validation?.ai?.visionModel || agent.models?.vision;
    const validator = validation?.ai?.validationModel || agent.models?.validation;
    if (vision && validator) {
      return `${vision} (image reading) + ${validator} (validation)`;
    }
    return "Hybrid AI pre-check";
  }
  return "Local rules (no external AI)";
}

/** Shown when hybrid AI was configured but skipped/failed and local rules were used instead. */
export function getValidationAiFallbackNote(
  validation?: DocumentValidationInfo | null,
): string | null {
  const ai = validation?.ai;
  if (!ai || ai.used) return null;
  const reason = ai.error || ai.message;
  if (!reason) return null;
  return `AI step not used: ${reason}`;
}
