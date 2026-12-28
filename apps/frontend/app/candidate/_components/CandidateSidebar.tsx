"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLockup } from "../../_components/BrandLogo";
import { Icon, type IconName } from "../../_components/Icon";
import { useCandidatePortal } from "./CandidateContext";

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/candidate/dashboard", label: "My Dashboard", icon: "house" },
  { href: "/candidate/profile", label: "My Profile", icon: "user-round" },
  { href: "/candidate/documents", label: "Documents", icon: "file-text" },
  { href: "/candidate/onboarding-progress", label: "Onboarding Progress", icon: "chart-no-axes-column" },
  { href: "/candidate/support", label: "Support", icon: "life-buoy" },
];

interface CandidateSidebarProps {
  mobileOpen: boolean;
  onClose: () => void;
}

export function CandidateSidebar({ mobileOpen, onClose }: CandidateSidebarProps) {
  const pathname = usePathname();
  const { documents, openChat } = useCandidatePortal();

  const documentsNeedAction = documents.filter((doc) =>
    ["STAGED", "CLARIFY", "REJECTED"].includes(doc.status),
  ).length;

  const isActive = (href: string) =>
    pathname === href || (href !== "/candidate/dashboard" && pathname.startsWith(`${href}/`));

  return (
    <>
      <aside
        className={`hr-sidebar cp-sidebar${mobileOpen ? " is-open" : ""}`}
        aria-label="Candidate portal navigation"
      >
        <div className="hr-sidebar-top">
          <BrandLockup subtitle="Candidate Portal" />
          <button
            type="button"
            className="hr-sidebar-close"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <nav className="hr-nav" aria-label="Candidate pages">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`hr-nav-item cp-nav-link${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={onClose}
              >
                <Icon name={item.icon} size={19} />
                <span>{item.label}</span>
                {item.href === "/candidate/documents" && documentsNeedAction > 0 && (
                  <span
                    className="hr-nav-count"
                    title={`${documentsNeedAction} document${documentsNeedAction === 1 ? "" : "s"} need your attention`}
                  >
                    {documentsNeedAction}
                  </span>
                )}
              </Link>
            );
          })}

          <button
            type="button"
            className="hr-nav-item cp-nav-link cp-ai-nav"
            onClick={() => {
              onClose();
              openChat();
            }}
          >
            <Icon name="bot" size={19} />
            <span>AI Assistant</span>
            <span className="hr-nav-count">Preview</span>
          </button>
        </nav>

        <div className="hr-promo cp-promo">
          <svg
            className="hr-promo-art"
            viewBox="0 0 236 154"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0 154 C 40 112 92 105 144 128 C 180 143 210 138 236 118 L236 154 Z"
              fill="#c6e6b4"
              opacity=".55"
            />
            <path
              d="M92 154 C 128 120 181 113 236 132 L236 154 Z"
              fill="#b2db9d"
              opacity=".5"
            />
            <circle cx="196" cy="36" r="38" fill="#ffffff" opacity=".24" />
          </svg>
          <span className="hr-promo-icon">
            <Icon name="rocket" size={19} />
          </span>
          <p className="hr-promo-title">
            Welcome to TechStar.
            <br />
            Let&apos;s get you Day-One ready.
          </p>
        </div>
      </aside>

      {mobileOpen && (
        <button
          type="button"
          className="hr-sidebar-backdrop"
          onClick={onClose}
          aria-label="Close navigation"
        />
      )}
    </>
  );
}
