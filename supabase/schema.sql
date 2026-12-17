-- BriefReady saved briefs table and row level security policies.
-- Only masked data is stored in Postgres; raw requests, raw replies, and token maps remain in the browser.

create table if not exists public.briefs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  project_type text not null default 'generic',
  masked_request text not null,
  masked_replies jsonb not null default '[]'::jsonb,
  extract_response jsonb not null,
  audit_items jsonb not null default '[]'::jsonb,
  questions jsonb not null default '[]'::jsonb,
  agreed_items jsonb not null default '[]'::jsonb,
  scope_changes jsonb not null default '[]'::jsonb,
  versions jsonb not null default '[]'::jsonb,
  item_changes jsonb not null default '{}'::jsonb,
  draft_answers jsonb not null default '{}'::jsonb,
  other_drafts jsonb not null default '{}'::jsonb,
  manual_notes text not null default '',
  manual_fallback boolean not null default false,
  mask_amounts boolean not null default false,
  todo_tasks jsonb default null,
  dismissed_todo_source_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.briefs
  add column if not exists versions jsonb not null default '[]'::jsonb;

create index if not exists briefs_user_updated_idx
  on public.briefs (user_id, updated_at desc);

create or replace function public.set_briefs_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists briefs_set_updated_at on public.briefs;
create trigger briefs_set_updated_at
  before update on public.briefs
  for each row
  execute function public.set_briefs_updated_at();

alter table public.briefs enable row level security;

create policy "Users can read their own briefs"
  on public.briefs
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert their own briefs"
  on public.briefs
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update their own briefs"
  on public.briefs
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own briefs"
  on public.briefs
  for delete
  to authenticated
  using (auth.uid() = user_id);
