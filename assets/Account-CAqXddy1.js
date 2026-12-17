import{$n as e,Cn as t,Gr as n,Ir as r,Jn as i,K as a,Qn as o,Sn as s,Sr as c,Xn as l,Yr as u,Z as d,Zr as f,_n as p,at as m,bn as h,dr as g,ei as _,er as v,gi as y,gn as b,hr as x,nr as S,nt as C,pi as w,rr as T,tr as E,vn as D,wn as O,xn as k,yn as A}from"./index-Cqmkr08Z.js";import{t as j}from"./copy-CzeZcNkg.js";import{n as M}from"./Profile-BVSBmgzM.js";var N={name:`cloud-off`,size:24,node:[[`path`,{d:`M10.94 5.274A7 7 0 0 1 15.71 10h1.79a4.5 4.5 0 0 1 4.222 6.057`,key:`1uxyv8`}],[`path`,{d:`M18.796 18.81A4.5 4.5 0 0 1 17.5 19H9A7 7 0 0 1 5.79 5.78`,key:`99tcn7`}],[`path`,{d:`m2 2 20 20`,key:`1ooewy`}]]};N.node;var P=n(N),F={name:`log-out`,size:24,node:[[`path`,{d:`m16 17 5-5-5-5`,key:`1bji2h`}],[`path`,{d:`M21 12H9`,key:`dn1m92`}],[`path`,{d:`M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4`,key:`1uf3rs`}]]};F.node;var I=n(F),L={name:`server`,size:24,node:[[`rect`,{width:`20`,height:`8`,x:`2`,y:`2`,rx:`2`,ry:`2`,key:`ngkwjq`}],[`rect`,{width:`20`,height:`8`,x:`2`,y:`14`,rx:`2`,ry:`2`,key:`iecqi9`}],[`line`,{x1:`6`,x2:`6.01`,y1:`6`,y2:`6`,key:`16zg32`}],[`line`,{x1:`6`,x2:`6.01`,y1:`18`,y2:`18`,key:`nzw8ys`}]]};L.node;var R=n(L),z=y(w(),1),B=`-- Fitness app: account data storage for Supabase (free plan is enough).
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
`,V=_();function H(){return(0,z.useSyncExternalStore)(k,O)}var U=e=>{if(!e)return`never`;let t=Math.round((Date.now()-e)/6e4);return t<1?`just now`:t<60?`${t} min ago`:`${Math.round(t/60)} h ago`};function W(){let e=u(),{toast:n}=a(),{session:i,configured:o}=p(),s=H(),[l,d]=f(),m=l.get(`reset`)===`1`,h=l.get(`welcome`),[_,v]=(0,z.useState)(m?`password`:null);return(0,V.jsxs)(`div`,{className:`page`,children:[(0,V.jsxs)(`header`,{className:`pagehead`,children:[(0,V.jsx)(`button`,{className:`iconbtn`,"aria-label":`Back`,onClick:()=>e(`/profile`),children:(0,V.jsx)(r,{})}),(0,V.jsx)(`h2`,{className:`grow`,children:`Account`})]}),h&&(0,V.jsx)(`p`,{className:`note`,role:`status`,children:h===`email_change`?`Your new email address is confirmed.`:`Your email is confirmed. Welcome!`}),!o&&(0,V.jsxs)(`div`,{className:`card`,children:[(0,V.jsxs)(`div`,{className:`row`,style:{gap:10},children:[(0,V.jsx)(`span`,{className:`icon-badge`,children:(0,V.jsx)(P,{size:18})}),(0,V.jsxs)(`div`,{children:[(0,V.jsx)(`h3`,{children:`Accounts aren't switched on yet`}),(0,V.jsx)(`span`,{className:`small muted`,children:`Everything is saved on this device only.`})]})]}),(0,V.jsx)(`p`,{className:`small`,children:`Accounts add sign-in, backup and sync across your devices. They need a free Supabase project (no card needed). Once it exists, enter its address and public key under Server below, or send them to Claude to build into the app.`}),(0,V.jsxs)(`button`,{className:`btn`,onClick:()=>v(`server`),children:[(0,V.jsx)(R,{size:16}),` Server settings`]})]}),o&&i&&(0,V.jsxs)(V.Fragment,{children:[(0,V.jsx)(`div`,{className:`card`,children:(0,V.jsxs)(`div`,{className:`row`,style:{gap:10},children:[(0,V.jsx)(`span`,{className:`icon-badge`,children:(0,V.jsx)(M,{size:18})}),(0,V.jsxs)(`div`,{className:`grow`,children:[(0,V.jsx)(`h3`,{style:{wordBreak:`break-all`},children:i.user.email}),(0,V.jsx)(`span`,{className:`small muted`,children:i.user.emailConfirmed?`Email confirmed`:`Email not confirmed yet`})]})]})}),(0,V.jsxs)(`div`,{className:`card`,children:[(0,V.jsxs)(`div`,{className:`cardhead`,children:[(0,V.jsx)(`span`,{className:`label`,children:`Sync`}),(0,V.jsx)(`span`,{className:`tag ${s.status===`error`?`warn`:s.status===`idle`?`good`:``}`,children:{off:`Off`,idle:`Up to date`,syncing:`Syncing…`,error:`Problem`,offline:`Offline`}[s.status]})]}),(0,V.jsxs)(`p`,{className:`small muted`,children:[`Last synced `,U(s.lastSync),s.pending?` · ${s.pending} change${s.pending===1?``:`s`} waiting to upload`:``,`. Changes save on this device first, so the app works offline and uploads when you're back online.`]}),s.message&&(0,V.jsx)(`p`,{className:`small`,role:`alert`,children:s.message}),(0,V.jsxs)(`button`,{className:`btn`,disabled:s.status===`syncing`,onClick:async()=>{await t(),n(O().status===`idle`?`Synced`:`Sync didn't finish; it will retry`)},children:[(0,V.jsx)(c,{size:16}),` Sync now`]}),(0,V.jsx)(`p`,{className:`tiny faint`,children:`Progress photos and exercise photos stay on this device only.`})]}),!!s.conflicts&&(0,V.jsx)($,{}),(0,V.jsxs)(`div`,{className:`list`,children:[(0,V.jsx)(`button`,{className:`li`,onClick:()=>v(`email`),children:(0,V.jsx)(`span`,{className:`main`,children:(0,V.jsx)(`span`,{className:`title`,children:`Change email`})})}),(0,V.jsx)(`button`,{className:`li`,onClick:()=>v(`password`),children:(0,V.jsx)(`span`,{className:`main`,children:(0,V.jsx)(`span`,{className:`title`,children:`Change password`})})}),(0,V.jsxs)(`button`,{className:`li`,onClick:()=>v(`signout`),children:[(0,V.jsx)(I,{size:18}),(0,V.jsx)(`span`,{className:`main`,children:(0,V.jsx)(`span`,{className:`title`,children:`Sign out`})})]}),(0,V.jsxs)(`button`,{className:`li danger`,onClick:()=>v(`delete`),children:[(0,V.jsx)(g,{size:18}),(0,V.jsx)(`span`,{className:`main`,children:(0,V.jsx)(`span`,{className:`title`,children:`Delete account`})})]})]})]}),o&&(0,V.jsxs)(`button`,{className:`btn sm`,onClick:()=>v(`server`),children:[(0,V.jsx)(R,{size:14}),` Server settings`]}),(0,V.jsxs)(`p`,{className:`tiny faint`,children:[(0,V.jsx)(x,{size:12}),` Sign-in is handled by Supabase Auth: passwords are hashed by the server and never stored in the app. Your rows in the database are protected by row-level security, so the server only returns data to the account that owns it.`]}),_===`password`&&(0,V.jsx)(G,{forced:m,onClose:()=>{v(null),m&&d({},{replace:!0})}}),_===`email`&&(0,V.jsx)(K,{onClose:()=>v(null)}),_===`signout`&&(0,V.jsx)(q,{onClose:()=>v(null)}),_===`delete`&&(0,V.jsx)(J,{email:i?.user.email??``,onClose:()=>v(null)}),_===`server`&&(0,V.jsx)(Y,{onClose:()=>v(null)})]})}function G({onClose:e,forced:t}){let{toast:n}=a(),[r,i]=(0,z.useState)(``),[s,c]=(0,z.useState)(``),[l,u]=(0,z.useState)(``),[d,f]=(0,z.useState)(!1),p=o(r);return(0,V.jsxs)(C,{title:t?`Choose a new password`:`Change password`,onClose:e,children:[(0,V.jsx)(b,{id:`new-pw`,label:`New password`,value:r,onChange:i,autoComplete:`new-password`}),(0,V.jsx)(`p`,{className:`tiny ${p.length?`faint`:`good`}`,children:p.length?`Needs ${p.join(`, `)}.`:`Strong enough.`}),(0,V.jsx)(b,{id:`new-pw2`,label:`Confirm new password`,value:s,onChange:c,autoComplete:`new-password`}),l&&(0,V.jsx)(`p`,{className:`autherr`,role:`alert`,children:l}),(0,V.jsx)(`button`,{className:`btn primary block`,disabled:d||!!p.length||r!==s,onClick:async()=>{f(!0),u(``);try{await S(r),n(`Password changed`),e()}catch(e){u(e instanceof Error?e.message:String(e))}finally{f(!1)}},children:`Save password`})]})}function K({onClose:e}){let[t,n]=(0,z.useState)(``),[r,i]=(0,z.useState)(``),[a,o]=(0,z.useState)(!1);return(0,V.jsx)(C,{title:`Change email`,onClose:e,children:a?(0,V.jsx)(`p`,{className:`small`,children:`Check both your old and new inboxes. The change finishes when you open the confirmation link.`}):(0,V.jsxs)(V.Fragment,{children:[(0,V.jsx)(d,{label:`New email`,children:(0,V.jsx)(`input`,{className:`input`,type:`email`,autoComplete:`email`,value:t,onChange:e=>n(e.target.value)})}),r&&(0,V.jsx)(`p`,{className:`autherr`,role:`alert`,children:r}),(0,V.jsx)(`button`,{className:`btn primary block`,disabled:!T(t),onClick:async()=>{i(``);try{await E(t),o(!0)}catch(e){i(e instanceof Error?e.message:String(e))}},children:`Send confirmation`})]})})}function q({onClose:e}){let[n,r]=(0,z.useState)(!0),[i,a]=(0,z.useState)(!1),o=H();return(0,V.jsxs)(C,{title:`Sign out?`,onClose:e,children:[o.pending>0&&(0,V.jsxs)(`p`,{className:`note warn`,children:[o.pending,` change`,o.pending===1?` hasn't`:`s haven't`,` uploaded yet. Sync first so you don't lose `,o.pending===1?`it`:`them`,` on other devices.`]}),(0,V.jsx)(m,{label:`Keep my data on this device`,hint:`Turn off on a shared device: your data is removed from it (it stays in your account).`,checked:n,onChange:r}),(0,V.jsx)(`button`,{className:`btn primary block`,disabled:i,onClick:async()=>{a(!0),await t().catch(()=>{}),n||await A(!0),await v()},children:`Sign out`})]})}function J({email:e,onClose:t}){let[n,r]=(0,z.useState)(``),[i,a]=(0,z.useState)(``),[o,s]=(0,z.useState)(!1);return(0,V.jsxs)(C,{title:`Delete account`,onClose:t,children:[(0,V.jsxs)(`p`,{className:`small`,children:[`This permanently deletes `,(0,V.jsx)(`b`,{children:e}),` and everything stored in it on the server. It can't be undone. Data on this device is removed too.`]}),(0,V.jsx)(`p`,{className:`small`,children:`Export a copy first from Settings → Your data if you might want it later.`}),(0,V.jsx)(d,{label:`Type DELETE to confirm`,children:(0,V.jsx)(`input`,{className:`input`,value:n,onChange:e=>r(e.target.value),autoCapitalize:`characters`})}),i&&(0,V.jsx)(`p`,{className:`autherr`,role:`alert`,children:i}),(0,V.jsx)(`button`,{className:`btn danger block`,disabled:n!==`DELETE`||o,onClick:async()=>{s(!0),a(``);try{await l(),await A(!0)}catch(e){a(e instanceof Error?e.message:String(e)),s(!1)}},children:`Delete my account`})]})}function Y({onClose:t}){let{toast:n}=a(),r=i(),[o,s]=(0,z.useState)(r?.url??``),[c,l]=(0,z.useState)(r?.key??``),u=/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(o.trim().replace(/\/+$/,``))&&c.trim().length>20,f=/^sb_secret_|service_role/.test(c)||(()=>{try{return JSON.parse(atob(c.split(`.`)[1])).role===`service_role`}catch{return!1}})();return(0,V.jsxs)(C,{title:`Server settings`,onClose:t,children:[(0,V.jsxs)(`p`,{className:`small muted`,children:[`From your Supabase project: Project Settings → API. Use the `,(0,V.jsx)(`b`,{children:`Project URL`}),` and the `,(0,V.jsx)(`b`,{children:`publishable`}),` (or anon) key. Never paste a secret or service_role key into an app.`]}),(0,V.jsx)(d,{label:`Project URL`,children:(0,V.jsx)(`input`,{className:`input`,placeholder:`https://xxxx.supabase.co`,value:o,onChange:e=>s(e.target.value),autoCapitalize:`none`,spellCheck:!1})}),(0,V.jsx)(d,{label:`Publishable key`,children:(0,V.jsx)(`input`,{className:`input`,placeholder:`sb_publishable_…`,value:c,onChange:e=>l(e.target.value),autoCapitalize:`none`,spellCheck:!1})}),f&&(0,V.jsx)(`p`,{className:`autherr`,role:`alert`,children:`That's a secret key. Use the publishable key instead.`}),(0,V.jsx)(`button`,{className:`btn primary block`,disabled:!u||f,onClick:()=>{e({url:o,key:c}),n(`Server saved`),t()},children:`Save`}),(0,V.jsxs)(`details`,{children:[(0,V.jsx)(`summary`,{className:`small`,children:`Database setup (run once)`}),(0,V.jsx)(`p`,{className:`tiny muted`,children:`In Supabase: SQL Editor → New query → paste → Run.`}),(0,V.jsxs)(`button`,{className:`btn sm`,onClick:async()=>{await navigator.clipboard.writeText(B).catch(()=>{}),n(`Setup SQL copied`)},children:[(0,V.jsx)(j,{size:14}),` Copy setup SQL`]}),(0,V.jsx)(`pre`,{className:`tiny`,style:{whiteSpace:`pre-wrap`,maxHeight:200,overflow:`auto`},children:B})]}),localStorage.getItem(`backend-config`)&&(0,V.jsx)(`button`,{className:`btn sm`,onClick:()=>{e(null),t()},children:`Remove server from this device`})]})}var X={profile:`Profile`,settings:`Settings`,foods:`Food`,entries:`Diary entry`,recipes:`Recipe`,meals:`Saved meal`,weights:`Weigh-in`,measurements:`Measurement`,water:`Water`,activity:`Activity day`,cardio:`Cardio`,wellness:`Wellness check-in`,exercises:`Exercise`,templates:`Routine`,programmes:`Programme`,sessions:`Workout`,supplements:`Supplement`,supplementLogs:`Supplement log`,mealPlan:`Meal plan`,shopping:`Shopping item`,checkins:`Coaching check-in`,habits:`Habit`,dayStatus:`Day status`,imports:`Import`};function Z(e,t,n){let r=t??{},i=[r.name,r.title,r.date].find(e=>typeof e==`string`&&e);return`${X[e]??e}${i?`: ${i}`:``}${n?` (deleted)`:``}`}var Q=e=>new Date(e).toLocaleString(`en-GB`,{day:`numeric`,month:`short`,hour:`2-digit`,minute:`2-digit`});function $(){let{toast:e}=a(),[t,n]=(0,z.useState)(null),[r,i]=(0,z.useState)(!1),o=()=>h().then(n,()=>n([]));(0,z.useEffect)(()=>{o()},[]);let c=async(t,n)=>{i(!0);try{n?await s(t):await D(t),e(n?`That version is back and synced`:`Kept the current version`),await o()}catch(t){e(t instanceof Error?t.message:String(t))}finally{i(!1)}};return(0,V.jsxs)(`div`,{className:`card`,"aria-label":`Sync clashes`,children:[(0,V.jsxs)(`div`,{className:`cardhead`,children:[(0,V.jsx)(`span`,{className:`label`,children:`Clashes to check`}),(0,V.jsx)(`span`,{className:`tag warn`,children:t?.length??`…`})]}),(0,V.jsx)(`p`,{className:`small muted`,children:`These changes were saved on a device after a newer version had already been saved on another one. Nothing was overwritten: the newer version is in use, and each change below is kept until you decide.`}),t?.map(e=>(0,V.jsxs)(`div`,{className:`clash`,children:[(0,V.jsx)(`div`,{className:`small`,children:(0,V.jsx)(`b`,{children:Z(e.tbl,e.data,e.deleted)})}),(0,V.jsxs)(`div`,{className:`tiny faint`,children:[`Refused `,Q(e.created_at),`; the version in use was saved `,Q(e.server_at)]}),(0,V.jsxs)(`div`,{className:`row`,style:{gap:8,marginTop:6},children:[(0,V.jsx)(`button`,{className:`btn sm`,disabled:r,onClick:()=>c(e,!1),children:`Keep current`}),(0,V.jsx)(`button`,{className:`btn sm`,disabled:r,onClick:()=>c(e,!0),children:`Use this version`})]})]},e.tbl+e.id+e.created_at))]})}export{W as default,Z as describeRow};