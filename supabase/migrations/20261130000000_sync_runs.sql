-- One row per Drive sync. The edge function writes it (service role bypasses
-- RLS); admins can read it so the Admin → Notes page can show the last result.
create table if not exists public.sync_runs (
  id           bigint generated always as identity primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz not null default now(),
  ok           boolean     not null,
  summary      jsonb,
  error        text,
  triggered_by uuid references auth.users(id) on delete set null
);

create index if not exists sync_runs_finished_at_idx on public.sync_runs (finished_at desc);

alter table public.sync_runs enable row level security;

drop policy if exists "Admins can read sync runs" on public.sync_runs;
create policy "Admins can read sync runs"
  on public.sync_runs for select
  to authenticated
  using (public.is_admin());
