-- 002_workflows.sql — persisted HR workflow modules:
--   * document review columns + queue indexes
--   * hr_settings singleton for the Settings screen
--   * backfill document checklists + approval workflow rows for existing candidates
--
-- Idempotent: safe to re-run with scripts/db_init.py --force.

begin;

-- ------------------------------------------------------------------ document review
alter table documents add column if not exists is_required boolean not null default true;
alter table documents add column if not exists review_note text;
alter table documents add column if not exists reviewed_by text;
alter table documents add column if not exists reviewed_at timestamptz;

create index if not exists idx_documents_review_queue
    on documents (status, is_latest, updated_at desc);
create index if not exists idx_approvals_status_queue
    on approvals (status, opened_at);

-- ------------------------------------------------------------------ workspace settings
create table if not exists hr_settings (
    id                    integer primary key default 1 check (id = 1),
    workspace_name        text not null default 'TECHSTAR AI',
    hr_team_name          text not null default 'HR Team',
    hr_contact_name       text not null default 'Ravi Menon',
    hr_contact_email      text not null default 'hr@techstar.ai',
    timezone              text not null default 'Asia/Kolkata',
    default_location      text not null default 'Hyderabad',
    joining_cutoff        time not null default '18:00',
    default_sla_profile   text not null default 'STANDARD'
                          check (default_sla_profile in ('STANDARD', 'FAST_TRACK', 'EXPRESS')),
    notify_email          boolean not null default true,
    notify_approvals      boolean not null default true,
    notify_documents      boolean not null default true,
    notify_weekly_digest  boolean not null default false,
    updated_at            timestamptz not null default now(),
    updated_by            text
);

insert into hr_settings (id) values (1) on conflict (id) do nothing;

-- ------------------------------------------------------------------ backfill document checklists
-- Existing candidates get the 7 baseline required documents in a mixed review state
-- so the Document Review queue is usable immediately. New candidates created through
-- the API start with all required documents in STAGED (awaiting upload).
insert into documents (
    id, candidate_id, doc_type, version, status, is_latest, is_required,
    review_note, reviewed_by, reviewed_at, created_at, updated_at
)
select
    md5(c.id || ':' || d.doc_type || ':v1'),
    c.id,
    d.doc_type,
    1,
    d.status,
    true,
    true,
    null,
    case when d.status = 'VERIFIED' then 'Ravi Menon' else null end,
    case when d.status = 'VERIFIED' then now() - interval '8 hours' else null end,
    now() - interval '2 days',
    now() - interval '4 hours'
from candidates c
cross join (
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

-- Conditional documents for experienced / consultant / overseas candidates.
insert into documents (id, candidate_id, doc_type, version, status, is_latest, is_required)
select md5(c.id || ':experience_letter:v1'), c.id, 'experience_letter', 1, 'STAGED', true, true
from candidates c
where c.experience_level in ('experienced', 'consultant', 'overseas', 'employer_without_pf')
on conflict (candidate_id, doc_type, version) do nothing;

insert into documents (id, candidate_id, doc_type, version, status, is_latest, is_required)
select md5(c.id || ':relieving_letter:v1'), c.id, 'relieving_letter', 1, 'STAGED', true, true
from candidates c
where c.experience_level = 'experienced'
on conflict (candidate_id, doc_type, version) do nothing;

insert into documents (id, candidate_id, doc_type, version, status, is_latest, is_required)
select md5(c.id || ':payslip:v1'), c.id, 'payslip', 1, 'STAGED', true, true
from candidates c
where c.experience_level in ('experienced', 'employer_without_pf')
on conflict (candidate_id, doc_type, version) do nothing;

-- ------------------------------------------------------------------ backfill approvals
-- Level 1 (Hiring Manager) is created for every candidate that has no approval rows yet.
-- The seeded demo candidate TS-DEMO2345 starts with level 1 already approved.
insert into approvals (
    candidate_id, level, level_name, owner_role, rule_reason, opened_at, due_at,
    status, decision, comment, decided_at, decided_by
)
select
    c.id,
    1,
    'Hiring Manager',
    'hiring_manager',
    'Default approval matrix - level 1',
    now() - interval '2 days',
    now() + interval '1 day',
    case when c.id = 'TS-DEMO2345' then 'APPROVED' else 'PENDING' end,
    case when c.id = 'TS-DEMO2345' then 'APPROVED' else null end,
    case when c.id = 'TS-DEMO2345' then 'Profile and documents look good.' else null end,
    case when c.id = 'TS-DEMO2345' then now() - interval '1 day' else null end,
    case when c.id = 'TS-DEMO2345' then 'Ravi Menon' else null end
from candidates c
on conflict (candidate_id, level) do nothing;

-- Level 2 (HR) is active for TS-DEMO2345 because its level 1 is already approved.
insert into approvals (
    candidate_id, level, level_name, owner_role, rule_reason, opened_at, due_at, status
)
select
    c.id, 2, 'HR', 'hr', 'Default approval matrix - level 2',
    now() - interval '1 day', now() + interval '1 day', 'PENDING'
from candidates c
where c.id = 'TS-DEMO2345'
on conflict (candidate_id, level) do nothing;

-- Promote existing Draft candidates whose backfilled documents have already progressed.
update candidates c
set status = 'In Progress', stage = 'Document Review', updated_at = now()
where c.status = 'Draft'
  and exists (
      select 1 from documents d
      where d.candidate_id = c.id and d.is_latest and d.is_required
  )
  and exists (
      select 1 from documents d
      where d.candidate_id = c.id and d.is_latest and d.is_required and d.status <> 'STAGED'
  );

insert into schema_migrations (version) values ('002_workflows') on conflict (version) do nothing;

commit;
