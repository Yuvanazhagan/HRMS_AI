import { Icon } from "../../_components/Icon";
import type { JourneyStep } from "./types";

function statusLabel(step: JourneyStep): string {
  if (step.status === "completed") return "Completed";
  if (step.attention) return "Action Needed";
  if (step.status === "active") return "In Progress";
  return "Pending";
}

function pillTone(step: JourneyStep): string {
  if (step.status === "completed") return "approved";
  if (step.attention) return "pending";
  if (step.status === "active") return "progress";
  return "neutral";
}

function markerContent(step: JourneyStep, index: number) {
  if (step.status === "completed") return <Icon name="check" size={15} />;
  if (step.attention) return <Icon name="circle-alert" size={14} />;
  return index + 1;
}

interface CandidateJourneyProps {
  steps: JourneyStep[];
  variant?: "horizontal" | "vertical";
}

export function CandidateJourney({ steps, variant = "horizontal" }: CandidateJourneyProps) {
  if (variant === "vertical") {
    return (
      <ol className="cp-journey-vertical">
        {steps.map((step, index) => (
          <li
            key={step.id}
            className={`cp-jv-step is-${step.status}${step.attention ? " is-attention" : ""}`}
          >
            <div className="cp-jv-marker">{markerContent(step, index)}</div>
            <div className="cp-jv-body">
              <div className="cp-jv-top">
                <strong>{step.title}</strong>
                <span className={`hr-pill hr-pill-${pillTone(step)}`}>{statusLabel(step)}</span>
              </div>
              <p>{step.description}</p>
            </div>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <div className="cp-journey-h">
      {steps.map((step, index) => (
        <div
          key={step.id}
          className={`cp-jh-step is-${step.status}${step.attention ? " is-attention" : ""}`}
        >
          <div className="cp-jh-track">
            <span className="cp-jh-marker">{markerContent(step, index)}</span>
            {index < steps.length - 1 && (
              <span className={`cp-jh-line${step.status === "completed" ? " is-done" : ""}`} />
            )}
          </div>
          <strong className="cp-jh-title">{step.shortTitle}</strong>
          <span className="cp-jh-status">{statusLabel(step)}</span>
        </div>
      ))}
    </div>
  );
}
