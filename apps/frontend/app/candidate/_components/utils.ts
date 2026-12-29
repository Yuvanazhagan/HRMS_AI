import type {
  ApprovalItem,
  ApprovalSummary,
  Candidate,
  DocumentSummary,
  ReviewDocument,
  WorkspaceSettings,
} from "../../dashboard/_components/types";
import {
  summarizeApprovals,
  summarizeDocuments,
} from "../../dashboard/_components/utils";
import type {
  CandidateNotification,
  CandidateProfile,
  EmploymentEntry,
  JourneyStep,
  ProfileSummary,
  SubmissionChecklistItem,
} from "./types";

export const CANDIDATE_SESSION_KEY = "techstar_candidate_id";
export const CANDIDATE_SESSION_EVENT = "techstar:candidate-session";

/* ------------------------------------------------------------------ session */

function notifySessionChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CANDIDATE_SESSION_EVENT));
}

export function getSessionCandidateId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(CANDIDATE_SESSION_KEY);
  } catch {
    return null;
  }
}

export function setSessionCandidateId(candidateId: string): void {
  try {
    window.localStorage.setItem(CANDIDATE_SESSION_KEY, candidateId.trim());
  } catch {
    // localStorage may be unavailable (private/restricted browser contexts).
  }
  notifySessionChange();
}

export function clearSessionCandidateId(): void {
  try {
    window.localStorage.removeItem(CANDIDATE_SESSION_KEY);
  } catch {
    // Ignore storage failures.
  }
  notifySessionChange();
}

export function subscribeCandidateSession(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  window.addEventListener(CANDIDATE_SESSION_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CANDIDATE_SESSION_EVENT, onChange);
  };
}

/** Primitive snapshot for useSyncExternalStore (stable across reads). */
export function getCandidateSessionSnapshot(): string {
  return getSessionCandidateId() ?? "";
}

/** Server + hydration snapshot: keeps the first client render identical to SSR. */
export function getCandidateSessionServerSnapshot(): string {
  return "";
}

/* ------------------------------------------------------------------ profile */

export function emptyEmployment(): EmploymentEntry {
  return {
    company: "",
    designation: "",
    joiningDate: "",
    relievingDate: "",
    experience: "",
    ctc: "",
  };
}

export function emptyProfile(): CandidateProfile {
  return {
    status: "Draft",
    personal: {
      dob: "",
      gender: "",
      alternateMobile: "",
      maritalStatus: "",
      nationality: "Indian",
    },
    education: {
      highestQualification: "",
      specialization: "",
      institution: "",
      yearOfPassing: "",
    },
    employmentType: "",
    employment: [],
    hasPF: "",
    pfDetails: { uan: "", memberId: "", previousEmployer: "" },
    address: {
      line1: "",
      line2: "",
      city: "",
      state: "",
      pincode: "",
      country: "India",
    },
    bgvConsent: false,
  };
}

