-- 001_seed.sql — demo-ready seed data (idempotent)
-- Config defaults follow docs/demo-plan-2-weeks.md Day 1 decisions:
--   DEC-01 business calendar: Mon-Fri 09:30-18:30 IST + India holidays (configurable)
--   DEC-02 real-time target: p95 <= 15s per document (tracked in Application Insights)
--   DEC-03 tier boundary: Standard after 48h
--   DEC-04 joining cutoff: 18:00 IST on DOJ (configurable)
begin;

insert into clients (id, name, client_type, location) values
    ('client-a', 'Client A', 'customer', 'Hyderabad'),
    ('techstar', 'TechStar Internal', 'internal', 'Hyderabad')
on conflict (id) do nothing;

insert into configs (scope, version, status, payload, notes, created_by, published_by, published_at)
select
    'default', 1, 'PUBLISHED',
    '{
      "meta": {"name": "TechStar default demo config", "version": 1},
      "business_calendar": {
        "timezone": "Asia/Kolkata",
        "workdays": [1, 2, 3, 4, 5],
        "work_start": "09:30",
        "work_end": "18:30",
        "joining_cutoff": "18:00",
        "holidays": ["2026-12-25", "2027-01-01", "2027-01-26"],
        "note": "DEC-01 / DEC-04 defaults pending HR confirmation"
      },
      "experience_levels": ["fresher", "experienced", "consultant", "overseas", "employer_without_pf"],
      "checklist": {
        "common": ["passport_photo", "aadhaar", "pan_card", "resume", "education", "address_proof", "bgv_form"],
        "experienced_only": ["experience_letter", "relieving_letter"],
        "conditional": [
          {"doc_type": "experience_letter", "when": "experience_level = experienced", "required": true},
          {"doc_type": "relieving_letter", "when": "experience_level = experienced", "required": true},
          {"doc_type": "payslip", "when": "experience_level in (experienced, employer_without_pf)", "required": true},
          {"doc_type": "payslip", "when": "experience_level in (consultant, overseas)", "required": false}
        ]
      },
      "document_rules": {
        "pan_card":          {"label": "PAN Card", "formats": ["pdf", "jpg", "jpeg", "png"], "max_mb": 5, "multiple": false},
        "aadhaar":           {"label": "Aadhaar (front + back)", "formats": ["pdf", "jpg", "jpeg", "png"], "max_mb": 5, "multiple": true, "min_files": 2},
        "resume":            {"label": "Resume / CV", "formats": ["pdf", "docx"], "max_mb": 5, "multiple": false},
        "education":         {"label": "Education Certificates", "formats": ["pdf"], "max_mb": 10, "multiple": true},
        "experience_letter": {"label": "Experience Letter", "formats": ["pdf"], "max_mb": 10, "multiple": true},
        "relieving_letter":  {"label": "Relieving Letter", "formats": ["pdf"], "max_mb": 10, "multiple": true},
        "payslip":           {"label": "Salary Slip", "formats": ["pdf"], "max_mb": 10, "multiple": true},
        "passport_photo":    {"label": "Passport Photo", "formats": ["jpg", "jpeg", "png"], "max_mb": 2, "multiple": false},
        "address_proof":     {"label": "Address Proof", "formats": ["pdf", "jpg", "jpeg", "png"], "max_mb": 5, "multiple": false},
        "bgv_form":          {"label": "BGV Form", "formats": ["pdf", "jpg", "jpeg", "png"], "max_mb": 5, "multiple": false}
      },
      "approval_matrix": {
        "default_levels": [
          {"level": 1, "name": "Hiring Manager", "owner_role": "hiring_manager", "condition": "always"},
          {"level": 2, "name": "Business / Finance", "owner_role": "finance", "condition": "margin_pct < 20 or offered_ctc >= 1500000"},
          {"level": 3, "name": "HR", "owner_role": "hr", "condition": "always"}
        ],
        "rules": [
          {"when": "margin_pct < 10", "add_levels": ["finance_head"], "code": "LOW_MARGIN_ESCALATION"},
          {"when": "hiring_type = internal", "skip_levels": ["finance"], "code": "INTERNAL_FAST_TRACK"}
        ],
        "rejection_path": "return_to_fitment"
      },
      "sla_profiles": {
        "STANDARD":   {"label": "Standard", "description": "Joining more than 48h away, no override"},
        "FAST_TRACK": {"label": "Fast Track", "description": "Joining within 48h"},
        "EXPRESS":    {"label": "Express", "description": "Same-day offer/joining, urgent, critical or joining within 24h"}
      },
      "tier_rules": [
        {"priority": 1, "code": "AUTO_EXPRESS_SAME_DAY", "when": "offer_date = joining_date", "tier": "EXPRESS"},
        {"priority": 2, "code": "AUTO_EXPRESS_URGENT", "when": "urgent_requirement = true", "tier": "EXPRESS"},
        {"priority": 3, "code": "AUTO_EXPRESS_CRITICAL", "when": "critical_hiring = true", "tier": "EXPRESS"},
        {"priority": 4, "code": "AUTO_EXPRESS_24H", "when": "hours_to_joining <= 24", "tier": "EXPRESS"},
        {"priority": 5, "code": "AUTO_FAST_48H", "when": "hours_to_joining <= 48", "tier": "FAST_TRACK"},
        {"priority": 6, "code": "AUTO_STANDARD", "when": "default", "tier": "STANDARD"}
      ],
      "sla_stages": [
        {"stage": 1,  "code": "CANDIDATE_INITIATION",       "name": "Candidate Initiation",             "owner": "RECRUITER",   "standard": "30 minutes",              "fast_track": "15 minutes",              "express": "immediate",                       "timer": "elapsed"},
        {"stage": 2,  "code": "CANDIDATE_INVITATION",       "name": "Candidate Invitation",             "owner": "SYSTEM",      "standard": "immediate",               "fast_track": "immediate",               "express": "immediate",                       "timer": "immediate"},
        {"stage": 3,  "code": "CANDIDATE_REGISTRATION",     "name": "Candidate Registration",           "owner": "CANDIDATE",   "standard": "48 hours",                "fast_track": "8 hours",                 "express": "1 hour",                          "timer": "elapsed"},
        {"stage": 4,  "code": "PERSONAL_INFO_BGV",          "name": "Personal Information & BGV Form",  "owner": "CANDIDATE",   "standard": "24 hours",                "fast_track": "4 hours",                 "express": "1 hour",                          "timer": "elapsed"},
        {"stage": 5,  "code": "DOCUMENT_UPLOAD",            "name": "Document Upload",                  "owner": "CANDIDATE",   "standard": "3 working days",          "fast_track": "24 hours",                "express": "earlier of joining cutoff or 2 hours", "timer": "working_days"},
        {"stage": 6,  "code": "AI_DOCUMENT_VALIDATION",     "name": "AI Document Validation",           "owner": "AI_PLATFORM", "standard": "real-time",               "fast_track": "real-time",               "express": "real-time",                       "timer": "realtime"},
        {"stage": 7,  "code": "CLARIFICATION_REUPLOAD",     "name": "Clarification / Re-upload",        "owner": "CANDIDATE",   "standard": "24 hours",                "fast_track": "4 hours",                 "express": "1 hour",                          "timer": "elapsed"},
        {"stage": 8,  "code": "RECRUITER_REVIEW",           "name": "Recruiter / TA Review",            "owner": "RECRUITER",   "standard": "4 working hours",         "fast_track": "2 hours",                 "express": "30 minutes",                      "timer": "working_hours"},
        {"stage": 9,  "code": "FITMENT_PREPARATION",        "name": "Fitment Preparation",              "owner": "RECRUITER",   "standard": "4 working hours",         "fast_track": "2 hours",                 "express": "30 minutes",                      "timer": "working_hours"},
        {"stage": 10, "code": "BUSINESS_RULES_EVALUATION",  "name": "Business Rules Evaluation",        "owner": "AI_PLATFORM", "standard": "real-time",               "fast_track": "real-time",               "express": "real-time",                       "timer": "realtime"},
        {"stage": 11, "code": "APPROVAL_WORKFLOW",          "name": "Approval Workflow",                "owner": "APPROVER",    "standard": "8 working hours per level","fast_track": "2 hours per level",       "express": "30 minutes per level",            "timer": "per_level_working_hours"},
        {"stage": 12, "code": "HR_REVIEW_OFFER_RELEASE",    "name": "HR Review & Offer Release",        "owner": "HR",          "standard": "4 working hours",         "fast_track": "1 hour",                  "express": "15 minutes",                      "timer": "working_hours"},
        {"stage": 13, "code": "CANDIDATE_OFFER_ACCEPTANCE", "name": "Candidate Offer Acceptance",       "owner": "CANDIDATE",   "standard": "3 calendar days",         "fast_track": "24 hours",                "express": "earlier of joining cutoff or 2 hours", "timer": "calendar_days"},
        {"stage": 14, "code": "GREYTHR_INTEGRATION",        "name": "GreytHR Integration",              "owner": "INTEGRATION", "standard": "real-time",               "fast_track": "real-time",               "express": "immediate",                       "timer": "immediate"},
        {"stage": 15, "code": "PREBOARDING_COMPLETION",     "name": "Preboarding Completion",           "owner": "SYSTEM",      "standard": "real-time",               "fast_track": "real-time",               "express": "real-time",                       "timer": "realtime"}
      ],
      "thresholds": {"reminder_50": 0.50, "reminder_75": 0.75, "escalation_90": 0.90, "breach_100": 1.00, "overdue_daily": true},
      "offer_template": {
        "key": "default",
        "subject": "Offer of Employment - {{candidate_name}}",
        "body_html": "<h1>Offer of Employment</h1><p>Dear {{candidate_name}},</p><p>We are pleased to offer you the position of <b>{{designation}}</b> at {{client}}.</p><p>Annual CTC: INR {{offered_ctc}}<br>Date of joining: {{doj}}<br>Location: {{location}}</p><p>Please review and accept the offer in your candidate portal.</p>"
      }
    }'::jsonb,
    'Seed config v1: checklist, document rules, approval matrix, SLA tiers/stages, offer template',
    'seed', 'seed', now()
