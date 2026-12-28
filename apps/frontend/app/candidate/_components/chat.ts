import type {
  ApprovalItem,
  Candidate,
  ReviewDocument,
  WorkspaceSettings,
} from "../../dashboard/_components/types";
import type { CandidateProfile } from "./types";
import {
  formatJoiningDate,
  getDocumentStatusForCandidate,
  getFirstName,
  getJourneySteps,
  getNextAction,
  getOverallProgress,
  getProfileSummary,
  hrContactFromSettings,
  missingProfileAreas,
  sortDocumentsForCandidate,
} from "./utils";
import { summarizeApprovals, summarizeDocuments } from "../../dashboard/_components/utils";

export const CHAT_SUGGESTIONS = [
  "What documents are pending?",
  "What is my onboarding progress?",
  "How do I update my profile?",
  "How do I contact HR?",
];

export interface ChatContext {
  candidate: Candidate;
  profile: CandidateProfile;
  documents: ReviewDocument[];
  approvals: ApprovalItem[];
  settings: WorkspaceSettings | null;
}

export function buildGreeting(ctx: ChatContext): string {
  const first = getFirstName(ctx.candidate.name);
  return `Hi ${first}! I'm the TechStar Assistant. I can help with your documents, profile, onboarding progress, approvals and joining details.`;
}

function documentsReply(ctx: ChatContext): string {
  const docs = sortDocumentsForCandidate(ctx.documents);
  const ds = summarizeDocuments(docs);
  if (docs.length === 0) {
    return "No documents have been assigned to you yet. Your HR/TA team will add the required checklist here.";
  }
  const attention = docs.filter((doc) => doc.status === "CLARIFY" || doc.status === "REJECTED");
  const pendingUpload = docs.filter((doc) => doc.status === "STAGED");
  const lines: string[] = [];

  if (attention.length > 0) {
    lines.push(
      `You have ${attention.length} document${attention.length === 1 ? "" : "s"} needing action:`,
      ...attention.map((doc) => `• ${doc.docLabel} — ${getDocumentStatusForCandidate(doc.status).label}`),
    );
  }
  if (pendingUpload.length > 0) {
    lines.push(
      `${attention.length > 0 ? "Still to upload" : `You have ${pendingUpload.length} document${pendingUpload.length === 1 ? "" : "s"} still to upload`}:`,
      ...pendingUpload.map((doc) => `• ${doc.docLabel}`),
    );
  }
  if (lines.length > 0) {
    const hrNote = attention.find((doc) => doc.reviewNote)?.reviewNote;
    const tail = hrNote ? ` Latest HR note: “${hrNote}”.` : "";
    return `${lines.join("\n")}${tail} Open Documents to upload or view the HR notes.`;
  }
  if (ds.inReview > 0) {
    return `All required documents are submitted. ${ds.inReview} document${ds.inReview === 1 ? " is" : "s are"} under HR review and ${ds.verified} of ${ds.total} ${ds.verified === 1 ? "is" : "are"} verified. No action is needed right now.`;
  }
  return `All ${ds.total} required documents are verified. Nothing is pending on your document checklist.`;
}

function profileReply(ctx: ChatContext): string {
  const ps = getProfileSummary(ctx.profile);
  if (ps.submitted) {
    return "Your profile has been submitted to HR and is up to date. If something changes, open My Profile, update the details and save again.";
  }
  const missing = missingProfileAreas(ctx.profile);
  if (ps.percent === 0) {
    return "Your profile is not started yet. Open My Profile to add your personal, education, employment, address and BGV details. It takes about 5 minutes.";
  }
  return `Your profile is ${ps.percent}% complete. Still to finish: ${missing.join(", ")}. Open My Profile to complete it and submit it to HR.`;
}

function progressReply(ctx: ChatContext): string {
  const percent = getOverallProgress(ctx.profile, ctx.documents, ctx.approvals);
  const steps = getJourneySteps(ctx.candidate, ctx.profile, ctx.documents, ctx.approvals);
  const completed = steps.filter((step) => step.status === "completed").length;
  const next = getNextAction(steps);
  return `You're ${percent}% through preboarding (${completed} of ${steps.length} stages completed). ${next.text} — open ${next.label.replace("Go to ", "")} to continue.`;
}

function approvalReply(ctx: ChatContext): string {
  const summary = summarizeApprovals(ctx.approvals);
  const docs = summarizeDocuments(ctx.documents);
  if (summary.total === 0) {
    return "No approval steps are required for you right now.";
  }
  const parts = [
    `${summary.approved} of ${summary.total} approval levels are approved`,
    summary.pending > 0 ? `${summary.pending} pending with HR` : null,
    summary.rejected > 0 ? `${summary.rejected} rejected` : null,
    summary.returned > 0 ? `${summary.returned} returned for changes` : null,
  ].filter(Boolean);
  let reply = `${parts.join(", ")}.`;
  if (docs.verified < docs.total) {
    reply += " Approvals normally complete after all required documents are verified.";
  }
  if (summary.rejected > 0 || summary.returned > 0) {
    reply += " Your HR/TA team will follow up on any returned or rejected step.";
  }
  return reply;
}

function joiningReply(ctx: ChatContext): string {
  const date = formatJoiningDate(ctx.candidate.joiningDate);
  if (date) {
    return `Your recorded joining date is ${date}. Your HR/TA team will share any final Day One instructions closer to the date.`;
  }
  return "Your joining date isn't recorded in the portal yet. Your HR/TA team will confirm it after your profile, documents and approvals are complete.";
}

export function buildAssistantReply(input: string, ctx: ChatContext): string {
  const text = input.trim().toLowerCase();
  const first = getFirstName(ctx.candidate.name);
  const contact = hrContactFromSettings(ctx.settings);

  if (!text) return "Ask me anything about your preboarding — I’m here to help.";
  if (/^(hi|hello|hey|namaste)\b/.test(text)) {
    return `Hi ${first}! I can help with documents, profile, onboarding progress, approvals and joining details. What would you like to check?`;
  }
  if (/\b(thanks|thank you|thankyou)\b/.test(text)) {
    return `You're welcome, ${first}! Let me know if you need anything else.`;
  }
  if (/(document|documents|upload|aadhaar|pan|resume|bgv|education certificate|pending doc)/.test(text)) {
    return documentsReply(ctx);
  }
  if (/(profile|education|address|employment|pf|uan|bgv|personal detail)/.test(text)) {
    return profileReply(ctx);
  }
  if (/(joining|join date|day one|start date|when do i join|when i join)/.test(text)) {
    return joiningReply(ctx);
  }
  if (/(contact|support|human|hr team|reach hr|email hr|help from hr|speak)/.test(text)) {
    return `You can reach ${contact.name} (${contact.team}) at ${contact.email}. You can also open the Support page for FAQs, or ask me about your documents and progress.`;
  }
  if (/(approval|approved|approver|hr review|sign off|signoff)/.test(text)) {
    return approvalReply(ctx);
  }
  if (/(progress|status|complete|completion|next step|how ready|ready to join|percent)/.test(text)) {
    return progressReply(ctx);
  }
  if (/(faq|help|what can you do)/.test(text)) {
    return "I can help with required documents, uploads, profile completion, onboarding progress, approval status and joining details. What would you like to check?";
  }
  const next = getNextAction(getJourneySteps(ctx.candidate, ctx.profile, ctx.documents, ctx.approvals));
  return `I can help with documents, profile, onboarding progress, approvals and joining details. Right now, ${next.text.toLowerCase()}. For anything else, contact ${contact.name} at ${contact.email}.`;
}