function asString(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Safely turn candidates.personal_info JSONB into the full editable profile shape. */
export function normalizeProfile(raw: unknown): CandidateProfile {
  const base = emptyProfile();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const root = raw as Record<string, unknown>;
  const personal = asRecord(root.personal);
  const education = asRecord(root.education);
  const pfDetails = asRecord(root.pfDetails);
  const address = asRecord(root.address);

  const rawType = asString(root.employmentType) || asString(root.candidateType);
  const employmentType: CandidateProfile["employmentType"] =
    rawType === "Fresher" || rawType === "Experienced" ? rawType : "";

  const rawEmployment = Array.isArray(root.employment) ? root.employment : [];
  const employment: EmploymentEntry[] = rawEmployment.slice(0, 10).map((item) => {
    const entry = asRecord(item);
    return {
      company: asString(entry.company),
      designation: asString(entry.designation),
      joiningDate: asString(entry.joiningDate),
      relievingDate: asString(entry.relievingDate),
      experience: asString(entry.experience),
      ctc: asString(entry.ctc),
    };
  });

  const rawHasPF = asString(root.hasPF);
  const hasPF: CandidateProfile["hasPF"] =
    rawHasPF === "Yes" ||
    rawHasPF === "No" ||
    rawHasPF === "Not Applicable"
      ? rawHasPF
      : employmentType === "Fresher"
        ? "Not Applicable"
        : "";

  return {
    status: asString(root.status) === "Submitted" ? "Submitted" : "Draft",
    personal: {
      dob: asString(personal.dob),
      gender: asString(personal.gender),
      alternateMobile: asString(personal.alternateMobile),
      maritalStatus: asString(personal.maritalStatus),
      nationality: asString(personal.nationality) || "Indian",
    },
    education: {
      highestQualification: asString(education.highestQualification),
      specialization: asString(education.specialization),
      institution: asString(education.institution),
      yearOfPassing: asString(education.yearOfPassing),
    },
    employmentType,
    employment: employmentType === "Experienced" ? employment : [],
    hasPF,
    pfDetails: {
      uan: asString(pfDetails.uan),
      memberId: asString(pfDetails.memberId),
      previousEmployer: asString(pfDetails.previousEmployer),
    },
    address: {
      line1: asString(address.line1),
      line2: asString(address.line2),
      city: asString(address.city),
      state: asString(address.state),
      pincode: asString(address.pincode),
      country: asString(address.country) || "India",
    },
    bgvConsent: root.bgvConsent === true,
  };
}

export function cloneProfile(profile: CandidateProfile): CandidateProfile {
  return normalizeProfile(profile);
}

export function getProfileSummary(profile: CandidateProfile): ProfileSummary {
  const p = profile.personal;
  const e = profile.education;
  const a = profile.address;

  const personalDone = Boolean(p.dob && p.gender && p.maritalStatus && p.nationality);
  const personalStarted = Boolean(p.dob || p.gender || p.alternateMobile || p.maritalStatus);

  const educationDone = Boolean(e.highestQualification && e.institution && e.yearOfPassing);
  const educationStarted = Boolean(
    e.highestQualification || e.specialization || e.institution || e.yearOfPassing,
  );

  const addressDone = Boolean(a.line1 && a.city && a.state && a.pincode && a.country);
  const addressStarted = Boolean(a.line1 || a.line2 || a.city || a.state || a.pincode);

  let employmentChecksDone = 0;
  const hasEntries = profile.employment.length > 0;
  const entriesValid =
    hasEntries &&
    profile.employment.every(
      (entry) => entry.company && entry.designation && entry.joiningDate && entry.relievingDate,
    );
  if (profile.employmentType === "Fresher") {
    employmentChecksDone = 3;
  } else if (profile.employmentType === "Experienced") {
    if (entriesValid) employmentChecksDone += 1;
    if (profile.hasPF === "Yes" || profile.hasPF === "No") employmentChecksDone += 1;
    const pfValid =
      profile.hasPF === "No" ||
      (profile.hasPF === "Yes" &&
        /^\d{12}$/.test(profile.pfDetails.uan) &&
        profile.pfDetails.memberId.trim().length > 0);
    if (entriesValid && pfValid) employmentChecksDone += 1;
  }
  const employmentDone =
    profile.employmentType === "Fresher" ||
    (profile.employmentType === "Experienced" && employmentChecksDone === 3);
  const employmentStarted = Boolean(
    profile.employmentType ||
      profile.hasPF ||
      profile.pfDetails.uan ||
      profile.pfDetails.memberId ||
      profile.employment.some((entry) => Object.values(entry).some(Boolean)),
  );

  const bgvDone = profile.bgvConsent;

  const checks = [
    Boolean(p.dob),
    Boolean(p.gender),
    Boolean(p.maritalStatus),
    Boolean(e.highestQualification),
    Boolean(e.institution),
    Boolean(e.yearOfPassing),
    employmentChecksDone >= 1,
    employmentChecksDone >= 2,
    employmentChecksDone >= 3,
    Boolean(a.line1),
    Boolean(a.city),
    Boolean(a.state),
    Boolean(a.pincode),
    bgvDone,
  ];
  const submitted = profile.status === "Submitted";
  const percent = submitted ? 100 : Math.round((checks.filter(Boolean).length / checks.length) * 100);

  return {
    percent,
    submitted,
    started:
      personalStarted || educationStarted || employmentStarted || addressStarted || bgvDone || submitted,
    personalStarted,
    personalDone,
    educationStarted,
    educationDone,
    employmentStarted,
    employmentDone,
    addressStarted,
    addressDone,
    bgvDone,
  };
}

export function missingProfileAreas(profile: CandidateProfile): string[] {
  const summary = getProfileSummary(profile);
  const missing: string[] = [];
  if (!summary.personalDone) missing.push("Personal details");
  if (!summary.educationDone) missing.push("Education details");
  if (!summary.employmentDone) missing.push("Employment / PF details");
  if (!summary.addressDone) missing.push("Address details");
  if (!summary.bgvDone) missing.push("BGV consent");
  return missing;
}

/* ------------------------------------------------------------------ progress */

export function getDocumentStatusForCandidate(status: string): {
  label: string;
  tone: "pending" | "progress" | "approved" | "neutral" | "rejected";
  hint: string;
} {
  switch (status) {
    case "STAGED":
      return {
        label: "Upload Pending",
        tone: "pending",
        hint: "Upload this document to start HR verification.",
      };
    case "REVIEW":
    case "VALIDATING":
      return {
        label: "Under Review",
        tone: "progress",
        hint: "Your submission is with the HR/TA team for review. You can re-upload a new version anytime.",
      };
    case "VERIFIED":
      return {
        label: "Verified",
        tone: "approved",
        hint: "Verified by the HR/TA team. Re-upload a new version if the document has changed.",
      };
    case "CLARIFY":
      return {
        label: "Action Needed",
        tone: "pending",
        hint: "HR requested clarification. Review the note and re-upload.",
      };
    case "REJECTED":
      return {
        label: "Re-upload Required",
        tone: "rejected",
        hint: "HR could not accept this file. Upload a new copy with the requested details.",
      };
    case "SUPERSEDED":
      return { label: "Superseded", tone: "neutral", hint: "Replaced by a newer upload." };
    default:
      return { label: status || "Unknown", tone: "neutral", hint: "" };
  }
}

export function canCandidateUpload(doc: ReviewDocument): boolean {
  return doc.status === "STAGED" || doc.status === "CLARIFY" || doc.status === "REJECTED";
}

/** Candidates can upload a new version while a submission is under review or already verified. */
export function canCandidateReupload(doc: ReviewDocument): boolean {
  return doc.status === "REVIEW" || doc.status === "VALIDATING" || doc.status === "VERIFIED";
}

const DOC_PRIORITY: Record<string, number> = {
  CLARIFY: 0,
  REJECTED: 1,
  STAGED: 2,
  REVIEW: 3,
  VALIDATING: 3,
  VERIFIED: 4,
  SUPERSEDED: 5,
};

export function sortDocumentsForCandidate(documents: ReviewDocument[]): ReviewDocument[] {
  return [...documents].sort((a, b) => {
    const priority = (DOC_PRIORITY[a.status] ?? 6) - (DOC_PRIORITY[b.status] ?? 6);
    if (priority !== 0) return priority;
    return a.docLabel.localeCompare(b.docLabel);
  });
}

export function getOverallProgress(
  profile: CandidateProfile,
  documents: ReviewDocument[],
  approvals: ApprovalItem[],
): number {
  const profileSummary = getProfileSummary(profile);
  const docSummary = summarizeDocuments(documents);
  const approvalSummary = summarizeApprovals(approvals);

  const docRatio = docSummary.total > 0 ? docSummary.verified / docSummary.total : 0;
  const approvalRatio =
    approvalSummary.total > 0 ? approvalSummary.approved / approvalSummary.total : 1;

  return Math.round(
    profileSummary.percent * 0.2 + docRatio * 100 * 0.45 + approvalRatio * 100 * 0.35,
  );
}

export function getJourneySteps(
  candidate: Candidate,
  profile: CandidateProfile,
  documents: ReviewDocument[],
  approvals: ApprovalItem[],
): JourneyStep[] {
  const ps = getProfileSummary(profile);
  const ds = summarizeDocuments(documents);
  const as = summarizeApprovals(approvals);

  const profileDone = ps.submitted;
  const docsAtLeastSubmitted = ds.inReview + ds.verified;
  const docsAllSubmitted = ds.total > 0 && docsAtLeastSubmitted === ds.total;
  const docsAllVerified = ds.total > 0 && ds.verified === ds.total;
  const docAttention = ds.clarification + ds.rejected;
  const anyDocActivity =
    ds.inReview + ds.verified + ds.clarification + ds.rejected > 0;
  const approvalsDone = as.total === 0 || as.approved === as.total;
  const approvalAttention = as.rejected + as.returned > 0;
  const allDone =
    candidate.status === "Completed" && profileDone && docsAllVerified && approvalsDone;

  const profileStep: JourneyStep = {
    id: "profile",
    title: "Profile",
    shortTitle: "Profile",
    description: profileDone
      ? "Profile submitted to HR"
      : ps.started
        ? `${ps.percent}% complete — submit when ready`
        : "Complete personal, education & address details",
    status: profileDone ? "completed" : ps.started ? "active" : "pending",
    attention: false,
  };

  const documentsStep: JourneyStep = {
    id: "documents",
    title: "Documents",
    shortTitle: "Documents",
    description: docsAllSubmitted
      ? "All required documents submitted"
      : docAttention > 0
        ? `${docAttention} document${docAttention === 1 ? "" : "s"} need your attention`
        : docsAtLeastSubmitted > 0
          ? `${ds.awaitingUpload} document${ds.awaitingUpload === 1 ? "" : "s"} still to upload`
          : "Upload your required documents",
    status: docsAllSubmitted
      ? "completed"
      : docAttention > 0 || anyDocActivity || profileDone
        ? "active"
        : "pending",
    attention: docAttention > 0,
  };

  const verificationStep: JourneyStep = {
    id: "verification",
    title: "Verification",
    shortTitle: "Verification",
    description: docsAllVerified
      ? "All documents verified by HR"
      : ds.total > 0
        ? `${ds.verified} of ${ds.total} documents verified`
        : "HR verifies your documents after upload",
    status: docsAllVerified
      ? "completed"
      : docsAllSubmitted || anyDocActivity
        ? "active"
        : "pending",
    attention: false,
  };

  const approvalStep: JourneyStep = {
    id: "approval",
    title: "HR Review",
    shortTitle: "HR Review",
    description:
      as.total === 0
        ? "No approval steps required"
        : approvalsDone
          ? "All approval levels cleared"
          : `${as.approved} of ${as.total} approval levels approved`,
    status: approvalsDone
      ? "completed"
      : approvalAttention || as.approved > 0 || docsAllVerified
        ? "active"
        : "pending",
    attention: approvalAttention,
  };

  const joinStep: JourneyStep = {
    id: "join",
    title: "Day One",
    shortTitle: "Day One",
    description: allDone
      ? "You're cleared for Day One"
      : docsAllVerified && approvalsDone
        ? "Submit your profile to complete preboarding"
        : "Complete all steps to be ready for Day One",
    status: allDone
      ? "completed"
      : docsAllVerified && approvalsDone
        ? "active"
        : "pending",
    attention: false,
  };

  return [profileStep, documentsStep, verificationStep, approvalStep, joinStep];
}

export function getSubmissionChecklist(
  profile: CandidateProfile,
  documents: ReviewDocument[],
  approvals: ApprovalItem[],
): SubmissionChecklistItem[] {
  const ps = getProfileSummary(profile);
  const ds = summarizeDocuments(documents);
  const as = summarizeApprovals(approvals);

  const docsAtLeastSubmitted = ds.inReview + ds.verified;
  const docsAllSubmitted = ds.total > 0 && docsAtLeastSubmitted === ds.total;
  const docsAllVerified = ds.total > 0 && ds.verified === ds.total;
  const docsAttention = ds.clarification + ds.rejected;
  const anyDocActivity = docsAtLeastSubmitted + docsAttention > 0;
  const approvalsDone = as.total === 0 || as.approved === as.total;

  return [
    {
      id: "personal",
      label: "Personal Details",
      note: ps.personalDone ? "Completed" : ps.personalStarted ? "In progress" : "Pending",
      status: ps.personalDone ? "completed" : ps.personalStarted ? "progress" : "pending",
    },
    {
      id: "education",
      label: "Education Details",
      note: ps.educationDone ? "Completed" : ps.educationStarted ? "In progress" : "Pending",
      status: ps.educationDone ? "completed" : ps.educationStarted ? "progress" : "pending",
    },
    {
      id: "employment",
      label: "Employment Details",
      note:
        profile.employmentType === "Fresher"
          ? "Not required for freshers"
          : ps.employmentDone
            ? "Completed"
            : ps.employmentStarted
              ? "In progress"
              : "Pending",
      status: ps.employmentDone ? "completed" : ps.employmentStarted ? "progress" : "pending",
    },
    {
      id: "documents",
      label: "Upload Documents",
      note: docsAllSubmitted
        ? "Completed"
        : ds.total === 0
          ? "No documents assigned"
          : docsAttention > 0
            ? `${docsAttention} need${docsAttention === 1 ? "s" : ""} attention`
            : `${ds.awaitingUpload} still to upload`,
      status: docsAllSubmitted
        ? "completed"
        : anyDocActivity || ps.submitted
          ? "progress"
          : "pending",
    },
    {
      id: "review",
      label: "Review & Submit",
      note:
        approvalsDone && docsAllVerified
          ? "Completed"
          : docsAllVerified
            ? "HR approval pending"
            : "Pending document verification",
      status:
        approvalsDone && docsAllVerified
          ? "completed"
          : anyDocActivity || ds.verified > 0
            ? "progress"
            : "pending",
    },
  ];
}

export function getNextAction(steps: JourneyStep[]): { label: string; href: string; text: string } {
  const next = steps.find((step) => step.status !== "completed") ?? steps[steps.length - 1];
  switch (next.id) {
    case "profile":
      return {
        label: "Go to My Profile",
        href: "/candidate/profile",
        text: next.attention ? "Your profile needs attention" : "Next step: complete your profile",
      };
    case "documents":
      return {
        label: next.attention ? "Review Documents" : "Upload Documents",
        href: "/candidate/documents",
        text: next.attention
          ? "A document needs your attention"
          : "Next step: submit your pending documents",
      };
    case "verification":
      return {
        label: "View Documents",
        href: "/candidate/documents",
        text: "Next step: wait for HR document verification",
      };
    case "approval":
      return {
        label: "View Progress",
        href: "/candidate/onboarding-progress",
        text: next.attention
          ? "HR review needs follow-up"
          : "Next step: HR approval workflow",
      };
    default:
      return {
        label: next.status === "completed" ? "View Progress" : "View Progress",
        href: "/candidate/onboarding-progress",
        text: next.status === "completed" ? "You're all set for Day One" : next.description,
      };
  }
}

/* ------------------------------------------------------------------ formatting */

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function formatJoiningDate(value?: string | null): string | null {
  if (!value) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (dateOnly) {
    const month = MONTHS[Number(dateOnly[2]) - 1];
    if (!month) return value;
    return `${Number(dateOnly[3])} ${month} ${dateOnly[1]}`;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return `${parsed.getDate()} ${MONTHS[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

export function getFirstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0];
}

/* ------------------------------------------------------------------ notifications */

export function buildCandidateNotifications(
  candidate: Candidate,
  profile: CandidateProfile,
  documents: ReviewDocument[],
  approvals: ApprovalItem[],
): CandidateNotification[] {
  const ps = getProfileSummary(profile);
  const ds = summarizeDocuments(documents);
  const items: CandidateNotification[] = [];

  if (candidate.status === "Completed" && ps.submitted) {
    items.push({
      id: "ready-to-join",
      text: "You're all set to join!",
      meta: "Preboarding complete",
      tone: "green",
      icon: "circle-check",
      href: "/candidate/onboarding-progress",
    });
  }

  documents
    .filter((doc) => doc.status === "CLARIFY" || doc.status === "REJECTED")
    .slice(0, 3)
    .forEach((doc) => {
      items.push({
        id: `doc-${doc.id}`,
        text:
          doc.status === "CLARIFY"
            ? `${doc.docLabel}: clarification requested`
            : `${doc.docLabel}: re-upload required`,
        meta: doc.reviewNote || "Open Documents to review",
        tone: "amber",
        icon: "circle-alert",
        href: "/candidate/documents",
      });
    });

  if (ds.awaitingUpload > 0) {
    items.push({
      id: "docs-pending-upload",
      text: `${ds.awaitingUpload} document${ds.awaitingUpload === 1 ? "" : "s"} awaiting upload`,
      meta: "Complete your document checklist",
      tone: "amber",
      icon: "file-search",
      href: "/candidate/documents",
    });
  }

  if (!ps.submitted) {
    items.push({
      id: "profile-pending",
      text:
        ps.percent > 0
          ? `Profile ${ps.percent}% complete — submit to HR`
          : "Complete and submit your profile",
      meta: "My Profile",
      tone: "blue",
      icon: "user-round",
      href: "/candidate/profile",
    });
  }

  if (ds.inReview > 0) {
    items.push({
      id: "docs-under-review",
      text: `${ds.inReview} document${ds.inReview === 1 ? "" : "s"} under HR review`,
      meta: "No action needed right now",
      tone: "blue",
      icon: "file-search",
      href: "/candidate/documents",
    });
  }

  if (ps.submitted && ds.verified > 0 && ds.awaitingUpload === 0 && ds.clarification === 0 && ds.rejected === 0) {
    const as = summarizeApprovals(approvals);
    if (as.approved > 0 && as.pending > 0) {
      items.push({
        id: "approvals-progress",
        text: `${as.approved} of ${as.total} approval levels cleared`,
        meta: "HR review is in progress",
        tone: "blue",
        icon: "clock-3",
        href: "/candidate/onboarding-progress",
      });
    }
  }

  return items.slice(0, 5);
}

export function hrContactFromSettings(settings: WorkspaceSettings | null): {
  name: string;
  email: string;
  team: string;
  timezone: string;
} {
  return {
    name: settings?.hrContactName?.trim() || "HR Team",
    email: settings?.hrContactEmail?.trim() || "hr@techstar.ai",
    team: settings?.hrTeamName?.trim() || "HR Team",
    timezone: settings?.timezone || "Asia/Kolkata",
  };
}

export type { ApprovalItem, ApprovalSummary, Candidate, DocumentSummary, ReviewDocument, WorkspaceSettings };
