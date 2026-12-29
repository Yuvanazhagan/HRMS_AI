export interface Candidate {
  id: string;
  name: string;
  mobile: string;
  email: string;
  client: string;
  hiringType: string;
  position: string;
  stage: string;
  status: string;
  createdAt: string;
  createdAtIso?: string;
  updatedAt?: string;
  location?: string;
  joiningDate?: string;
  personalInfo?: unknown;
  documentsTotal?: number;
  documentsVerified?: number;
  documentsInReview?: number;
  documentsPendingUpload?: number;
  approvalsTotal?: number;
  approvalsApproved?: number;
  approvalsPending?: number;
  welcomeEmail?: {
    status?: string;
    to?: string;
    error?: string;
  };
}

export type TabId =
  | "dashboard"
  | "pipeline"
  | "create"
  | "documents"
  | "approvals"
  | "reports"
  | "settings";

export type NavId = TabId;

export type DateRange = "30d" | "month" | "all";

export interface ActivityItem {
  id: string;
  text: string;
  time: string;
  tone: "green" | "blue" | "amber" | "slate";
  icon: "circle-check" | "file-search" | "clock-3" | "user-round";
  candidateId: string;
}

export interface CandidateFormValues {
  name: string;
  mobile: string;
  email: string;
  client: string;
  hiringType: string;
  position: string;
}

/* ------------------------------------------------------------------ Document Review */

export type DocumentStatus =
  | "STAGED"
  | "VALIDATING"
  | "CLARIFY"
  | "REVIEW"
  | "VERIFIED"
  | "SUPERSEDED"
  | "REJECTED";

export type ValidationBand = "HIGH" | "MEDIUM" | "LOW";
export type ValidationCheckStatus = "pass" | "warn" | "fail" | "skipped";

export interface ValidationCheck {
  id: string;
  label: string;
  status: ValidationCheckStatus | string;
  weight: number;
  message: string;
}

export interface ValidationAgentInfo {
  name: string;
  displayName?: string;
  version: string;
  mode?: string;
  models?: { vision?: string; validation?: string } | null;
}

export interface ValidationAiField {
  name: string;
  value: string;
  confidence: number;
}

export interface ValidationAiInfo {
  used: boolean;
  visionModel?: string;
  validationModel?: string;
  visionUsed?: boolean;
  confidence?: number;
  fields?: ValidationAiField[];
  issues?: string[];
  summary?: string;
  error?: string;
  message?: string;
  reason?: string;
  costUsd?: number;
}

