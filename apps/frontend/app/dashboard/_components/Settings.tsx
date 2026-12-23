"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "../../_components/Icon";
import { formatDateTime } from "./utils";
import type { SettingsResponse, WorkspaceSettings } from "./types";

interface Notice {
  tone: "success" | "info";
  text: string;
}

const TIMEZONES = [
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" },
  { value: "Asia/Dubai", label: "Asia/Dubai (GST)" },
  { value: "UTC", label: "UTC" },
  { value: "Europe/London", label: "Europe/London" },
  { value: "America/New_York", label: "America/New_York" },
];

const SLA_OPTIONS = [
  { value: "STANDARD", label: "Standard — regular joining timeline" },
  { value: "FAST_TRACK", label: "Fast Track — joining within 48 hours" },
  { value: "EXPRESS", label: "Express — same-day or urgent joining" },
];

async function fetchSettings(): Promise<SettingsResponse> {
  const response = await fetch("/api/settings", { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  if (!data?.settings || !data?.defaults) {
    throw new Error("Unexpected response from the server.");
  }
  return data as SettingsResponse;
}

function loadErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";
  return `Could not load settings: ${message}`;
}

export function Settings() {
  const [form, setForm] = useState<WorkspaceSettings | null>(null);
  const [saved, setSaved] = useState<WorkspaceSettings | null>(null);
  const [defaults, setDefaults] = useState<WorkspaceSettings | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [updatedBy, setUpdatedBy] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let cancelled = false;

    fetchSettings()
      .then((data) => {
        if (cancelled) return;
        setForm(data.settings);
        setSaved(data.settings);
        setDefaults(data.defaults);
        setUpdatedAt(data.updatedAt);
        setUpdatedBy(data.updatedBy);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(loadErrorMessage(error));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setFormError("");
    setNotice(null);
    try {
      const data = await fetchSettings();
      setForm(data.settings);
      setSaved(data.settings);
      setDefaults(data.defaults);
      setUpdatedAt(data.updatedAt);
      setUpdatedBy(data.updatedBy);
    } catch (error) {
      setLoadError(loadErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  const dirty = Boolean(form && saved && JSON.stringify(form) !== JSON.stringify(saved));

  const updateField = <K extends keyof WorkspaceSettings>(key: K, value: WorkspaceSettings[K]) => {
    setForm((previous) => (previous ? { ...previous, [key]: value } : previous));
    if (formError) setFormError("");
    if (notice) setNotice(null);
  };

  const handleResetDefaults = () => {
    if (!defaults) return;
    setForm(defaults);
    setFormError("");
    setNotice({
      tone: "info",
      text: "Defaults loaded into the form. Click Save Changes to apply them for everyone.",
    });
  };

  const handleDiscard = () => {
    if (!saved) return;
    setForm(saved);
    setFormError("");
    setNotice(null);
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form || saving) return;

    setSaving(true);
    setFormError("");
    setNotice(null);

    try {
      const response = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, actor: "Ravi Menon" }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setFormError(data.error || `Could not save settings (HTTP ${response.status}).`);
        return;
      }

      const result = data as SettingsResponse;
      setForm(result.settings);
      setSaved(result.settings);
      if (result.defaults) setDefaults(result.defaults);
      setUpdatedAt(result.updatedAt);
      setUpdatedBy(result.updatedBy);
      setNotice({ tone: "success", text: "Settings saved successfully for all HR/TA users." });
    } catch {
      setFormError(
        "Could not reach the backend API. Make sure the backend is running on port 7071.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">Settings</h1>
          <p className="hr-page-sub">
            Manage workspace details, preboarding defaults and HR team notifications.
          </p>
        </div>
        {!loading && form && (
          <span className={`hr-save-state${dirty ? " is-dirty" : ""}`}>
            <i aria-hidden="true" />
            {dirty ? "Unsaved changes" : "All changes saved"}
          </span>
        )}
      </div>

      {loadError && (
        <div className="hr-banner hr-banner-error" role="alert">
          <Icon name="circle-alert" size={18} />
          <span>{loadError}</span>
          <button
            type="button"
            className="hr-btn hr-btn-ghost hr-btn-sm"
            onClick={() => void reload()}
          >
            <Icon name="refresh-cw" size={14} />
            Retry
          </button>
        </div>
      )}

      {loading || !form ? (
        !loading && !form ? null : (
          <div className="hr-card hr-loading-panel" role="status" aria-live="polite">
            <span className="hr-spinner" />
            <div>
              <strong>Loading workspace settings…</strong>
              <p>Fetching saved HR/TA preferences.</p>
            </div>
          </div>
        )
      ) : (
        <form className="hr-settings-layout" onSubmit={handleSave}>
          <div className="hr-settings-col">
            {notice && (
              <div
                className={`hr-banner ${
                  notice.tone === "success" ? "hr-banner-success" : "hr-banner-info"
                }`}
                role="status"
              >
                <Icon
                  name={notice.tone === "success" ? "circle-check" : "info"}
                  size={18}
                />
                <span>{notice.text}</span>
                <button
                  type="button"
                  className="hr-banner-close"
                  onClick={() => setNotice(null)}
                  aria-label="Dismiss message"
                >
                  <Icon name="x" size={15} />
                </button>
              </div>
            )}

            <section className="hr-card hr-settings-card">
              <div className="hr-form-section-head">
                <span className="hr-form-section-icon">
                  <Icon name="building-2" size={18} />
                </span>
                <div>
                  <h2>Workspace Details</h2>
                  <p>Identity and regional defaults shown across the HR/TA workspace.</p>
                </div>
              </div>

              <div className="hr-form-grid">
                <div className="hr-field">
                  <label className="hr-label" htmlFor="settings-workspace-name">
                    Workspace Name <span className="hr-req">*</span>
                  </label>
                  <div className="hr-input-wrap">
                    <Icon name="building-2" size={17} />
                    <input
                      id="settings-workspace-name"
                      className="hr-input"
                      value={form.workspaceName}
                      onChange={(event) => updateField("workspaceName", event.target.value)}
                      placeholder="TechStar Preboarding"
                      maxLength={60}
                      required
                    />
                  </div>
                </div>

                <div className="hr-field">
                  <label className="hr-label" htmlFor="settings-hr-team-name">
                    HR Team Name <span className="hr-req">*</span>
                  </label>
                  <div className="hr-input-wrap">
                    <Icon name="users-round" size={17} />
                    <input
                      id="settings-hr-team-name"
                      className="hr-input"
                      value={form.hrTeamName}
                      onChange={(event) => updateField("hrTeamName", event.target.value)}
                      placeholder="HR Team"
                      maxLength={60}
                      required
                    />
                  </div>
                </div>

                <div className="hr-field">
                  <label className="hr-label" htmlFor="settings-timezone">
                    Timezone <span className="hr-req">*</span>
                  </label>
                  <div className="hr-input-wrap hr-select-wrap">
                    <Icon name="globe" size={17} />
                    <select
                      id="settings-timezone"
                      className="hr-input hr-select"
                      value={form.timezone}
                      onChange={(event) => updateField("timezone", event.target.value)}
                    >
                      {TIMEZONES.map((zone) => (
                        <option key={zone.value} value={zone.value}>
                          {zone.label}
                        </option>
                      ))}
                    </select>
                    <Icon name="chevron-down" size={15} />
                  </div>
                </div>

                <div className="hr-field">
                  <label className="hr-label" htmlFor="settings-location">
                    Default Work Location <span className="hr-req">*</span>
                  </label>
                  <div className="hr-input-wrap">
                    <Icon name="map-pin" size={17} />
                    <input
                      id="settings-location"
                      className="hr-input"
                      value={form.defaultLocation}
                      onChange={(event) => updateField("defaultLocation", event.target.value)}
                      placeholder="Hyderabad"
                      maxLength={80}
                      required
                    />
                  </div>
                </div>
              </div>
            </section>

            <section className="hr-card hr-settings-card">
              <div className="hr-form-section-head">
                <span className="hr-form-section-icon">
                  <Icon name="clipboard-check" size={18} />
                </span>
                <div>
                  <h2>HR Contact &amp; Preboarding Defaults</h2>
                  <p>Who candidates hear from and which SLA expectation applies by default.</p>
                </div>
              </div>

              <div className="hr-form-grid">
                <div className="hr-field">
                  <label className="hr-label" htmlFor="settings-contact-name">
                    HR Contact Name <span className="hr-req">*</span>
                  </label>
                  <div className="hr-input-wrap">
                    <Icon name="user-round" size={17} />
                    <input
                      id="settings-contact-name"
                      className="hr-input"
                      value={form.hrContactName}
                      onChange={(event) => updateField("hrContactName", event.target.value)}
                      placeholder="Ravi Menon"
                      maxLength={80}
                      required
                    />
                  </div>
                </div>

                <div className="hr-field">
                  <label className="hr-label" htmlFor="settings-contact-email">
                    HR Contact Email <span className="hr-req">*</span>
                  </label>
                  <div className="hr-input-wrap">
                    <Icon name="mail" size={17} />
                    <input
                      id="settings-contact-email"
                      className="hr-input"
                      type="email"
                      value={form.hrContactEmail}
                      onChange={(event) => updateField("hrContactEmail", event.target.value)}
                      placeholder="hr@techstar.ai"
                      maxLength={120}
                      required
                    />
                  </div>
                </div>

                <div className="hr-field">
                  <label className="hr-label" htmlFor="settings-cutoff">
                    Default Joining Cutoff <span className="hr-req">*</span>
                  </label>
                  <div className="hr-input-wrap">
                    <Icon name="clock-3" size={17} />
                    <input
                      id="settings-cutoff"
                      className="hr-input"
                      type="time"
                      value={form.joiningCutoff}
                      onChange={(event) => updateField("joiningCutoff", event.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="hr-field">
                  <label className="hr-label" htmlFor="settings-sla-profile">
                    Default SLA Profile <span className="hr-req">*</span>
                  </label>
                  <div className="hr-input-wrap hr-select-wrap">
                    <Icon name="target" size={17} />
                    <select
                      id="settings-sla-profile"
                      className="hr-input hr-select"
                      value={form.defaultSlaProfile}
                      onChange={(event) => updateField("defaultSlaProfile", event.target.value)}
                    >
                      {SLA_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <Icon name="chevron-down" size={15} />
                  </div>
                </div>
              </div>

              <p className="hr-settings-note">
                <Icon name="info" size={14} />
                Joining cutoff uses a 24-hour clock. The SLA profile sets the default turnaround
                expectation for new preboarding records.
              </p>
            </section>
          </div>

          <div className="hr-settings-col">
            <section className="hr-card hr-settings-card">
              <div className="hr-form-section-head">
                <span className="hr-form-section-icon">
                  <Icon name="bell" size={18} />
                </span>
                <div>
                  <h2>Notifications</h2>
                  <p>Choose which preboarding updates are shared with the HR/TA team.</p>
                </div>
              </div>

              <div className="hr-toggle-list">
                <label className="hr-toggle-row">
                  <span className="hr-toggle-text">
                    <strong>Email notifications</strong>
                    <span>Send candidate and preboarding updates by email.</span>
                  </span>
                  <span className="hr-toggle">
                    <input
                      type="checkbox"
                      checked={form.notifyEmail}
                      onChange={(event) => updateField("notifyEmail", event.target.checked)}
                      aria-label="Email notifications"
                    />
                    <span className="hr-toggle-track">
                      <span className="hr-toggle-thumb" />
                    </span>
                  </span>
                </label>

                <label className="hr-toggle-row">
                  <span className="hr-toggle-text">
                    <strong>Approval updates</strong>
                    <span>Alerts when approval steps are decided or awaiting action.</span>
                  </span>
                  <span className="hr-toggle">
                    <input
                      type="checkbox"
                      checked={form.notifyApprovals}
                      onChange={(event) => updateField("notifyApprovals", event.target.checked)}
                      aria-label="Approval updates"
                    />
                    <span className="hr-toggle-track">
                      <span className="hr-toggle-thumb" />
                    </span>
                  </span>
                </label>

                <label className="hr-toggle-row">
                  <span className="hr-toggle-text">
                    <strong>Document review alerts</strong>
                    <span>Notify HR when documents are uploaded, clarified or rejected.</span>
                  </span>
                  <span className="hr-toggle">
                    <input
                      type="checkbox"
                      checked={form.notifyDocuments}
                      onChange={(event) => updateField("notifyDocuments", event.target.checked)}
                      aria-label="Document review alerts"
                    />
                    <span className="hr-toggle-track">
                      <span className="hr-toggle-thumb" />
                    </span>
                  </span>
                </label>

                <label className="hr-toggle-row">
                  <span className="hr-toggle-text">
                    <strong>Weekly digest</strong>
                    <span>A weekly summary of pipeline, documents and approvals.</span>
                  </span>
                  <span className="hr-toggle">
                    <input
                      type="checkbox"
                      checked={form.notifyWeeklyDigest}
                      onChange={(event) =>
                        updateField("notifyWeeklyDigest", event.target.checked)
                      }
                      aria-label="Weekly digest"
                    />
                    <span className="hr-toggle-track">
                      <span className="hr-toggle-thumb" />
                    </span>
                  </span>
                </label>
              </div>
            </section>

            <section className="hr-card hr-settings-actions">
              <h2 className="hr-card-title">
                <Icon name="save" size={19} />
                Save Changes
              </h2>
              <p>Saved settings apply to every HR/TA user in this workspace.</p>

              <button
                type="submit"
                className="hr-btn hr-btn-primary hr-settings-save"
                disabled={!dirty || saving}
              >
                {saving ? (
                  <>
                    <span className="hr-spinner hr-spinner-sm" />
                    Saving…
                  </>
                ) : (
                  <>
                    <Icon name="check" size={16} />
                    Save Changes
                  </>
                )}
              </button>

              <div className="hr-settings-secondary">
                <button
                  type="button"
                  className="hr-btn hr-btn-ghost hr-btn-sm"
                  onClick={handleResetDefaults}
                  disabled={!defaults || saving}
                >
                  <Icon name="refresh-cw" size={14} />
                  Restore defaults
                </button>
                {dirty && (
                  <button
                    type="button"
                    className="hr-btn hr-btn-ghost hr-btn-sm"
                    onClick={handleDiscard}
                    disabled={saving}
                  >
                    Discard changes
                  </button>
                )}
              </div>

              {formError && (
                <div className="hr-form-error" role="alert">
                  <Icon name="circle-alert" size={17} />
                  <span>{formError}</span>
                </div>
              )}

              <p className="hr-settings-meta">
                <Icon name="info" size={14} />
                Last updated {updatedAt ? formatDateTime(updatedAt) : "—"}
                {updatedBy ? ` by ${updatedBy}` : ""}
              </p>
            </section>
          </div>
        </form>
      )}
    </>
  );
}
