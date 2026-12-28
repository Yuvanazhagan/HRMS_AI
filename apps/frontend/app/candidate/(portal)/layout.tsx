import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CandidatePortalShell } from "../_components/CandidatePortalShell";

export const metadata: Metadata = {
  title: "Candidate Portal | TechStar Preboarding",
  description:
    "Track your TechStar Preboarding progress, complete your profile, upload documents and prepare for Day One.",
};

export default function CandidatePortalLayout({ children }: { children: ReactNode }) {
  return <CandidatePortalShell>{children}</CandidatePortalShell>;
}
