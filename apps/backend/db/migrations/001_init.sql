-- 001_init.sql — TechStar AI Preboarding initial schema (Day 1 of the 2-week demo plan)
-- Apply with: python apps/api/scripts/db_init.py
-- Design sources: architecture design notes §10 (data model), SLA specification
-- (task data contract), RTM v2 (document/PF/approval/offer requirements).

begin;

create table if not exists schema_migrations (
    version    text primary key,
    applied_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ clients & config
create table if not exists clients (
    id          text primary key,
    name        text not null unique,
    client_type text not null default 'customer'
                check (client_type in ('customer', 'internal', 'trainee', 'intern')),
    location    text,
    created_at  timestamptz not null default now()
);

-- Versioned tenant/client configuration (checklist, approval matrix, SLA profile,
-- offer template, business calendar). Candidates pin the version they started on.
create table if not exists configs (
    id           bigserial primary key,
    scope        text not null default 'default',        -- 'default' or client id / name
    version      integer not null,
    status       text not null default 'DRAFT'
                 check (status in ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    payload      jsonb not null,
    notes        text,
    created_by   text,
    created_at   timestamptz not null default now(),
    published_by text,
    published_at timestamptz,
    unique (scope, version)
);

-- ------------------------------------------------------------------ candidates
create table if not exists candidates (
    id                 text primary key,                 -- TEMP ID, e.g. TS-ABCD2345
    name               text not null,
    mobile             text not null,
    email              text not null,
    client             text not null,
    client_id          text references clients(id),
    client_type        text,
    hiring_type        text not null,
    position           text not null,
    location           text,
    stage              text not null default 'Candidate Created',
    status             text not null default 'Draft',
    experience_level   text check (experience_level in
                         ('fresher', 'experienced', 'consultant', 'overseas', 'employer_without_pf')),
    joining_date       date,
    offer_date         date,
    urgent_requirement boolean not null default false,
    critical_hiring    boolean not null default false,
    sla_profile        text check (sla_profile in ('STANDARD', 'FAST_TRACK', 'EXPRESS')),
    tier_rule          text,                             -- audit code, e.g. AUTO_EXPRESS_URGENT
    config_version     integer,
    personal_info      jsonb,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now()
);
create index if not exists idx_candidates_client on candidates (client);
create index if not exists idx_candidates_status on candidates (status);
create index if not exists idx_candidates_stage on candidates (stage);
create index if not exists idx_candidates_created_at on candidates (created_at desc);

-- ------------------------------------------------------------------ documents (Option A: staging → validated vault)
-- One row per logical document version. A new upload creates a new row/version;
-- the previous row becomes SUPERSEDED (never overwritten).
create table if not exists documents (
    id                   text primary key,               -- pipeline doc id (uuid hex)
    candidate_id         text not null references candidates(id) on delete cascade,
    doc_type             text not null,                  -- pan_card|aadhaar|resume|education|experience_letter|relieving_letter|payslip|passport_photo|address_proof|bgv_form|offer_letter|other
    version              integer not null default 1,
    supersedes_id        text references documents(id),
    status               text not null default 'STAGED'
                         check (status in ('STAGED', 'VALIDATING', 'CLARIFY', 'REVIEW',
                                           'VERIFIED', 'SUPERSEDED', 'REJECTED')),
    is_latest            boolean not null default true,
    validation_decision  text check (validation_decision in ('PASS', 'CLARIFY', 'REVIEW')),
    validation_summary   jsonb,
    staged_blob_key      text,
    validated_blob_key   text,
    promoted_at          timestamptz,
    created_at           timestamptz not null default now(),
    updated_at           timestamptz not null default now(),
    unique (candidate_id, doc_type, version)
);
create index if not exists idx_documents_candidate on documents (candidate_id, doc_type);
create index if not exists idx_documents_latest on documents (candidate_id, is_latest);
create index if not exists idx_documents_status on documents (status);

create table if not exists document_files (
    id                 bigserial primary key,
    document_id        text not null references documents(id) on delete cascade,
    candidate_id       text not null references candidates(id) on delete cascade,
    filename           text not null,
    content_type       text,
    size_bytes         bigint,
    sha256             text not null,
    blob_key           text not null,                    -- staging object key
    validated_blob_key text,
    uploaded_at        timestamptz not null default now()
);
create index if not exists idx_document_files_document on document_files (document_id);
create index if not exists idx_document_files_sha on document_files (sha256);

-- Content-hash duplicate index (PostgresDocumentIndex in src/adapters/index.py)
create table if not exists document_index (
    doc_hash   text primary key,
    doc_id     text not null,
    filename   text not null,
    first_seen timestamptz not null default now()
);

-- ------------------------------------------------------------------ extraction & validation evidence
create table if not exists extractions (
    id              bigserial primary key,
    document_id     text references documents(id) on delete cascade,
    candidate_id    text references candidates(id) on delete cascade,
    source_doc_id   text,
    field_name      text not null,
    value           text,
    confidence      numeric(6, 4),
    page            integer,
    source          text not null default 'ocr',
    model_version   text,
    prompt_version  text,
    review_required boolean not null default false,
    created_at      timestamptz not null default now()
);
create index if not exists idx_extractions_document on extractions (document_id);
create index if not exists idx_extractions_candidate on extractions (candidate_id);

create table if not exists validations (
    id          bigserial primary key,
    document_id text references documents(id) on delete cascade,
    candidate_id text references candidates(id) on delete cascade,
    code        text not null,
    ok          boolean not null,
    message     text,
    created_at  timestamptz not null default now()
);
create index if not exists idx_validations_document on validations (document_id);
create index if not exists idx_validations_candidate on validations (candidate_id);

-- PF/UAN declarations (consultant / overseas / employer without PF / other)
create table if not exists pf_declarations (
    id           bigserial primary key,
    candidate_id text not null references candidates(id) on delete cascade,
    type         text not null check (type in ('consultant', 'overseas', 'employer_without_pf', 'other')),
    details      jsonb not null default '{}'::jsonb,
    status       text not null default 'DECLARED',
    created_at   timestamptz not null default now()
);
create index if not exists idx_pf_declarations_candidate on pf_declarations (candidate_id);

-- ------------------------------------------------------------------ exceptions / review items
create table if not exists exceptions (
    id              bigserial primary key,
    candidate_id    text not null references candidates(id) on delete cascade,
    document_id     text references documents(id) on delete set null,
    type            text not null,                       -- OCR_MISMATCH | MULTIPLE_UANS | CONSULTANT_DECLARATION | OVERSEAS_EMPLOYMENT | NO_PF_EMPLOYER | MISSING_DOCUMENT | DUPLICATE_DOCUMENT | LOW_CONFIDENCE | POLICY_CONFLICT | OTHER
    severity        text not null default 'NORMAL'
                    check (severity in ('LOW', 'NORMAL', 'HIGH', 'CRITICAL')),
    evidence        jsonb not null default '{}'::jsonb,
    status          text not null default 'OPEN'
                    check (status in ('OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED')),
    owner           text,
    sla_due_at      timestamptz,
    resolution_note text,
    created_at      timestamptz not null default now(),
    resolved_at     timestamptz
);
create index if not exists idx_exceptions_candidate on exceptions (candidate_id);
create index if not exists idx_exceptions_status on exceptions (status, created_at);

-- ------------------------------------------------------------------ fitment, approvals, offers
create table if not exists fitments (
    id            bigserial primary key,
    candidate_id  text not null references candidates(id) on delete cascade,
    current_ctc   numeric(12, 2),
    offered_ctc   numeric(12, 2),
    bill_rate     numeric(12, 2),
    margin_pct    numeric(6, 2),
    location      text,
    designation   text,
    doj           date,
    details       jsonb not null default '{}'::jsonb,
    created_by    text,
    created_at    timestamptz not null default now(),
    submitted_at  timestamptz
);
create index if not exists idx_fitments_candidate on fitments (candidate_id);

create table if not exists approvals (
    id          bigserial primary key,
    candidate_id text not null references candidates(id) on delete cascade,
    level       integer not null,
    level_name  text,
    owner_role  text,                                    -- hiring_manager | finance | hr | business
    owner_id    text,
    rule_reason text,
    opened_at   timestamptz not null default now(),
    due_at      timestamptz,
    status      text not null default 'PENDING'
                check (status in ('PENDING', 'APPROVED', 'REJECTED', 'RETURNED', 'SKIPPED')),
    decision    text,
    comment     text,
    decided_at  timestamptz,
    decided_by  text,
    unique (candidate_id, level)
);
create index if not exists idx_approvals_candidate on approvals (candidate_id, status);
create index if not exists idx_approvals_owner on approvals (owner_id, status);

create table if not exists offers (
    id            bigserial primary key,
    candidate_id  text not null references candidates(id) on delete cascade,
    fitment_id    bigint references fitments(id) on delete set null,
    version       integer not null default 1,
    status        text not null default 'DRAFT'
                  check (status in ('DRAFT', 'RELEASED', 'ACCEPTED', 'DECLINED', 'REVOKED')),
    template_key  text,
    designation   text,
    ctc           numeric(12, 2),
    doj           date,
    location      text,
    content_html  text,
    content_text  text,
    created_by    text,
    created_at    timestamptz not null default now(),
    released_by   text,
    released_at   timestamptz,
    responded_at  timestamptz,
    response_note text
);
create index if not exists idx_offers_candidate on offers (candidate_id, version);

-- ------------------------------------------------------------------ SLA (S1)
create table if not exists sla_tasks (
    id           bigserial primary key,
    candidate_id text not null references candidates(id) on delete cascade,
    stage_code   text not null,
    sla_profile  text not null default 'STANDARD'
                 check (sla_profile in ('STANDARD', 'FAST_TRACK', 'EXPRESS')),
    owner_type   text not null default 'SYSTEM',         -- CANDIDATE | RECRUITER | APPROVER | HR | SYSTEM
    owner_id     text,
    opened_at    timestamptz not null default now(),
    due_at       timestamptz,
    completed_at timestamptz,
    status       text not null default 'OPEN'
                 check (status in ('OPEN', 'DUE_SOON', 'AT_RISK', 'CRITICAL', 'BREACHED', 'CLOSED')),
    calendar_id  text,
    timezone     text not null default 'Asia/Kolkata',
    meta         jsonb not null default '{}'::jsonb
);
create index if not exists idx_sla_tasks_candidate on sla_tasks (candidate_id);
create index if not exists idx_sla_tasks_due on sla_tasks (status, due_at);

create table if not exists sla_events (
    id           bigserial primary key,
    task_id      bigint references sla_tasks(id) on delete cascade,
    candidate_id text references candidates(id) on delete cascade,
    event_code   text not null,                          -- SLA_REMINDER_50 | SLA_REMINDER_75 | SLA_ESCALATION_90 | SLA_BREACH | SLA_OVERDUE_DAILY
    dedupe_key   text not null unique,                   -- e.g. sla:{task_id}:{event_code}:{bucket}
    fired_at     timestamptz not null default now()
);
create index if not exists idx_sla_events_candidate on sla_events (candidate_id);

-- ------------------------------------------------------------------ policy vault (grounding for Candidate Assistant)
create table if not exists policies (
    id             bigserial primary key,
    client_id      text references clients(id),
    topic          text not null,
    title          text not null,
    body           text not null,
    version        integer not null default 1,
    effective_from date,
    status         text not null default 'APPROVED'
                   check (status in ('DRAFT', 'APPROVED', 'RETIRED')),
    approved_by    text,
    created_at     timestamptz not null default now(),
    unique (client_id, topic, version)
);
create index if not exists idx_policies_topic on policies (topic, status);

-- ------------------------------------------------------------------ outbox (email / SMS / in-app)
create table if not exists outbox (
    id           bigserial primary key,
    candidate_id text references candidates(id) on delete set null,
    channel      text not null default 'email' check (channel in ('email', 'sms', 'in_app')),
    recipient    text,
    template_key text,
    subject      text,
    body         text,
    dedupe_key   text unique,
    status       text not null default 'QUEUED' check (status in ('QUEUED', 'SENT', 'FAILED')),
    provider_id  text,
    error        text,
    attempts     integer not null default 0,
    created_at   timestamptz not null default now(),
    sent_at      timestamptz
);
create index if not exists idx_outbox_status on outbox (status, created_at);
create index if not exists idx_outbox_candidate on outbox (candidate_id);

-- ------------------------------------------------------------------ workflow events & audit
-- Table name/columns match PostgresEventLog in src/adapters/state.py.
create table if not exists events (
    id         bigserial primary key,
    ts         timestamptz not null default now(),
    event_type text not null,
    payload    jsonb not null
);
create index if not exists idx_events_type on events (event_type, ts desc);
create index if not exists idx_events_payload_id on events ((payload ->> 'id'));

create table if not exists audit_events (
    id           bigserial primary key,
    at           timestamptz not null default now(),
    actor        text,
    action       text not null,
    object_type  text,
    object_id    text,
    candidate_id text references candidates(id) on delete set null,
    before       jsonb,
    after        jsonb,
    meta         jsonb
);
create index if not exists idx_audit_candidate on audit_events (candidate_id, at desc);
create index if not exists idx_audit_object on audit_events (object_type, object_id);

insert into schema_migrations (version) values ('001_init') on conflict (version) do nothing;

commit;
