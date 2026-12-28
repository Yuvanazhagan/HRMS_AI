"use client";

import { useState } from "react";
import { Icon } from "../../../_components/Icon";
import { useCandidatePortal } from "../../_components/CandidateContext";
import type { CandidateProfile, EmploymentEntry } from "../../_components/types";
import {
  cloneProfile,
  emptyEmployment,
  getProfileSummary,
} from "../../_components/utils";

type SaveMode = "Draft" | "Submitted";

interface Notice {
  tone: "success" | "info";
  text: string;
}

const GENDER_OPTIONS = ["Male", "Female", "Other", "Prefer not to say"];
const MARITAL_OPTIONS = ["Single", "Married", "Other"];

export default function CandidateProfilePage() {
  const { candidate, profile, refresh } = useCandidatePortal();

  const [form, setForm] = useState<CandidateProfile>(() => cloneProfile(profile));
  const [saved, setSaved] = useState<CandidateProfile>(() => cloneProfile(profile));
  const [saving, setSaving] = useState<SaveMode | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const summary = getProfileSummary(dirty ? { ...form, status: "Draft" as const } : form);

  const clearMessages = () => {
    if (errors.length) setErrors([]);
    if (notice) setNotice(null);
  };

  const updatePersonal = (field: keyof CandidateProfile["personal"], value: string) => {
    setForm((prev) => ({ ...prev, personal: { ...prev.personal, [field]: value } }));
    clearMessages();
  };

  const updateEducation = (field: keyof CandidateProfile["education"], value: string) => {
    setForm((prev) => ({ ...prev, education: { ...prev.education, [field]: value } }));
    clearMessages();
  };

  const updateAddress = (field: keyof CandidateProfile["address"], value: string) => {
    setForm((prev) => ({ ...prev, address: { ...prev.address, [field]: value } }));
    clearMessages();
  };

  const updatePF = (field: keyof CandidateProfile["pfDetails"], value: string) => {
    setForm((prev) => ({ ...prev, pfDetails: { ...prev.pfDetails, [field]: value } }));
    clearMessages();
  };

  const updateEmployment = (
    index: number,
    field: keyof EmploymentEntry,
    value: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      employment: prev.employment.map((entry, entryIndex) =>
        entryIndex === index ? { ...entry, [field]: value } : entry,
      ),
    }));
    clearMessages();
  };

  const addEmployment = () => {
    setForm((prev) => ({ ...prev, employment: [...prev.employment, emptyEmployment()] }));
    clearMessages();
  };

  const removeEmployment = (index: number) => {
    setForm((prev) => ({
      ...prev,
      employment: prev.employment.filter((_, entryIndex) => entryIndex !== index),
    }));
    clearMessages();
  };

  const chooseEmploymentType = (type: "Fresher" | "Experienced") => {
    setForm((prev) => {
      if (type === "Fresher") {
        return {
          ...prev,
          employmentType: "Fresher",
          employment: [],
          hasPF: "Not Applicable",
          pfDetails: { uan: "", memberId: "", previousEmployer: "" },
        };
      }
      return {
        ...prev,
        employmentType: "Experienced",
        employment: prev.employment.length > 0 ? prev.employment : [emptyEmployment()],
        hasPF: prev.hasPF === "Not Applicable" ? "" : prev.hasPF,
      };
    });
    clearMessages();
  };

  const choosePF = (value: "Yes" | "No") => {
    setForm((prev) => ({
      ...prev,
      hasPF: value,
      pfDetails:
        value === "No"
          ? { uan: "", memberId: "", previousEmployer: "" }
          : prev.pfDetails,
    }));
    clearMessages();
  };

  const discardChanges = () => {
    setForm(cloneProfile(saved));
    setErrors([]);
    setNotice(null);
  };

  const saveProfile = async (status: SaveMode) => {
    if (saving) return;
    setSaving(status);
    setErrors([]);
    setNotice(null);

    const payload: CandidateProfile = { ...cloneProfile(form), status };

    try {
      const response = await fetch(`/api/candidates/${encodeURIComponent(candidate.id)}/profile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: payload, actor: candidate.name }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const list: string[] = Array.isArray(data.errors) && data.errors.length > 0
          ? data.errors
          : [data.error || `Could not save profile (HTTP ${response.status}).`];
        setErrors(list);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const normalized = cloneProfile(data.profile as CandidateProfile);
      setForm(normalized);
      setSaved(normalized);
      setNotice({
        tone: "success",
        text:
          normalized.status === "Submitted"
            ? "Profile submitted to HR successfully."
            : "Profile draft saved.",
      });
      await refresh();
    } catch {
      setErrors([
        "Could not reach the backend API. Make sure the backend is running on port 7071.",
      ]);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(null);
    }
  };

  const completionItems = [
    { label: "Personal details", done: summary.personalDone },
    { label: "Education details", done: summary.educationDone },
    {
      label: "Employment details",
      done: summary.employmentDone,
      note: form.employmentType === "Fresher" ? "Not required for freshers" : undefined,
    },
    { label: "Address details", done: summary.addressDone },
    { label: "BGV consent", done: summary.bgvDone },
  ];

  return (
    <>
      <div className="hr-page-head">
        <div>
          <h1 className="hr-page-title">My Profile</h1>
          <p className="hr-page-sub">
            Keep your personal, education, employment and address details up to date for HR
            verification.
          </p>
        </div>
        <span className={`hr-save-state${dirty ? " is-dirty" : ""}`}>
          <i aria-hidden="true" />
          {dirty
            ? "Unsaved changes"
            : saved.status === "Submitted"
              ? "Profile submitted"
              : "All changes saved"}
        </span>
      </div>

      {errors.length > 0 && (
        <div className="hr-banner hr-banner-error cp-error-banner" role="alert">
          <Icon name="circle-alert" size={18} />
          <div>
            <strong>Please fix the following before saving:</strong>
            <ul>
              {errors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            className="hr-banner-close"
            onClick={() => setErrors([])}
            aria-label="Dismiss errors"
          >
            <Icon name="x" size={15} />
          </button>
        </div>
      )}

      {notice && (
        <div
          className={`hr-banner ${
            notice.tone === "success" ? "hr-banner-success" : "hr-banner-info"
          }`}
          role="status"
        >
          <Icon name={notice.tone === "success" ? "circle-check" : "info"} size={18} />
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

      <div className="hr-settings-layout cp-profile-layout">
        <div className="hr-settings-col">
          <section className="hr-card cp-record-card" aria-label="Candidate record from HR">
            <div className="hr-card-head">
              <h2 className="hr-card-title">
                <Icon name="badge-check" size={19} />
                Candidate Record
              </h2>
              <span className="hr-pill neutral">Managed by HR / TA</span>
            </div>
            <div className="cp-record-grid">
              <div className="cp-record-item">
                <span>Candidate ID</span>
                <strong>{candidate.id}</strong>
              </div>
              <div className="cp-record-item">
                <span>Full Name</span>
                <strong>{candidate.name}</strong>
              </div>
              <div className="cp-record-item">
                <span>Email</span>
                <strong>{candidate.email}</strong>
              </div>
              <div className="cp-record-item">
                <span>Mobile</span>
                <strong>{candidate.mobile}</strong>
              </div>
              <div className="cp-record-item">
                <span>Position</span>
                <strong>{candidate.position}</strong>
              </div>
              <div className="cp-record-item">
                <span>Client / Hiring</span>
                <strong>
                  {candidate.client} · {candidate.hiringType}
                </strong>
              </div>
            </div>
            <p className="cp-record-note">
              <Icon name="info" size={14} />
              These details come from your HR/TA candidate record. Contact HR if anything needs
              correction.
            </p>
          </section>

          <section className="hr-card hr-settings-card">
            <div className="hr-form-section-head">
              <span className="hr-form-section-icon">
                <Icon name="user-round" size={18} />
              </span>
              <div>
                <h2>Personal Details</h2>
                <p>Basic details used for your preboarding record and background verification.</p>
              </div>
            </div>

            <div className="hr-form-grid">
              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-dob">
                  Date of Birth <span className="hr-req">*</span>
                </label>
                <input
                  id="profile-dob"
                  className="hr-input cp-input"
                  type="date"
                  value={form.personal.dob}
                  onChange={(event) => updatePersonal("dob", event.target.value)}
                />
              </div>

              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-gender">
                  Gender <span className="hr-req">*</span>
                </label>
                <div className="hr-input-wrap hr-select-wrap">
                  <select
                    id="profile-gender"
                    className="hr-input cp-input hr-select"
                    value={form.personal.gender}
                    onChange={(event) => updatePersonal("gender", event.target.value)}
                  >
                    <option value="">Select Gender</option>
                    {GENDER_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  <Icon name="chevron-down" size={15} />
                </div>
              </div>

              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-alt-mobile">
                  Alternate Mobile
                </label>
                <input
                  id="profile-alt-mobile"
                  className="hr-input cp-input"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="10-digit alternate number"
                  value={form.personal.alternateMobile}
                  onChange={(event) =>
                    updatePersonal("alternateMobile", event.target.value.replace(/\D/g, ""))
                  }
                />
              </div>

              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-marital">
                  Marital Status <span className="hr-req">*</span>
                </label>
                <div className="hr-input-wrap hr-select-wrap">
                  <select
                    id="profile-marital"
                    className="hr-input cp-input hr-select"
                    value={form.personal.maritalStatus}
                    onChange={(event) => updatePersonal("maritalStatus", event.target.value)}
                  >
                    <option value="">Select Status</option>
                    {MARITAL_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  <Icon name="chevron-down" size={15} />
                </div>
              </div>

              <div className="hr-field cp-span-2">
                <label className="hr-label" htmlFor="profile-nationality">
                  Nationality
                </label>
                <input
                  id="profile-nationality"
                  className="hr-input cp-input"
                  placeholder="e.g. Indian"
                  value={form.personal.nationality}
                  onChange={(event) => updatePersonal("nationality", event.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="hr-card hr-settings-card">
            <div className="hr-form-section-head">
              <span className="hr-form-section-icon">
                <Icon name="graduation-cap" size={18} />
              </span>
              <div>
                <h2>Education Details</h2>
                <p>Your highest qualification helps HR verify your education certificates.</p>
              </div>
            </div>

            <div className="hr-form-grid">
              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-qualification">
                  Highest Qualification <span className="hr-req">*</span>
                </label>
                <input
                  id="profile-qualification"
                  className="hr-input cp-input"
                  placeholder="e.g. B.Tech, B.Sc, MBA"
                  value={form.education.highestQualification}
                  onChange={(event) => updateEducation("highestQualification", event.target.value)}
                />
              </div>

              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-specialization">
                  Specialization
                </label>
                <input
                  id="profile-specialization"
                  className="hr-input cp-input"
                  placeholder="e.g. Computer Science"
                  value={form.education.specialization}
                  onChange={(event) => updateEducation("specialization", event.target.value)}
                />
              </div>

              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-institution">
                  Institution <span className="hr-req">*</span>
                </label>
                <input
                  id="profile-institution"
                  className="hr-input cp-input"
                  placeholder="College or university name"
                  value={form.education.institution}
                  onChange={(event) => updateEducation("institution", event.target.value)}
                />
              </div>

              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-year">
                  Year of Passing <span className="hr-req">*</span>
                </label>
                <input
                  id="profile-year"
                  className="hr-input cp-input"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="e.g. 2024"
                  value={form.education.yearOfPassing}
                  onChange={(event) =>
                    updateEducation("yearOfPassing", event.target.value.replace(/\D/g, ""))
                  }
                />
              </div>
            </div>
          </section>

          <section className="hr-card hr-settings-card">
            <div className="hr-form-section-head">
              <span className="hr-form-section-icon">
                <Icon name="briefcase-business" size={18} />
              </span>
              <div>
                <h2>Employment Details</h2>
                <p>Tell us about your experience level, previous employment and PF/UAN details.</p>
              </div>
            </div>

            <p className="hr-label">Are you a Fresher or an Experienced candidate? <span className="hr-req">*</span></p>
            <div className="cp-choice-group">
              {(["Fresher", "Experienced"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`cp-choice${form.employmentType === type ? " is-selected" : ""}`}
                  aria-pressed={form.employmentType === type}
                  onClick={() => chooseEmploymentType(type)}
                >
                  <span className="cp-choice-icon">
                    <Icon
                      name={type === "Fresher" ? "graduation-cap" : "briefcase-business"}
                      size={19}
                    />
                  </span>
                  <span className="cp-choice-text">
                    <strong>{type}</strong>
                    <small>
                      {type === "Fresher"
                        ? "No previous employment experience."
                        : "I have previous work experience."}
                    </small>
                  </span>
                  {form.employmentType === type && (
                    <span className="cp-choice-check">
                      <Icon name="check" size={14} />
                    </span>
                  )}
                </button>
              ))}
            </div>

            {form.employmentType === "Experienced" && (
              <div className="cp-employment-block">
                {form.employment.map((entry, index) => (
                  <div key={index} className="cp-employment-entry">
                    <div className="cp-employment-head">
                      <h3>Previous Employment #{index + 1}</h3>
                      {form.employment.length > 1 && (
                        <button
                          type="button"
                          className="cp-remove-btn"
                          onClick={() => removeEmployment(index)}
                        >
                          <Icon name="x" size={14} />
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="hr-form-grid cp-inner-grid">
                      <div className="hr-field">
                        <label className="hr-label" htmlFor={`emp-company-${index}`}>
                          Previous Company <span className="hr-req">*</span>
                        </label>
                        <input
                          id={`emp-company-${index}`}
                          className="hr-input cp-input"
                          placeholder="Company name"
                          value={entry.company}
                          onChange={(event) =>
                            updateEmployment(index, "company", event.target.value)
                          }
                        />
                      </div>
                      <div className="hr-field">
                        <label className="hr-label" htmlFor={`emp-designation-${index}`}>
                          Designation <span className="hr-req">*</span>
                        </label>
                        <input
                          id={`emp-designation-${index}`}
                          className="hr-input cp-input"
                          placeholder="Job title"
                          value={entry.designation}
                          onChange={(event) =>
                            updateEmployment(index, "designation", event.target.value)
                          }
                        />
                      </div>
                      <div className="hr-field">
                        <label className="hr-label" htmlFor={`emp-joining-${index}`}>
                          Date of Joining <span className="hr-req">*</span>
                        </label>
                        <input
                          id={`emp-joining-${index}`}
                          className="hr-input cp-input"
                          type="date"
                          value={entry.joiningDate}
                          onChange={(event) =>
                            updateEmployment(index, "joiningDate", event.target.value)
                          }
                        />
                      </div>
                      <div className="hr-field">
                        <label className="hr-label" htmlFor={`emp-relieving-${index}`}>
                          Last Working Date <span className="hr-req">*</span>
                        </label>
                        <input
                          id={`emp-relieving-${index}`}
                          className="hr-input cp-input"
                          type="date"
                          value={entry.relievingDate}
                          onChange={(event) =>
                            updateEmployment(index, "relievingDate", event.target.value)
                          }
                        />
                      </div>
                      <div className="hr-field">
                        <label className="hr-label" htmlFor={`emp-experience-${index}`}>
                          Experience (Years)
                        </label>
                        <input
                          id={`emp-experience-${index}`}
                          className="hr-input cp-input"
                          inputMode="decimal"
                          placeholder="e.g. 2.5"
                          value={entry.experience}
                          onChange={(event) =>
                            updateEmployment(index, "experience", event.target.value)
                          }
                        />
                      </div>
                      <div className="hr-field">
                        <label className="hr-label" htmlFor={`emp-ctc-${index}`}>
                          Last Drawn CTC
                        </label>
                        <input
                          id={`emp-ctc-${index}`}
                          className="hr-input cp-input"
                          placeholder="e.g. 850000"
                          value={entry.ctc}
                          onChange={(event) => updateEmployment(index, "ctc", event.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button type="button" className="hr-btn hr-btn-ghost hr-btn-sm" onClick={addEmployment}>
                  <Icon name="plus" size={14} />
                  Add Previous Employment
                </button>

                <div className="cp-pf-block">
                  <p className="cp-subquestion">
                    Do you have a PF account? <span className="hr-req">*</span>
                  </p>
                  <div className="cp-choice-group cp-choice-group-small">
                    {(["Yes", "No"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        className={`cp-choice cp-choice-compact${form.hasPF === option ? " is-selected" : ""}`}
                        aria-pressed={form.hasPF === option}
                        onClick={() => choosePF(option)}
                      >
                        <strong>{option}</strong>
                        {form.hasPF === option && <Icon name="check" size={14} />}
                      </button>
                    ))}
                  </div>

                  {form.hasPF === "Yes" && (
                    <div className="hr-form-grid cp-inner-grid cp-pf-grid">
                      <div className="hr-field">
                        <label className="hr-label" htmlFor="profile-uan">
                          UAN Number <span className="hr-req">*</span>
                        </label>
                        <input
                          id="profile-uan"
                          className="hr-input cp-input"
                          inputMode="numeric"
                          maxLength={12}
                          placeholder="12-digit UAN"
                          value={form.pfDetails.uan}
                          onChange={(event) =>
                            updatePF("uan", event.target.value.replace(/\D/g, ""))
                          }
                        />
                      </div>
                      <div className="hr-field">
                        <label className="hr-label" htmlFor="profile-member-id">
                          PF Member ID <span className="hr-req">*</span>
                        </label>
                        <input
                          id="profile-member-id"
                          className="hr-input cp-input"
                          placeholder="PF member ID"
                          value={form.pfDetails.memberId}
                          onChange={(event) => updatePF("memberId", event.target.value)}
                        />
                      </div>
                      <div className="hr-field cp-span-2">
                        <label className="hr-label" htmlFor="profile-prev-employer">
                          Previous Employer
                        </label>
                        <input
                          id="profile-prev-employer"
                          className="hr-input cp-input"
                          placeholder="Employer linked to this PF account"
                          value={form.pfDetails.previousEmployer}
                          onChange={(event) =>
                            updatePF("previousEmployer", event.target.value)
                          }
                        />
                      </div>
                    </div>
                  )}
                  {form.hasPF === "No" && (
                    <p className="cp-inline-note">
                      <Icon name="info" size={15} />
                      You indicated no PF account. UAN and PF Member ID are not required.
                    </p>
                  )}
                </div>
              </div>
            )}

            {form.employmentType === "Fresher" && (
              <div className="cp-inline-note is-soft">
                <Icon name="check-check" size={16} />
                As a fresher, employment history and PF/UAN details are not required. Continue to
                Address Details.
              </div>
            )}
          </section>

          <section className="hr-card hr-settings-card">
            <div className="hr-form-section-head">
              <span className="hr-form-section-icon">
                <Icon name="map-pin" size={18} />
              </span>
              <div>
                <h2>Address Details</h2>
                <p>Your current residential address for preboarding records.</p>
              </div>
            </div>

            <div className="hr-form-grid">
              <div className="hr-field cp-span-2">
                <label className="hr-label" htmlFor="profile-address1">
                  Address Line 1 <span className="hr-req">*</span>
                </label>
                <input
                  id="profile-address1"
                  className="hr-input cp-input"
                  placeholder="House / flat number, street"
                  value={form.address.line1}
                  onChange={(event) => updateAddress("line1", event.target.value)}
                />
              </div>
              <div className="hr-field cp-span-2">
                <label className="hr-label" htmlFor="profile-address2">
                  Address Line 2
                </label>
                <input
                  id="profile-address2"
                  className="hr-input cp-input"
                  placeholder="Area, landmark (optional)"
                  value={form.address.line2}
                  onChange={(event) => updateAddress("line2", event.target.value)}
                />
              </div>
              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-city">
                  City <span className="hr-req">*</span>
                </label>
                <input
                  id="profile-city"
                  className="hr-input cp-input"
                  placeholder="e.g. Chennai"
                  value={form.address.city}
                  onChange={(event) => updateAddress("city", event.target.value)}
                />
              </div>
              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-state">
                  State <span className="hr-req">*</span>
                </label>
                <input
                  id="profile-state"
                  className="hr-input cp-input"
                  placeholder="e.g. Tamil Nadu"
                  value={form.address.state}
                  onChange={(event) => updateAddress("state", event.target.value)}
                />
              </div>
              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-pincode">
                  Pincode <span className="hr-req">*</span>
                </label>
                <input
                  id="profile-pincode"
                  className="hr-input cp-input"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit pincode"
                  value={form.address.pincode}
                  onChange={(event) =>
                    updateAddress("pincode", event.target.value.replace(/\D/g, ""))
                  }
                />
              </div>
              <div className="hr-field">
                <label className="hr-label" htmlFor="profile-country">
                  Country
                </label>
                <input
                  id="profile-country"
                  className="hr-input cp-input"
                  placeholder="India"
                  value={form.address.country}
                  onChange={(event) => updateAddress("country", event.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="hr-card hr-settings-card">
            <div className="hr-form-section-head">
              <span className="hr-form-section-icon">
                <Icon name="shield-check" size={18} />
              </span>
              <div>
                <h2>Background Verification</h2>
                <p>Consent and declaration required before submitting your profile.</p>
              </div>
            </div>

            <label className="cp-consent">
              <input
                type="checkbox"
                checked={form.bgvConsent}
                onChange={(event) => {
                  setForm((prev) => ({ ...prev, bgvConsent: event.target.checked }));
                  clearMessages();
                }}
              />
              <span>
                <strong>
                  I confirm that the information provided is true and complete.{" "}
                  <span className="hr-req">*</span>
                </strong>
                <small>
                  I consent to TechStar and its authorized partners conducting background
                  verification checks as part of my preboarding process.
                </small>
              </span>
            </label>
          </section>
        </div>

        <div className="hr-settings-col cp-profile-side">
          <section className="hr-card hr-settings-card cp-completion-card">
            <div className="hr-form-section-head">
              <span className="hr-form-section-icon">
                <Icon name="target" size={18} />
              </span>
              <div>
                <h2>Profile Completion</h2>
                <p>
                  {saved.status === "Submitted" && !dirty
                    ? "Your profile is with HR/TA."
                    : "Complete every section before submitting."}
                </p>
              </div>
            </div>

            <div className="cp-completion-top">
              <div
                className="cp-ring cp-ring-sm"
                style={{ "--pct": summary.percent } as React.CSSProperties}
                role="img"
                aria-label={`${summary.percent}% profile complete`}
              >
                <div className="cp-ring-inner">
                  <span className="cp-ring-value">{summary.percent}%</span>
                </div>
              </div>
              <div>
                <span
                  className={`hr-pill hr-pill-${
                    saved.status === "Submitted" && !dirty
                      ? "approved"
                      : summary.percent > 0
                        ? "progress"
                        : "neutral"
                  }`}
                >
                  {saved.status === "Submitted" && !dirty
                    ? "Submitted to HR"
                    : summary.percent > 0
                      ? "Draft in progress"
                      : "Not started"}
                </span>
                <p className="cp-completion-copy">
                  {summary.percent === 100 && saved.status !== "Submitted"
                    ? "All sections look complete — submit your profile to HR."
                    : `${summary.percent}% of profile sections completed.`}
                </p>
              </div>
            </div>

            <ul className="cp-completion-list">
              {completionItems.map((item) => (
                <li key={item.label} className={item.done ? "is-done" : ""}>
                  <span className="cp-completion-check">
                    {item.done ? <Icon name="check" size={13} /> : <span />}
                  </span>
                  <div>
                    <strong>{item.label}</strong>
                    {item.note && <small>{item.note}</small>}
                  </div>
                </li>
              ))}
            </ul>

            <div className="cp-completion-actions">
              {saved.status !== "Submitted" && (
                <button
                  type="button"
                  className="hr-btn hr-btn-ghost"
                  disabled={Boolean(saving) || !dirty}
                  onClick={() => void saveProfile("Draft")}
                >
                  {saving === "Draft" ? (
                    <>
                      <span className="hr-spinner hr-spinner-sm" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Icon name="save" size={16} />
                      Save Draft
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                className="hr-btn hr-btn-primary"
                disabled={
                  Boolean(saving) ||
                  (saved.status === "Submitted" && !dirty) ||
                  (dirty === false && saved.status !== "Submitted" && summary.percent === 0)
                }
                onClick={() => void saveProfile("Submitted")}
              >
                {saving === "Submitted" ? (
                  <>
                    <span className="hr-spinner hr-spinner-sm" />
                    Submitting…
                  </>
                ) : (
                  <>
                    <Icon name="check" size={16} />
                    {saved.status === "Submitted"
                      ? dirty
                        ? "Update Profile"
                        : "Profile Submitted"
                      : "Submit Profile"}
                  </>
                )}
              </button>

              {dirty && (
                <button
                  type="button"
                  className="hr-btn hr-btn-ghost hr-btn-sm"
                  disabled={Boolean(saving)}
                  onClick={discardChanges}
                >
                  Discard changes
                </button>
              )}
            </div>

            <p className="cp-completion-hint">
              <Icon name="shield-check" size={14} />
              Your profile is saved to your candidate record for HR/TA review.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
