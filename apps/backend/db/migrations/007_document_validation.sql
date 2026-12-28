-- 007_document_validation.sql — local document validation agent run history.
-- Idempotent: safe to re-run with scripts/db_init.py --force.

begin;

create table if not exists document_validation_runs (
    id               bigserial primary key,
    document_id      text not null references documents(id) on delete cascade,
    candidate_id     text not null references candidates(id) on delete cascade,
    agent_name       text not null,
    agent_version    text not null,
    mode             text not null default 'local-rules',
    score            integer not null check (score between 0 and 100),
    band             text not null check (band in ('HIGH', 'MEDIUM', 'LOW')),
    verdict          text not null,
    suggested_action text not null,
    summary          text,
    file_name        text,
    content_type     text,
    size_bytes       bigint,
    sha256           text,
    blob_key         text,
    checks           jsonb not null default '[]'::jsonb,
    details          jsonb not null default '{}'::jsonb,
    created_at       timestamptz not null default now()
);

create index if not exists idx_validation_runs_document
    on document_validation_runs (document_id, created_at desc);

create index if not exists idx_validation_runs_candidate
    on document_validation_runs (candidate_id, created_at desc);

insert into schema_migrations (version)
values ('007_document_validation')
on conflict (version) do nothing;

commit;
