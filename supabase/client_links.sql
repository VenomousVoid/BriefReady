-- Client answer links table for shareable 24h question links
-- Token hashes are stored (never the raw token); all writes use service role key via API endpoints.
-- Only masked/neutral ShareQuestion snapshots are stored (no PII, no token map restoration).

create table if not exists public.client_links (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.briefs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  questions jsonb not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  submitted_at timestamptz,
  merged_at timestamptz,
  answers jsonb,
  created_at timestamptz not null default now(),
  constraint expires_future check (expires_at > created_at)
);

create index if not exists client_links_token_hash_idx
  on public.client_links (token_hash);

create index if not exists client_links_brief_created_idx
  on public.client_links (brief_id, created_at desc);

alter table public.client_links enable row level security;

-- Owner can read their own links (no insert/update/delete policies; API uses service role)
create policy "Users can read their own client links"
  on public.client_links
  for select
  to authenticated
  using (auth.uid() = user_id);
