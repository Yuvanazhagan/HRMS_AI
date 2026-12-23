import { BrandLockup } from "../../_components/BrandLogo";
import { Icon, type IconName } from "../../_components/Icon";
import type { NavId, TabId } from "./types";

interface NavItem {
  id: NavId;
  label: string;
  icon: IconName;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "HR Dashboard", icon: "house" },
  { id: "pipeline", label: "Candidates", icon: "users-round" },
  { id: "create", label: "Create Candidate", icon: "user-plus" },
  { id: "documents", label: "Document Review", icon: "file-text" },
  { id: "approvals", label: "Approvals", icon: "circle-check" },
  { id: "reports", label: "Reports", icon: "chart-no-axes-column" },
  { id: "settings", label: "Settings", icon: "settings" },
];

interface SidebarProps {
  activeTab: TabId;
  candidateCount: number;
  mobileOpen: boolean;
  onClose: () => void;
  onNavigate: (id: NavId) => void;
}

export function Sidebar({
  activeTab,
  candidateCount,
  mobileOpen,
  onClose,
  onNavigate,
}: SidebarProps) {
  return (
    <>
      <aside
        className={`hr-sidebar${mobileOpen ? " is-open" : ""}`}
        aria-label="Primary navigation"
      >
        <div className="hr-sidebar-top">
          <BrandLockup />
          <button
            type="button"
            className="hr-sidebar-close"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <nav className="hr-nav">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`hr-nav-item${isActive ? " is-active" : ""}`}
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon name={item.icon} size={19} />
                <span>{item.label}</span>
                {item.id === "pipeline" && (
                  <span className="hr-nav-count">{candidateCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hr-promo">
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
            Smart Preboarding.
            <br />
            Seamless Onboarding.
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
