-- 003_branding.sql — align persisted workspace default with the TechStar Preboarding brand.
-- Idempotent: safe to re-run with scripts/db_init.py --force.

begin;

alter table hr_settings
    alter column workspace_name set default 'TechStar Preboarding';

update hr_settings
set workspace_name = 'TechStar Preboarding',
    updated_at = now()
where id = 1
  and workspace_name in ('TECHSTAR AI', 'TechStar AI', 'TechStar AI Preboarding');

insert into schema_migrations (version) values ('003_branding') on conflict (version) do nothing;

commit;