export interface ValidationFileInfo {
  name?: string | null;
  contentType?: string | null;
  sizeBytes?: number | null;
  sizeLabel?: string | null;
  kind?: string | null;
  format?: string | null;
  pages?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface DocumentValidationInfo {
  runId?: number | null;
  agent?: ValidationAgentInfo;
  score: number;
  band: ValidationBand | string;
  bandLabel?: string;
  verdict: string;
  suggestedAction?: string;
  summary?: string;
  checks: ValidationCheck[];
  reasons?: string[];
  file?: ValidationFileInfo;
  completedAt?: string;
  ai?: ValidationAiInfo | null;
}

export interface ReviewDocument {
  id: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePosition: string;
  candidateClient: string;
  candidateHiringType: string;
  candidateStatus: string;
  candidateStage: string;
  docType: string;
  docLabel: string;
  version: number;
  status: DocumentStatus | string;
  isRequired: boolean;
  reviewNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  agentConfidence: number | null;
  fileName?: string | null;
  uploadedAt?: string | null;
  candidateNote?: string | null;
  validation?: DocumentValidationInfo | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentSummary {
  total: number;
  verified: number;
  inReview: number;
  awaitingUpload: number;
  clarification: number;
  rejected: number;
}

export interface DocumentsResponse {
  items: ReviewDocument[];
  summary: DocumentSummary;
}

export type DocumentReviewTab =
  | "ALL"
  | "IN_REVIEW"
  | "STAGED"
  | "CLARIFY"
  | "REJECTED"
  | "VERIFIED";

export interface CandidateDocumentGroup {
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePosition: string;
  candidateClient: string;
  candidateHiringType: string;
  candidateStatus: string;
  candidateStage: string;
  docs: ReviewDocument[];
  summary: DocumentSummary;
}

export type DocumentAction =
  | "MARK_RECEIVED"
  | "VERIFY"
  | "REQUEST_CLARIFICATION"
  | "REJECT"
  | "REOPEN";

export interface WorkflowCandidateBrief {
  id: string;
  name: string;
  status: string;
  stage: string;
}

export interface DocumentActionResponse {
  document: ReviewDocument;
  candidate: WorkflowCandidateBrief | null;
}

/* ------------------------------------------------------------------ Approvals */

export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "RETURNED" | "SKIPPED";

export interface ApprovalItem {
  id: number;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePosition: string;
  candidateClient: string;
  candidateHiringType: string;
  candidateStatus: string;
  candidateStage: string;
  level: number;
  levelName: string;
  ownerRole: string;
  ruleReason: string;
  openedAt: string;
  dueAt: string | null;
  status: ApprovalStatus | string;
  decision: string | null;
  comment: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
}

export interface ApprovalSummary {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  returned: number;
}

export interface ApprovalsResponse {
  items: ApprovalItem[];
  summary: ApprovalSummary;
  plan?: ApprovalPlanStep[];
}

export interface ApprovalPlanStep {
  level: number;
  levelName: string;
  ownerRole: string;
  ruleReason: string;
}

export type ApprovalTab = "ALL" | "PENDING" | "APPROVED" | "REJECTED" | "RETURNED";

export interface CandidateApprovalGroup {
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePosition: string;
  candidateClient: string;
  candidateHiringType: string;
  candidateStatus: string;
  candidateStage: string;
  approvals: ApprovalItem[];
  summary: ApprovalSummary;
}

export type ApprovalAction = "APPROVE" | "REJECT" | "RETURN" | "REOPEN";

export interface ApprovalActionResponse {
  approval: ApprovalItem;
  candidate: WorkflowCandidateBrief | null;
  nextApproval: ApprovalItem | null;
}

/* ------------------------------------------------------------------ Settings */

export interface WorkspaceSettings {
  workspaceName: string;
  hrTeamName: string;
  hrContactName: string;
  hrContactEmail: string;
  timezone: string;
  defaultLocation: string;
  joiningCutoff: string;
  defaultSlaProfile: string;
  notifyEmail: boolean;
  notifyApprovals: boolean;
  notifyDocuments: boolean;
  notifyWeeklyDigest: boolean;
}

export interface SettingsResponse {
  settings: WorkspaceSettings;
  defaults: WorkspaceSettings;
  updatedAt: string | null;
  updatedBy: string | null;
}

/* ------------------------------------------------------------------ Reports */

export type ReportRange = "30d" | "month" | "all";

export interface ReportTotals {
  candidates: number;
  completed: number;
  inProgress: number;
  draft: number;
  completionRate: number;
  documentsTotal: number;
  documentsVerified: number;
  documentsInReview: number;
  documentsAwaitingUpload: number;
  documentsClarification: number;
  documentsRejected: number;
  documentVerificationRate: number;
  approvalsTotal: number;
  approvalsPending: number;
  approvalsApproved: number;
  approvalsRejected: number;
  approvalsReturned: number;
}

export interface ReportDocumentsByType {
  docType: string;
  label: string;
  total: number;
  verified: number;
  inReview: number;
  awaiting: number;
  clarification: number;
  rejected: number;
}

export interface ReportSummary {
  range: ReportRange;
  generatedAt: string;
  totals: ReportTotals;
  byStage: { stage: string; count: number }[];
  byClient: { client: string; count: number }[];
  byHiringType: { hiringType: string; count: number }[];
  byMonth: { month: string; label: string; count: number }[];
  documentsByType: ReportDocumentsByType[];
}
