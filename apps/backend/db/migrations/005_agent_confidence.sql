-- 005_agent_confidence.sql — document-level AI agent confidence score.
-- The AI validation agent (planned) will write a 0..1 confidence value per
-- document; existing rows stay NULL until the agent exists.
-- Idempotent: safe to re-run with scripts/db_init.py --force.

begin;

alter table documents
    add column if not exists agent_confidence numeric(6, 4);

do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'documents_agent_confidence_range'
    ) then
        alter table documents
            add constraint documents_agent_confidence_range
            check (agent_confidence is null or (agent_confidence >= 0 and agent_confidence <= 1));
    end if;
end $$;

insert into schema_migrations (version) values ('005_agent_confidence') on conflict (version) do nothing;

commit;
