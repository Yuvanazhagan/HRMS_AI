"use client";

import { useMemo, useState } from "react";
import { Icon } from "../../_components/Icon";
import { buildActivities } from "./utils";
import type { Candidate } from "./types";

interface TopbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: () => void;
  onMenuClick: () => void;
  candidates: Candidate[];
  referenceTime: number | null;
  onOpenCandidate: (candidate: Candidate) => void;
  onViewCandidates: () => void;
  onLogout: () => void;
  placeholder?: string;
}

export function Topbar({
  search,
  onSearchChange,
  onSearchSubmit,
  onMenuClick,
  candidates,
  referenceTime,
  onOpenCandidate,
  onViewCandidates,
  onLogout,
  placeholder = "Search candidates, ID or department...",
}: TopbarProps) {
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const activities = useMemo(
    () => buildActivities(candidates, 5, referenceTime),
    [candidates, referenceTime],
  );
  const candidateById = useMemo(
    () => new Map(candidates.map((candidate) => [candidate.id, candidate])),
    [candidates],
  );

  const closeMenus = () => {
    setNotificationsOpen(false);
    setUserMenuOpen(false);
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

      <header className="hr-topbar">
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
            onSearchSubmit();
          }}
        >
          <Icon name="search" size={18} />
          <input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
          />
          {search && (
            <button
              type="button"
              className="hr-search-clear"
              onClick={() => onSearchChange("")}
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
              aria-label={`Notifications (${activities.length})`}
              aria-expanded={notificationsOpen}
              onClick={() => {
                setUserMenuOpen(false);
                setNotificationsOpen((open) => !open);
              }}
            >
              <Icon name="bell" size={21} />
              {activities.length > 0 && (
                <span className="hr-notif-badge">
                  {activities.length > 9 ? "9+" : activities.length}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="hr-popover hr-notif-pop" role="dialog" aria-label="Notifications">
                <div className="hr-pop-head">
                  <span>Recent activity</span>
                  <span className="hr-pop-count">
                    {activities.length} update{activities.length === 1 ? "" : "s"}
                  </span>
                </div>

                {activities.length === 0 ? (
                  <p className="hr-pop-empty">
                    No activity yet. New candidates will appear here.
                  </p>
                ) : (
                  <div className="hr-notif-list">
                    {activities.map((activity) => {
                      const candidate = candidateById.get(activity.candidateId);
                      return (
                        <button
                          key={activity.id}
                          type="button"
                          className="hr-notif-item"
                          onClick={() => {
                            closeMenus();
                            if (candidate) onOpenCandidate(candidate);
                          }}
                        >
                          <span className={`hr-activity-icon ${activity.tone}`}>
                            <Icon name={activity.icon} size={14} />
                          </span>
                          <span className="hr-notif-text">
                            <strong>{activity.text}</strong>
                            <small>{activity.time}</small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  className="hr-pop-link"
                  onClick={() => {
                    closeMenus();
                    onViewCandidates();
                  }}
                >
                  View all candidates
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
              <span className="hr-avatar">RM</span>
              <span className="hr-user-meta">
                <strong>Ravi Menon</strong>
                <small>HR Team</small>
              </span>
              <Icon name="chevron-down" size={16} />
            </button>

            {userMenuOpen && (
              <div className="hr-popover hr-user-pop" role="dialog" aria-label="Account menu">
                <div className="hr-pop-user">
                  <span className="hr-avatar hr-avatar-lg">RM</span>
                  <div>
                    <strong>Ravi Menon</strong>
                    <small>HR Team · Administrator</small>
                  </div>
                </div>
                <button type="button" className="hr-pop-logout" onClick={onLogout}>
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
