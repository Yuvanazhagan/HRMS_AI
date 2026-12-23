"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Approvals } from "./_components/Approvals";
import { CandidateForm } from "./_components/CandidateForm";
import { CandidateModal } from "./_components/CandidateModal";
import { CandidatePipeline } from "./_components/CandidatePipeline";
import { DashboardOverview } from "./_components/DashboardOverview";
import { DocumentReview } from "./_components/DocumentReview";
import { Reports } from "./_components/Reports";
import { Settings } from "./_components/Settings";
import { Sidebar } from "./_components/Sidebar";
import { Topbar } from "./_components/Topbar";
import { isWithinRange } from "./_components/utils";
import type {
  Candidate,
  CandidateFormValues,
  DateRange,
  NavId,
  TabId,
} from "./_components/types";

const EMPTY_FORM: CandidateFormValues = {
  name: "",
  mobile: "",
  email: "",
  client: "",
  hiringType: "",
  position: "",
};

async function fetchCandidates(): Promise<Candidate[]> {
  const response = await fetch("/api/candidates", { cache: "no-store" });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  if (!Array.isArray(data)) {
    throw new Error("Unexpected response from the server.");
  }

  return data as Candidate[];
}

function loadErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";
  return `Could not load candidates: ${message}`;
}

export default function Dashboard() {
  const router = useRouter();

  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [referenceTime, setReferenceTime] = useState<number | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [dateRange, setDateRange] = useState<DateRange>("30d");
  const [search, setSearch] = useState("");
  const [filterStage, setFilterStage] = useState("All");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [form, setForm] = useState<CandidateFormValues>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState("");

  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetchCandidates()
      .then((data) => {
        if (cancelled) return;
        setCandidates(data);
        setReferenceTime(Date.now());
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

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const data = await fetchCandidates();
      setCandidates(data);
      setReferenceTime(Date.now());
    } catch (error) {
      setLoadError(loadErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshCandidates = useCallback(async () => {
    try {
      const data = await fetchCandidates();
      setCandidates(data);
      setReferenceTime(Date.now());
      setLoadError(null);
    } catch (error) {
      setLoadError(loadErrorMessage(error));
    }
  }, []);

  const handleWorkflowChanged = useCallback(() => {
    void refreshCandidates();
  }, [refreshCandidates]);

  const rangeCandidates = useMemo(
    () => candidates.filter((candidate) => isWithinRange(candidate, dateRange, referenceTime)),
    [candidates, dateRange, referenceTime],
  );

  const handleDateRangeChange = useCallback((range: DateRange) => {
    setDateRange(range);
    setReferenceTime(Date.now());
  }, []);

  const handleNavigate = useCallback(
    (id: NavId) => {
      setMobileNavOpen(false);
      setActiveTab(id);
      setBanner("");
      if (id === "create") setFormError("");
      if (
        id === "documents" ||
        id === "approvals" ||
        id === "reports" ||
        id === "settings"
      ) {
        setSearch("");
      }
      if (id === "dashboard" || id === "pipeline") {
        void refreshCandidates();
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [refreshCandidates],
  );

  const handleSearchSubmit = useCallback(() => {
    if (activeTab === "documents" || activeTab === "approvals") return;
    if (search.trim()) {
      setActiveTab("pipeline");
      setMobileNavOpen(false);
    }
  }, [activeTab, search]);

  const handleOpenCandidate = useCallback((candidate: Candidate) => {
    setSelectedCandidate(candidate);
    setMobileNavOpen(false);
  }, []);

  const handleCloseCandidate = useCallback(() => {
    setSelectedCandidate(null);
  }, []);

  const handleFormChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    if (formError) setFormError("");
  };

  const handleResetForm = () => {
    setForm(EMPTY_FORM);
    setFormError("");
  };

  const createCandidate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (
      !form.name.trim() ||
      !form.mobile.trim() ||
      !form.email.trim() ||
      !form.client ||
      !form.hiringType ||
      !form.position.trim()
    ) {
      setFormError("Please complete all mandatory fields.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setFormError("Please enter a valid email address.");
      return;
    }

    if (!/^\d{10}$/.test(form.mobile.trim())) {
      setFormError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setSubmitting(true);
    setFormError("");

    try {
      const response = await fetch("/api/candidates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          email: form.email.trim(),
          position: form.position.trim(),
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setFormError(
          data.error || `Could not create candidate (HTTP ${response.status}).`,
        );
        return;
      }

      const candidate = data as Candidate;
      setCandidates((previous) => [
        candidate,
        ...previous.filter((item) => item.id !== candidate.id),
      ]);

      const email = data.welcomeEmail as
        | { status?: string; to?: string; error?: string }
        | undefined;

      let successMessage = `Candidate created successfully! ID: ${candidate.id}`;
      if (email?.status === "sent") {
        successMessage += ` Welcome email sent to ${email.to}.`;
      } else if (email?.status === "failed") {
        successMessage += ` Welcome email could not be sent: ${email.error || "unknown error"}.`;
      }

      setBanner(successMessage);
      setReferenceTime(Date.now());
      setForm(EMPTY_FORM);
      setSearch("");
      setFilterStage("All");
      setActiveTab("pipeline");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setFormError(
        "Could not reach the backend API. Make sure the backend is running on port 7071.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    router.push("/");
  };

  const searchPlaceholder =
    activeTab === "documents"
      ? "Search candidate, ID or document..."
      : activeTab === "approvals"
        ? "Search candidate, ID, stage or approver..."
        : "Search candidates, ID or department...";

  return (
    <div className="hr-app">
      <Sidebar
        activeTab={activeTab}
        candidateCount={candidates.length}
        mobileOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        onNavigate={handleNavigate}
      />

      <div className="hr-main">
        <Topbar
          search={search}
          onSearchChange={setSearch}
          onSearchSubmit={handleSearchSubmit}
          onMenuClick={() => setMobileNavOpen(true)}
          candidates={candidates}
          referenceTime={referenceTime}
          onOpenCandidate={handleOpenCandidate}
          onViewCandidates={() => handleNavigate("pipeline")}
          onLogout={handleLogout}
          placeholder={searchPlaceholder}
        />

        <main className="hr-content">
          {activeTab === "dashboard" && (
            <DashboardOverview
              candidates={rangeCandidates}
              referenceTime={referenceTime}
              dateRange={dateRange}
              onDateRangeChange={handleDateRangeChange}
              search={search}
              onClearSearch={() => setSearch("")}
              loading={loading}
              loadError={loadError}
              onRetry={() => void loadCandidates()}
              onNavigate={(tab) => handleNavigate(tab)}
              onOpenCandidate={handleOpenCandidate}
            />
          )}

          {activeTab === "pipeline" && (
            <CandidatePipeline
              candidates={candidates}
              search={search}
              onClearSearch={() => setSearch("")}
              filterStage={filterStage}
              onFilterStageChange={setFilterStage}
              banner={banner}
              onDismissBanner={() => setBanner("")}
              loading={loading}
              loadError={loadError}
              onRetry={() => void loadCandidates()}
              onCreate={() => handleNavigate("create")}
              onOpenCandidate={handleOpenCandidate}
            />
          )}

          {activeTab === "create" && (
            <CandidateForm
              form={form}
              onChange={handleFormChange}
              onSubmit={createCandidate}
              onReset={handleResetForm}
              onBack={() => handleNavigate("dashboard")}
              submitting={submitting}
              error={formError}
            />
          )}

          {activeTab === "documents" && (
            <DocumentReview
              search={search}
              onClearSearch={() => setSearch("")}
              onChanged={handleWorkflowChanged}
              onNavigate={(tab) => handleNavigate(tab)}
            />
          )}

          {activeTab === "approvals" && (
            <Approvals
              search={search}
              onClearSearch={() => setSearch("")}
              onChanged={handleWorkflowChanged}
              onNavigate={(tab) => handleNavigate(tab)}
            />
          )}

          {activeTab === "reports" && (
            <Reports onNavigate={(tab) => handleNavigate(tab)} />
          )}

          {activeTab === "settings" && <Settings />}
        </main>
      </div>

      <CandidateModal candidate={selectedCandidate} onClose={handleCloseCandidate} />
    </div>
  );
}
