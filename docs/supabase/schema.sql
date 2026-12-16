-- Fitness app: account data storage for Supabase (free plan is enough).
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste all of this -> Run.
-- Every row belongs to one user. Row Level Security makes the database itself refuse to show or change
-- another user's rows, whatever the app sends.

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text        not null,
  id         text        not null,
  data       jsonb,
  deleted    boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, tbl, id)
);
create index if not exists records_user_updated on public.records (user_id, updated_at);

-- the server, not the device, sets the change time (so sync order can't be faked or skewed by clocks)
create or replace function public.records_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();

alter table public.records enable row level security;
alter table public.records force row level security;
drop policy if exists "own rows: read" on public.records;
drop policy if exists "own rows: insert" on public.records;
drop policy if exists "own rows: update" on public.records;
drop policy if exists "own rows: delete" on public.records;
create policy "own rows: read"   on public.records for select to authenticated using (user_id = (select auth.uid()));
create policy "own rows: insert" on public.records for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own rows: update" on public.records for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows: delete" on public.records for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;

-- "Delete my account": removes the signed-in user and (through the cascade) all their rows.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.records where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;

-- ---- added later; included here so a fresh setup gets everything ----
-- 002: never silently overwrite newer data.
-- Each upload says which server version of the row it was based on (base_at). If the row changed on the
-- server after that (another device saved it first), the upload is NOT applied: it is kept in
-- record_conflicts instead, so the user can choose which version to keep. Safe to run more than once.
-- base_at null = an older app version that doesn't send it: behaves as before (last write wins).
-- base_at '-infinity' = "this device has never seen this row": refused if the row already exists.

alter table public.records add column if not exists base_at timestamptz;

create table if not exists public.record_conflicts (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text        not null,
  id         text        not null,
  data       jsonb,
  deleted    boolean     not null default false,
  base_at    timestamptz,
  server_at  timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, tbl, id, created_at)
);
alter table public.record_conflicts enable row level security;
alter table public.record_conflicts force row level security;
drop policy if exists "own conflicts: read" on public.record_conflicts;
drop policy if exists "own conflicts: insert" on public.record_conflicts;
drop policy if exists "own conflicts: delete" on public.record_conflicts;
create policy "own conflicts: read"   on public.record_conflicts for select to authenticated using (user_id = (select auth.uid()));
create policy "own conflicts: insert" on public.record_conflicts for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own conflicts: delete" on public.record_conflicts for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.record_conflicts from anon;
grant select, insert, delete on public.record_conflicts to authenticated;

create or replace function public.records_touch() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.base_at is not null and old.updated_at > new.base_at then
    insert into public.record_conflicts (user_id, tbl, id, data, deleted, base_at, server_at)
    values (old.user_id, old.tbl, old.id, new.data, new.deleted, new.base_at, old.updated_at);
    return null; -- keep the newer server row untouched
  end if;
  if tg_op = 'UPDATE' then new.base_at := null; end if; -- (an INSERT's value is needed by the ON CONFLICT update)
  new.updated_at := clock_timestamp();
  return new;
end $$;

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
