"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { BrandLockup } from "../../_components/BrandLogo";
import { Icon } from "../../_components/Icon";
import type {
  ApprovalItem,
  ApprovalSummary,
  Candidate,
  DocumentSummary,
  ReviewDocument,
  WorkspaceSettings,
} from "../../dashboard/_components/types";
import { CandidateChatbot } from "./CandidateChatbot";
import { CandidatePortalContext, type CandidatePortalContextValue } from "./CandidateContext";
import { CandidateSidebar } from "./CandidateSidebar";
import { CandidateTopbar } from "./CandidateTopbar";
import type { CandidateProfile, CandidateWorkspaceResponse } from "./types";
import {
  clearSessionCandidateId,
  getCandidateSessionServerSnapshot,
  getCandidateSessionSnapshot,
  normalizeProfile,
  subscribeCandidateSession,
} from "./utils";

const emptySubscribe = () => () => {};

/** False during SSR + hydration, true once the client is interactive. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

class WorkspaceFetchError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "WorkspaceFetchError";
    this.status = status;
  }
}

const EMPTY_DOCUMENT_SUMMARY: DocumentSummary = {
  total: 0,
  verified: 0,
  inReview: 0,
  awaitingUpload: 0,
  clarification: 0,
  rejected: 0,
};

const EMPTY_APPROVAL_SUMMARY: ApprovalSummary = {
  total: 0,
  pending: 0,
  approved: 0,
  rejected: 0,
  returned: 0,
};

async function fetchWorkspace(candidateId: string): Promise<CandidateWorkspaceResponse> {
  const response = await fetch(`/api/candidates/${encodeURIComponent(candidateId)}/workspace`, {
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new WorkspaceFetchError(
      data?.error || `Request failed (${response.status})`,
      response.status,
    );
  }
  if (!data?.candidate) {
    throw new WorkspaceFetchError("Unexpected response from the server.", 500);
  }
  return data as CandidateWorkspaceResponse;
}

async function fetchSettingsSafe(): Promise<WorkspaceSettings | null> {
  try {
    const response = await fetch("/api/settings", { cache: "no-store" });
    if (!response.ok) return null;
    const data = await response.json().catch(() => null);
    return (data?.settings as WorkspaceSettings | undefined) ?? null;
  } catch {
    return null;
  }
}

interface CandidateGateProps {
  title: string;
  subtitle: string;
  isError?: boolean;
  onRetry?: () => void;
  onLogin?: () => void;
}

function CandidateGate({ title, subtitle, isError, onRetry, onLogin }: CandidateGateProps) {
  return (
    <div className="hr-app cp-gate">
      <div className="cp-gate-brand">
        <BrandLockup size="md" subtitle="Candidate Portal" />
      </div>
      <div className="cp-gate-card" role="status" aria-live="polite">
        {isError ? (
          <span className="hr-empty-icon">
            <Icon name="circle-alert" size={21} />
          </span>
        ) : (
          <span className="hr-spinner" />
        )}
        <strong>{title}</strong>
        <p>{subtitle}</p>
        {isError && (
          <div className="cp-gate-actions">
            {onRetry && (
              <button type="button" className="hr-btn hr-btn-primary hr-btn-sm" onClick={onRetry}>
                <Icon name="refresh-cw" size={14} />
                Retry
              </button>
            )}
            {onLogin && (
              <button type="button" className="hr-btn hr-btn-ghost hr-btn-sm" onClick={onLogin}>
                Back to Login
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function CandidatePortalShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const sessionId = useSyncExternalStore(
    subscribeCandidateSession,
    getCandidateSessionSnapshot,
    getCandidateSessionServerSnapshot,
  );
  const candidateId = sessionId || null;
  const hydrated = useHydrated();

  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [documents, setDocuments] = useState<ReviewDocument[]>([]);
  const [documentSummary, setDocumentSummary] = useState<DocumentSummary>(EMPTY_DOCUMENT_SUMMARY);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [approvalSummary, setApprovalSummary] = useState<ApprovalSummary>(EMPTY_APPROVAL_SUMMARY);
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [supportQuery, setSupportQuery] = useState("");

  const applyWorkspace = useCallback(
    (workspace: CandidateWorkspaceResponse, settingsValue: WorkspaceSettings | null) => {
      setCandidate(workspace.candidate);
      setDocuments(workspace.documents);
      setDocumentSummary(workspace.documentSummary);
      setApprovals(workspace.approvals);
      setApprovalSummary(workspace.approvalSummary);
      setSettings(settingsValue);
    },
    [],
  );

  useEffect(() => {
    if (!hydrated) return;
    if (!candidateId) {
      router.replace("/candidate/login");
      return;
    }

    let cancelled = false;
    Promise.all([fetchWorkspace(candidateId), fetchSettingsSafe()])
      .then(([workspace, settingsValue]) => {
        if (cancelled) return;
        applyWorkspace(workspace, settingsValue);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof WorkspaceFetchError && err.status === 404) {
          clearSessionCandidateId();
          router.replace("/candidate/login");
          return;
        }
        setError(err instanceof Error ? err.message : "Unknown error");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [hydrated, candidateId, router, applyWorkspace, retryCount]);

  const refresh = useCallback(async () => {
    if (!candidateId) return;
    try {
      const [workspace, settingsValue] = await Promise.all([
        fetchWorkspace(candidateId),
        fetchSettingsSafe(),
      ]);
      applyWorkspace(workspace, settingsValue);
    } catch {
      // Keep the current screen usable if a background refresh fails.
    }
  }, [candidateId, applyWorkspace]);

  const logout = useCallback(() => {
    clearSessionCandidateId();
    router.replace("/candidate/login");
  }, [router]);

  const openChat = useCallback(() => setChatOpen(true), []);

  const profile: CandidateProfile = useMemo(
    () => normalizeProfile(candidate?.personalInfo),
    [candidate?.personalInfo],
  );

  const contextValue = useMemo<CandidatePortalContextValue | null>(() => {
    if (!candidate) return null;
    return {
      candidate,
      profile,
      documents,
      documentSummary,
      approvals,
      approvalSummary,
      settings,
      refresh,
      logout,
      openChat,
      supportQuery,
      setSupportQuery,
    };
  }, [
    candidate,
    profile,
    documents,
    documentSummary,
    approvals,
    approvalSummary,
    settings,
    refresh,
    logout,
    openChat,
    supportQuery,
  ]);

  if (!hydrated) {
    return (
      <CandidateGate
        title="Checking your session…"
        subtitle="Please wait while we verify your candidate access."
      />
    );
  }

  if (!candidateId) {
    return (
      <CandidateGate
        title="Redirecting to candidate login…"
        subtitle="Please sign in with your Candidate ID to continue."
      />
    );
  }

  if (loading) {
    return (
      <CandidateGate
        title="Loading your candidate workspace…"
        subtitle="Fetching your profile, documents and onboarding progress."
      />
    );
  }

  if (error || !candidate || !contextValue) {
    return (
      <CandidateGate
        title="Could not load your workspace"
        subtitle={error || "Please try again or sign in again."}
        isError
        onRetry={() => {
          setLoading(true);
          setError(null);
          setRetryCount((count) => count + 1);
        }}
        onLogin={logout}
      />
    );
  }

  return (
    <CandidatePortalContext.Provider value={contextValue}>
      <div className="hr-app cp-app">
        <CandidateSidebar mobileOpen={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
        <div className="hr-main">
          <CandidateTopbar onMenuClick={() => setMobileNavOpen(true)} />
          <main className="hr-content cp-content">{children}</main>
        </div>
        <CandidateChatbot open={chatOpen} onOpenChange={setChatOpen} />
      </div>
    </CandidatePortalContext.Provider>
  );
}
