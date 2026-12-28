-- 004_approval_chain.sql — switch approvals to the 3-level chain
-- Hiring Manager (level 1) -> Business Head (level 2) -> Vice President (level 3).
-- Applies to existing candidates as well: old "HR" level 2 rows are relabelled and
-- level 3 is opened for candidates whose level 2 was already approved.
-- Idempotent: safe to re-run with scripts/db_init.py --force.

begin;

update approvals
set level_name = 'Business Head',
    owner_role = 'business_head',
    rule_reason = 'Default approval matrix - level 2'
where level = 2
  and (level_name is distinct from 'Business Head'
       or owner_role is distinct from 'business_head'
       or rule_reason is distinct from 'Default approval matrix - level 2');

insert into approvals (
    candidate_id, level, level_name, owner_role, rule_reason, opened_at, due_at, status
)
select
    a.candidate_id,
    3,
    'Vice President',
    'vice_president',
    'Default approval matrix - level 3',
    now(),
    now() + interval '48 hours',
    'PENDING'
from approvals a
where a.level = 2
  and a.status = 'APPROVED'
  and not exists (
      select 1 from approvals existing
      where existing.candidate_id = a.candidate_id and existing.level = 3
  )
on conflict (candidate_id, level) do nothing;

-- Candidates that were completed on the old 2-level chain now have a pending
-- Vice President step. Put them back into Approval Workflow when every required
-- document is already verified.
update candidates c
set status = 'In Progress',
    stage = 'Approval Workflow',
    updated_at = now()
where exists (
        select 1 from approvals a
        where a.candidate_id = c.id and a.level = 3 and a.status = 'PENDING'
    )
  and exists (
        select 1 from documents d
        where d.candidate_id = c.id and d.is_latest and d.is_required
    )
  and not exists (
        select 1 from documents d
        where d.candidate_id = c.id and d.is_latest and d.is_required
          and d.status <> 'VERIFIED'
    );

insert into schema_migrations (version) values ('004_approval_chain') on conflict (version) do nothing;

commit;
