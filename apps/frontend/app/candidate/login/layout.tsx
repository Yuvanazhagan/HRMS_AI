import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Candidate Login | TechStar Preboarding",
  description:
    "Sign in to TechStar Preboarding with your Candidate ID to complete your profile, upload documents and track onboarding progress.",
};

export default function CandidateLoginLayout({ children }: LayoutProps<"/candidate/login">) {
  return children;
}
