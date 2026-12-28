-- 006_approval_matrix_config.sql — align the seeded approval_matrix config with
-- the runtime 3-level chain: Hiring Manager -> Business Head -> Vice President.
-- The seed row is versioned (on conflict do nothing), so existing databases keep
-- the old JSON unless updated here. Idempotent: safe to re-run.

begin;

update configs
set payload = jsonb_set(
        jsonb_set(
            payload,
            '{approval_matrix,default_levels}',
            '[
              {"level": 1, "name": "Hiring Manager", "owner_role": "hiring_manager", "condition": "always"},
              {"level": 2, "name": "Business Head", "owner_role": "business_head", "condition": "always"},
              {"level": 3, "name": "Vice President", "owner_role": "vice_president", "condition": "always"}
            ]'::jsonb,
            true
        ),
        '{approval_matrix,rules}',
        '[
          {"when": "margin_pct < 10", "add_levels": ["vice_president"], "code": "LOW_MARGIN_ESCALATION"},
          {"when": "hiring_type = internal", "skip_levels": ["business_head"], "code": "INTERNAL_FAST_TRACK"}
        ]'::jsonb,
        true
    )
where scope = 'default'
  and version = 1
  and status = 'PUBLISHED'
  and payload ? 'approval_matrix';

insert into schema_migrations (version) values ('006_approval_matrix_config') on conflict (version) do nothing;

commit;