where not exists (select 1 from configs where scope = 'default' and version = 1);

insert into configs (scope, version, status, payload, notes, created_by, published_by, published_at)
select 'client-a', 1, 'PUBLISHED', payload, 'Copied from default seed config', 'seed', 'seed', now()
from configs where scope = 'default' and version = 1
on conflict (scope, version) do nothing;

insert into configs (scope, version, status, payload, notes, created_by, published_by, published_at)
select 'techstar', 1, 'PUBLISHED', payload, 'Copied from default seed config', 'seed', 'seed', now()
from configs where scope = 'default' and version = 1
on conflict (scope, version) do nothing;

-- Approved policy sources for the Candidate Assistant (grounding)
insert into policies (client_id, topic, title, body, version, effective_from, status, approved_by) values
    (null, 'DOCUMENT_REQUIREMENTS', 'Mandatory preboarding documents',
     'Every candidate must upload a passport photo, Aadhaar front and back, PAN card, resume, education certificates, address proof and the completed BGV form. Experienced candidates must also upload experience letters, relieving letters and at least one salary slip for PF/UAN verification. Accepted formats and size limits are shown beside each upload row in the candidate portal.',
     1, '2026-12-01', 'APPROVED', 'HR Policy Owner'),
    (null, 'PF_UAN_POLICY', 'PF/UAN requirements by experience level',
     'Freshers do not need to provide PF/UAN details; the section is hidden and recorded as Not Applicable. Experienced payroll employees must provide a 12-digit UAN and a salary slip from which the UAN is cross-checked. Consultants, contractors, overseas employees and employees of an employer without PF registration may declare an exception with reason and supporting details, which is routed to HR for review. A mismatch between the entered UAN and the salary slip requires clarification before HR review.',
     1, '2026-12-01', 'APPROVED', 'HR Policy Owner'),
    (null, 'OFFER_ACCEPTANCE', 'Offer release and acceptance',
     'An offer is released to the candidate only after the recruiter completes fitment and every approval level in the approval matrix approves the case. After release the candidate can view the offer in the portal and accept or decline it before the displayed deadline. Requests to change offer terms are routed to HR as a review item.',
     1, '2026-12-01', 'APPROVED', 'HR Policy Owner'),
    (null, 'PRIVACY_DATA_HANDLING', 'Personal data and document handling',
     'Candidate documents are stored only after validation passes. Aadhaar numbers are masked in the user interface and only the last four digits are shown. HR and recruiters can view documents only through the scoped document access service, and every view or download is recorded in the audit log. Candidates can only see their own record and documents.',
     1, '2026-12-01', 'APPROVED', 'HR Policy Owner'),
    (null, 'SLA_AND_REMINDERS', 'Task reminders and escalation',
     'Each preboarding stage creates a task with an owner and a deadline. Reminders are sent at 50 percent and 75 percent of the allowed time, an escalation is raised at 90 percent, and a breach is recorded when the deadline passes. Repeated escalation continues daily until the task is completed. Approval stages track a separate clock for each approval level.',
     1, '2026-12-01', 'APPROVED', 'HR Policy Owner')
