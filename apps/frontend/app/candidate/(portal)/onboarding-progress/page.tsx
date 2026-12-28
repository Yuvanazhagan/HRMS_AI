import CandidateProgressPage from "./OnboardingProgressClient";

// The portal shell gates children on the signed-in candidate (loaded in the browser),
// so this segment is allowed to wait for the client session before rendering.
export const instant = false;

export default function CandidateOnboardingProgressRoute() {
  return <CandidateProgressPage />;
}
