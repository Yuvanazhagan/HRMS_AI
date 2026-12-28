"use client";

import { createContext, useContext } from "react";
import type {
  ApprovalItem,
  ApprovalSummary,
  Candidate,
  DocumentSummary,
  ReviewDocument,
  WorkspaceSettings,
} from "../../dashboard/_components/types";
import type { CandidateProfile } from "./types";

export interface CandidatePortalContextValue {
  candidate: Candidate;
  profile: CandidateProfile;
  documents: ReviewDocument[];
  documentSummary: DocumentSummary;
  approvals: ApprovalItem[];
  approvalSummary: ApprovalSummary;
  settings: WorkspaceSettings | null;
  refresh: () => Promise<void>;
  logout: () => void;
  openChat: () => void;
  supportQuery: string;
  setSupportQuery: (query: string) => void;
}

export const CandidatePortalContext = createContext<CandidatePortalContextValue | null>(null);

export function useCandidatePortal(): CandidatePortalContextValue {
  const context = useContext(CandidatePortalContext);
  if (!context) {
    throw new Error("useCandidatePortal must be used inside CandidatePortalShell");
  }
  return context;
}
