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
