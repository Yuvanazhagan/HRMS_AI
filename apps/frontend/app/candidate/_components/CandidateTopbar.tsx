"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "../../_components/Icon";
import { getInitials } from "../../dashboard/_components/utils";
import { useCandidatePortal } from "./CandidateContext";
import { buildCandidateNotifications } from "./utils";

interface CandidateTopbarProps {
  onMenuClick: () => void;
}

export function CandidateTopbar({ onMenuClick }: CandidateTopbarProps) {
  const router = useRouter();
  const {
    candidate,
    profile,
    documents,
    approvals,
    supportQuery,
    setSupportQuery,
    logout,
  } = useCandidatePortal();

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const notifications = useMemo(
    () => buildCandidateNotifications(candidate, profile, documents, approvals),
    [candidate, profile, documents, approvals],
  );

  const closeMenus = () => {
    setNotificationsOpen(false);
    setUserMenuOpen(false);
  };

  const goTo = (href: string) => {
    closeMenus();
    router.push(href);
  };

  return (
    <>
      {(notificationsOpen || userMenuOpen) && (
        <button
          type="button"
          className="hr-pop-backdrop"
          aria-label="Close menu"
          onClick={closeMenus}
        />
      )}

      <header className="hr-topbar cp-topbar">
        <button
          type="button"
          className="hr-icon-btn hr-menu-btn"
          onClick={onMenuClick}
          aria-label="Open navigation"
        >
          <Icon name="menu" size={21} />
        </button>

        <form
          className="hr-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            closeMenus();
            router.push("/candidate/support");
          }}
        >
          <Icon name="search" size={18} />
          <input
            value={supportQuery}
            onChange={(event) => setSupportQuery(event.target.value)}
            placeholder="Search help or onboarding steps..."
            aria-label="Search help or onboarding steps"
          />
          {supportQuery && (
            <button
              type="button"
              className="hr-search-clear"
              onClick={() => setSupportQuery("")}
              aria-label="Clear search"
            >
              <Icon name="x" size={14} />
            </button>
          )}
        </form>

        <div className="hr-topbar-right">
          <div className="hr-popover-wrap">
            <button
              type="button"
              className="hr-icon-btn hr-bell"
              aria-label={`Notifications (${notifications.length})`}
              aria-expanded={notificationsOpen}
              onClick={() => {
                setUserMenuOpen(false);
                setNotificationsOpen((open) => !open);
              }}
            >
              <Icon name="bell" size={21} />
              {notifications.length > 0 && (
                <span className="hr-notif-badge">
                  {notifications.length > 9 ? "9+" : notifications.length}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="hr-popover hr-notif-pop" role="dialog" aria-label="Notifications">
                <div className="hr-pop-head">
                  <span>Notifications</span>
                  <span className="hr-pop-count">
                    {notifications.length} update{notifications.length === 1 ? "" : "s"}
                  </span>
                </div>

                {notifications.length === 0 ? (
                  <p className="hr-pop-empty">
                    You&apos;re all caught up. New updates about your profile, documents and
                    approvals will appear here.
                  </p>
                ) : (
                  <div className="hr-notif-list">
                    {notifications.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="hr-notif-item"
                        onClick={() => goTo(item.href)}
                      >
                        <span className={`hr-activity-icon ${item.tone}`}>
                          <Icon name={item.icon} size={14} />
                        </span>
                        <span className="hr-notif-text">
                          <strong>{item.text}</strong>
                          <small>{item.meta}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  className="hr-pop-link"
                  onClick={() => goTo("/candidate/support")}
                >
                  Open Support
                  <Icon name="arrow-right" size={14} />
                </button>
              </div>
            )}
          </div>

          <div className="hr-popover-wrap">
            <button
              type="button"
              className="hr-user-btn"
              aria-label="Account menu"
              aria-expanded={userMenuOpen}
              onClick={() => {
                setNotificationsOpen(false);
                setUserMenuOpen((open) => !open);
              }}
            >
              <span className="hr-avatar">{getInitials(candidate.name)}</span>
              <span className="hr-user-meta">
                <strong>{candidate.name}</strong>
                <small>{candidate.id}</small>
              </span>
              <Icon name="chevron-down" size={16} />
            </button>

            {userMenuOpen && (
              <div className="hr-popover hr-user-pop" role="dialog" aria-label="Account menu">
                <div className="hr-pop-user">
                  <span className="hr-avatar hr-avatar-lg">{getInitials(candidate.name)}</span>
                  <div>
                    <strong>{candidate.name}</strong>
                    <small>{candidate.email}</small>
                  </div>
                </div>
                <button
                  type="button"
                  className="hr-pop-logout"
                  onClick={() => {
                    closeMenus();
                    logout();
                  }}
                >
                  <Icon name="log-out" size={16} />
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
