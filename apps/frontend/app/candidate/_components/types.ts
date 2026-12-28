import type {
  ApprovalItem,
  ApprovalSummary,
  Candidate,
  DocumentSummary,
  ReviewDocument,
  WorkspaceSettings,
} from "../../dashboard/_components/types";

export interface EmploymentEntry {
  company: string;
  designation: string;
  joiningDate: string;
  relievingDate: string;
  experience: string;
  ctc: string;
}

export interface CandidateProfile {
  status: "Draft" | "Submitted";
  personal: {
    dob: string;
    gender: string;
    alternateMobile: string;
    maritalStatus: string;
    nationality: string;
  };
  education: {
    highestQualification: string;
    specialization: string;
    institution: string;
    yearOfPassing: string;
  };
  employmentType: "Fresher" | "Experienced" | "";
  employment: EmploymentEntry[];
  hasPF: "Yes" | "No" | "Not Applicable" | "";
  pfDetails: {
    uan: string;
    memberId: string;
    previousEmployer: string;
  };
  address: {
    line1: string;
    line2: string;
    city: string;
    state: string;
    pincode: string;
    country: string;
  };
  bgvConsent: boolean;
}

export interface CandidateWorkspaceResponse {
  candidate: Candidate;
  documents: ReviewDocument[];
  documentSummary: DocumentSummary;
  approvals: ApprovalItem[];
  approvalSummary: ApprovalSummary;
}

export interface CandidateSettingsResponse {
  settings: WorkspaceSettings;
  defaults: WorkspaceSettings;
}

export interface ProfileSummary {
  percent: number;
  submitted: boolean;
  started: boolean;
  personalStarted: boolean;
  personalDone: boolean;
  educationStarted: boolean;
  educationDone: boolean;
  employmentStarted: boolean;
  employmentDone: boolean;
  addressStarted: boolean;
  addressDone: boolean;
  bgvDone: boolean;
}

export type JourneyStatus = "completed" | "active" | "pending";

export interface JourneyStep {
  id: "profile" | "documents" | "verification" | "approval" | "join";
  title: string;
  shortTitle: string;
  description: string;
  status: JourneyStatus;
  attention: boolean;
}

export interface SubmissionChecklistItem {
  id: string;
  label: string;
  note: string;
  status: "completed" | "progress" | "pending";
}

export interface CandidateNotification {
  id: string;
  text: string;
  meta: string;
  tone: "green" | "blue" | "amber" | "slate";
  icon: "circle-check" | "file-search" | "clock-3" | "user-round" | "circle-alert";
  href: string;
}
