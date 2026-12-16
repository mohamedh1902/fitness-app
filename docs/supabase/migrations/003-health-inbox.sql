-- 003: automatic Apple Health sync in the background.
-- An iPhone Shortcuts automation (runs by itself at set times, no tapping) sends the Health data lines to
-- ingest_health() with a private sync key. The data is parked in the user's own inbox (records table,
-- tbl = 'healthInbox'); the app picks it up on its next sync, applies it with the usual rules (your own
-- entries win, older data never replaces newer) and clears the inbox.
-- The key is random, shown once, stored only as a SHA-256 hash, can only add to that user's inbox, and
-- can be replaced or revoked from the app. Safe to run more than once.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.ingest_keys (
  user_id      uuid        primary key default auth.uid() references auth.users (id) on delete cascade,
  key_hash     text        not null unique,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  day          date,
  uses_today   integer     not null default 0
);
alter table public.ingest_keys enable row level security;
alter table public.ingest_keys force row level security;
drop policy if exists "own key: read" on public.ingest_keys;
drop policy if exists "own key: delete" on public.ingest_keys;
create policy "own key: read"   on public.ingest_keys for select to authenticated using (user_id = (select auth.uid()));
create policy "own key: delete" on public.ingest_keys for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.ingest_keys from anon;
grant select, delete on public.ingest_keys to authenticated;

-- signed in: make (or replace) this user's sync key; returns the key once
create or replace function public.create_ingest_key() returns text
language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  k := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.ingest_keys (user_id, key_hash) values (auth.uid(), encode(extensions.digest(k, 'sha256'), 'hex'))
  on conflict (user_id) do update set key_hash = excluded.key_hash, created_at = now(), last_used_at = null, day = null, uses_today = 0;
  return k;
end $$;
revoke all on function public.create_ingest_key() from public, anon;
grant execute on function public.create_ingest_key() to authenticated;

-- called by the Shortcut (no sign-in, only the key): parks the lines in the key owner's inbox
create or replace function public.ingest_health(key text, lines text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid; n integer;
begin
  if key is null or key !~ '^[0-9a-f]{48}$' then raise exception 'invalid key'; end if;
  if lines is null or length(trim(lines)) = 0 then raise exception 'nothing to save'; end if;
  if length(lines) > 60000 then raise exception 'too much data in one go'; end if;
  update public.ingest_keys
     set last_used_at = now(),
         uses_today = case when day = current_date then uses_today + 1 else 1 end,
         day = current_date
   where key_hash = encode(extensions.digest(key, 'sha256'), 'hex')
   returning user_id, uses_today into u, n;
  if u is null then raise exception 'invalid key'; end if;
  if n > 200 then raise exception 'daily limit reached'; end if;
  insert into public.records (user_id, tbl, id, data)
  values (u, 'healthInbox', gen_random_uuid()::text, jsonb_build_object('lines', lines, 'at', (extract(epoch from now()) * 1000)::bigint));
  -- the app clears what it has applied; anything older than 30 days is dropped
  delete from public.records where user_id = u and tbl = 'healthInbox' and updated_at < now() - interval '30 days';
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.ingest_health(text, text) from public;
grant execute on function public.ingest_health(text, text) to anon, authenticated;
