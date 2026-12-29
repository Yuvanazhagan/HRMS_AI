"use client";

import { useMemo, useState } from "react";
import { Icon } from "../../../_components/Icon";
import { useCandidatePortal } from "../../_components/CandidateContext";
import {
  formatJoiningDate,
  getOverallProgress,
  hrContactFromSettings,
  sortDocumentsForCandidate,
} from "../../_components/utils";
import { getInitials as getPersonInitials } from "../../../dashboard/_components/utils";

interface FaqItem {
  question: string;
  answer: string;
}

export default function CandidateSupportPage() {
  const {
    candidate,
    profile,
    documents,
    approvals,
    settings,
    supportQuery,
    setSupportQuery,
    openChat,
  } = useCandidatePortal();

  const [openFaq, setOpenFaq] = useState<string | null>(null);

  const contact = hrContactFromSettings(settings);
  const percent = getOverallProgress(profile, documents, approvals);
  const joiningDate = formatJoiningDate(candidate.joiningDate);

  const faqs = useMemo<FaqItem[]>(() => {
    const sorted = sortDocumentsForCandidate(documents);
    const docLabels = sorted.map((doc) => doc.docLabel).join(", ");
    return [
      {
        question: "Which documents do I need to upload?",
        answer:
          documents.length > 0
            ? `Your checklist currently has ${documents.length} required document${documents.length === 1 ? "" : "s"}: ${docLabels}. Open Documents to upload anything still pending.`
            : "Your HR/TA team will add the required document checklist to your profile. Check the Documents page again shortly or contact HR if you expected documents to be assigned.",
      },
      {
        question: "How do I upload or re-upload a document?",
        answer:
          "Open Documents from the sidebar, choose Upload or Re-upload next to the document, pick a PDF, JPG or PNG file, add an optional note for HR and select Submit for Review. You can preview the selected file before submitting and open View to inspect the uploaded copy. A new version can be re-uploaded at any stage — even while Under Review or Verified — and it goes back to HR for review.",
      },
      {
        question: "What does “Action Needed” or “Re-upload Required” mean?",
        answer:
          "The HR/TA team reviewed your submission and needs clarification or a new copy. Open Documents, read the HR/TA note on the document card and upload the corrected file. Your note and filename are shared with HR for the new review.",
      },
      {
        question: "How do I update my profile?",
        answer:
          "Open My Profile from the sidebar. Update your personal, education, employment, address or BGV details, then choose Save Draft or Submit / Update Profile. Your changes are saved to your candidate record for HR/TA review.",
      },
      {
        question: "How is my onboarding progress calculated?",
        answer: `Progress combines your profile completion (20%), verified documents (45%) and approved HR steps (35%). You are currently at ${percent}%. Open Onboarding Progress to see each stage.`,
      },
      {
        question: "What is my joining date?",
        answer: joiningDate
          ? `Your recorded joining date is ${joiningDate}. Your HR/TA team will share Day One reporting details closer to the date.`
          : "Your joining date isn't recorded in the portal yet. Your HR/TA team will confirm it after your profile, documents and approvals are complete.",
      },
      {
        question: "How long does document verification take?",
        answer:
          "The HR/TA team reviews submitted documents in the order they are received. You can track each document's status on the Documents page and follow updates in the notification bell.",
      },
      {
        question: "How do I contact HR for help?",
        answer: `Reach ${contact.name} (${contact.team}) at ${contact.email}. Keep your Candidate ID ${candidate.id} handy so HR can locate your record quickly.`,
      },
    ];
  }, [documents, percent, joiningDate, contact.name, contact.team, contact.email, candidate.id]);

  const query = supportQuery.trim().toLowerCase();
  const filteredFaqs = useMemo(
    () =>
      query
        ? faqs.filter((faq) => `${faq.question} ${faq.answer}`.toLowerCase().includes(query))
        : faqs,
    [faqs, query],
  );

  const mailtoHref = `mailto:${contact.email}?subject=${encodeURIComponent(
    `Preboarding support — ${candidate.name} (${candidate.id})`,
  )}`;

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">Support</h1>
          <p className="hr-page-sub">
            Find answers, contact your HR team or ask the AI assistant for quick help.
          </p>
        </div>
        <div className="hr-head-actions">
          <button type="button" className="hr-btn hr-btn-primary" onClick={openChat}>
            <Icon name="bot" size={16} />
            Chat with AI Assistant
          </button>
        </div>
      </div>

      <div className="cp-support-layout">
        <section className="hr-card cp-faq-card" aria-label="Frequently asked questions">
          <div className="hr-card-head">
            <h2 className="hr-card-title">
              <Icon name="life-buoy" size={19} />
              Frequently Asked Questions
            </h2>
            <span className="hr-pill neutral">
              {filteredFaqs.length} of {faqs.length} article{faqs.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="cp-faq-search-wrap">
            <div className="hr-input-wrap">
              <Icon name="search" size={17} />
              <input
                className="hr-input cp-faq-input"
                value={supportQuery}
                onChange={(event) => setSupportQuery(event.target.value)}
                placeholder="Search help articles — documents, profile, progress..."
                aria-label="Search help articles"
              />
              {supportQuery && (
                <button
                  type="button"
                  className="cp-faq-clear"
                  onClick={() => setSupportQuery("")}
                  aria-label="Clear FAQ search"
                >
                  <Icon name="x" size={14} />
                </button>
              )}
            </div>
          </div>

          {filteredFaqs.length === 0 ? (
            <div className="hr-empty cp-faq-empty">
              <span className="hr-empty-icon">
                <Icon name="search" size={21} />
              </span>
              <strong>No help articles match “{supportQuery.trim()}”</strong>
              <p>
                Try a different word, ask the AI Assistant, or contact {contact.name} directly.
              </p>
              <button
                type="button"
                className="hr-btn hr-btn-ghost hr-btn-sm"
                onClick={() => setSupportQuery("")}
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="cp-faq-list">
              {filteredFaqs.map((faq) => {
                const isOpen = openFaq === faq.question;
                return (
                  <div key={faq.question} className={`cp-faq-item${isOpen ? " is-open" : ""}`}>
                    <button
                      type="button"
                      className="cp-faq-question"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : faq.question)}
                    >
                      <span>{faq.question}</span>
                      <Icon name="chevron-down" size={17} />
                    </button>
                    {isOpen && <p className="cp-faq-answer">{faq.answer}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="cp-support-side">
          <section className="hr-card cp-hr-card" aria-label="HR support contact">
            <svg
              className="cp-help-art"
              viewBox="0 0 420 300"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <circle cx="372" cy="42" r="110" fill="#ffffff" opacity=".3" />
              <path
                d="M70 300 C 150 214 292 200 420 250 L420 300 Z"
                fill="#bfe2ac"
                opacity=".55"
              />
              <circle cx="342" cy="232" r="52" fill="#a9d693" opacity=".4" />
            </svg>

            <div className="cp-hr-card-content">
              <span className="cp-help-icon">
                <Icon name="life-buoy" size={22} />
              </span>
              <h2>Need Help?</h2>
              <p>
                Contact HR Support for any queries about your preboarding process. Quote your
                Candidate ID so the team can find your record quickly.
              </p>

              <div className="cp-hr-person">
                <span className="hr-avatar hr-avatar-lg">{getPersonInitials(contact.name)}</span>
                <div>
                  <strong>{contact.name}</strong>
                  <small>
                    {contact.team} · {contact.timezone}
                  </small>
                </div>
              </div>

              <a className="cp-hr-email" href={mailtoHref}>
                <Icon name="mail" size={16} />
                {contact.email}
              </a>

              <div className="cp-hr-actions">
                <a className="hr-btn hr-btn-primary" href={mailtoHref}>
                  <Icon name="send" size={15} />
                  Email HR Support
                </a>
                <button type="button" className="hr-btn hr-btn-ghost" onClick={openChat}>
                  <Icon name="bot" size={15} />
                  Ask AI Assistant
                </button>
              </div>

              <div className="cp-hr-id">
                <span>Your Candidate ID</span>
                <strong>{candidate.id}</strong>
              </div>
            </div>
          </section>

          <section className="hr-card cp-ai-card" aria-label="AI assistant">
            <div className="cp-ai-card-head">
              <span className="cp-ai-avatar">
                <Icon name="bot" size={20} />
              </span>
              <div>
                <h2>TechStar AI Assistant</h2>
                <p>
                  <span className="cp-ai-dot" aria-hidden="true" />
                  UI preview · Backend connection coming later
                </p>
              </div>
            </div>
            <p className="cp-ai-copy">
              Ask quick questions about your pending documents, profile completion, onboarding
              progress, approvals or joining details. Preview answers use your live preboarding
              data.
            </p>
            <div className="cp-ai-prompts" aria-hidden="true">
              <span>“What documents are pending?”</span>
              <span>“What is my onboarding progress?”</span>
            </div>
            <button type="button" className="hr-btn hr-btn-primary cp-ai-open" onClick={openChat}>
              <Icon name="message-circle" size={16} />
              Open AI Assistant
            </button>
          </section>
        </div>
      </div>
    </>
  );
}