on conflict (client_id, topic, version) do nothing;

-- One seed candidate so dashboards are not empty on a fresh database
insert into candidates (id, name, mobile, email, client, client_id, client_type, hiring_type, position, location, stage, status, sla_profile, tier_rule, config_version)
values ('TS-DEMO2345', 'Priya Raghavan', '9876543210', 'priya@example.com', 'Client A', 'client-a', 'customer', 'Client', 'Data Analyst', 'Hyderabad', 'Candidate Created', 'Draft', 'STANDARD', 'AUTO_STANDARD', 1)
on conflict (id) do nothing;

-- Seed workflow data for the demo candidate (documents + three-level approval flow)
insert into documents (id, candidate_id, doc_type, version, status, is_latest, is_required, reviewed_by, reviewed_at, created_at, updated_at)
select md5('TS-DEMO2345:' || d.doc_type || ':v1'), 'TS-DEMO2345', d.doc_type, 1, d.status, true, true,
       case when d.status = 'VERIFIED' then 'Ravi Menon' else null end,
       case when d.status = 'VERIFIED' then now() - interval '8 hours' else null end,
       now() - interval '2 days', now() - interval '4 hours'
from (
    values
        ('pan_card', 'VERIFIED'),
        ('aadhaar', 'VERIFIED'),
        ('resume', 'REVIEW'),
        ('education', 'REVIEW'),
        ('address_proof', 'REVIEW'),
        ('passport_photo', 'STAGED'),
        ('bgv_form', 'STAGED')
) as d(doc_type, status)
on conflict (candidate_id, doc_type, version) do nothing;

insert into approvals (candidate_id, level, level_name, owner_role, rule_reason, opened_at, due_at, status, decision, comment, decided_at, decided_by)
values ('TS-DEMO2345', 1, 'Hiring Manager', 'hiring_manager', 'Default approval matrix - level 1', now() - interval '2 days', now() + interval '1 day', 'APPROVED', 'APPROVED', 'Profile and documents look good.', now() - interval '1 day', 'Ravi Menon')
on conflict (candidate_id, level) do nothing;

insert into approvals (candidate_id, level, level_name, owner_role, rule_reason, opened_at, due_at, status)
values ('TS-DEMO2345', 2, 'Business Head', 'business_head', 'Default approval matrix - level 2', now() - interval '1 day', now() + interval '1 day', 'PENDING')
on conflict (candidate_id, level) do nothing;

update candidates
set status = 'In Progress', stage = 'Document Review', updated_at = now()
where id = 'TS-DEMO2345' and status = 'Draft';

insert into schema_migrations (version) values ('001_seed') on conflict (version) do nothing;

commit;
