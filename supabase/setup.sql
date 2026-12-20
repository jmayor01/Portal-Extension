-- ============================================================================
-- Portal Extension: online fingerprint allowlist
--
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste
-- this whole file -> Run. Running it again is safe.
--
-- What it sets up:
--   allowed_fingerprints  the allowlist every extension downloads.
--                         Anyone with the publishable key can READ it (the
--                         entries are hashes of random install IDs).
--                         Only admins can ADD or REMOVE entries.
--   admins                which Supabase Auth users are admins. Managed
--                         here in the dashboard, never from the extension.
-- ============================================================================

create table if not exists public.allowed_fingerprints (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  label       text check (char_length(label) <= 200),
  added_at    timestamptz not null default now(),
  added_by    uuid default auth.uid() references auth.users (id) on delete set null
);

create table if not exists public.admins (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

-- enabled: false = the machine is switched off (keeps its row, loses access).
-- Added for the Admin Panel's Enable / Disable; existing rows stay enabled.
alter table public.allowed_fingerprints
  add column if not exists enabled boolean not null default true;

alter table public.allowed_fingerprints enable row level security;
alter table public.admins enable row level security;

-- Table privileges: read for everyone, add/remove for signed-in users
-- (the policies below then limit add/remove to admins).
revoke all on public.allowed_fingerprints from anon, authenticated;
grant select on public.allowed_fingerprints to anon, authenticated;
grant insert (fingerprint, label), delete on public.allowed_fingerprints to authenticated;

revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;

-- Policies
-- Extensions only ever see ENABLED fingerprints, so a disabled machine loses
-- access even on an extension version that does not know about "enabled".
-- Admins see every row so they can switch machines back on.
-- (Two policies: the anon role cannot read public.admins, so the admin check
-- must only ever run for signed-in users.)
drop policy if exists "Anyone can read the allowlist" on public.allowed_fingerprints;
drop policy if exists "Anyone can read enabled fingerprints" on public.allowed_fingerprints;
create policy "Anyone can read enabled fingerprints"
  on public.allowed_fingerprints for select
  to anon, authenticated
  using (enabled);

drop policy if exists "Admins can read every fingerprint" on public.allowed_fingerprints;
create policy "Admins can read every fingerprint"
  on public.allowed_fingerprints for select
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "Admins can add fingerprints" on public.allowed_fingerprints;
create policy "Admins can add fingerprints"
  on public.allowed_fingerprints for insert
  to authenticated
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "Admins can remove fingerprints" on public.allowed_fingerprints;
create policy "Admins can remove fingerprints"
  on public.allowed_fingerprints for delete
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

-- Admins can rename a fingerprint's label and enable / disable it.
grant update (label, enabled) on public.allowed_fingerprints to authenticated;
drop policy if exists "Admins can edit fingerprints" on public.allowed_fingerprints;
create policy "Admins can edit fingerprints"
  on public.allowed_fingerprints for update
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

-- An admin can see their own row (that is how the extension checks
-- "am I an admin?" and how the policies above find it). No one can see the
-- full admin list through the API.
drop policy if exists "Admins can see their own admin row" on public.admins;
create policy "Admins can see their own admin row"
  on public.admins for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Current list from js/fingerprints.js, so nothing is lost. These were made
-- with the old fingerprint formula and no longer match anyone; remove them
-- in the Admin Panel once everyone has re-registered.
insert into public.allowed_fingerprints (fingerprint, label) values
  ('ddbf05fe262f774297436f9b56c44192faaf16d20696ec9758b9c62967258cd9', 'Imported from fingerprints.js (old formula)'),
  ('92edad28ee00cf9c07961c36a642532d2b1f2c0a56854b5ec0f7ae348d404f4d', 'Imported from fingerprints.js (old formula)'),
  ('33d60f9730fa1167295c7a147044e15315d14f190143dd79e51e1c97f0d4c747', 'Imported from fingerprints.js (old formula)'),
  ('248ac5b148f9fc90df04d65cb9fb3d61712a1b710cce36dd5b53572e02978bdf', 'Imported from fingerprints.js (old formula)'),
  ('a37654fa73c2e20bffbe548893d6820dee9e887c87ce3b03b61059391aa12778', 'Imported from fingerprints.js (old formula)'),
  ('68b5ee027a1b8a4e10f143e0dc9378586b91bfb0182b087c117878854a5599f7', 'Imported from fingerprints.js (old formula)'),
  ('5d07afd7b08aa854934c095522b65a91fb17b78a23349b571f8d0ceff33d4965', 'Imported from fingerprints.js (old formula)'),
  ('b2423a0b3b1b8ec22fe9990f0f1fda76261d77a1e79d788041c1a929552275bd', 'Imported from fingerprints.js (old formula)'),
  ('3296044a45c99f317cb2c17992074fd29f4c214ec74c51a7b7487806e4104d77', 'Imported from fingerprints.js (old formula)'),
  ('05157f910c1e36bc70869cd92172ee98de80d2762bcb66d608ee6d9b481aa4cf', 'Imported from fingerprints.js (old formula)'),
  ('bdf902f7a3e9da2a7cfc6fdad15810aa69e44f89fcb45d924f07ebacdc993148', 'Imported from fingerprints.js (old formula)'),
  ('94b24fcab95d5fe84d6f03a83512fb1368fcfc68294515bfed6921cd9c4345c6', 'Imported from fingerprints.js (old formula)'),
  ('1cae41978232cdf96cefaf6b907fe59d68bcc90d3d4e24bba779f0dac5701050', 'Imported from fingerprints.js (old formula)'),
  ('ed338294eeb14899cd4cd79f3ab5c58b38755877e42b89d4f2a0f25d8b516163', 'Imported from fingerprints.js (old formula)'),
  ('7d028e044ef564d72ab826919b9df7dac1f4e9749d42718d4f27ed5470b6a7af', 'Imported from fingerprints.js (old formula)'),
  ('7634fe1d9fbc2e185056ba262f1af41b3886c50bb654a50ec488f4b21fdec1a2', 'Imported from fingerprints.js (old formula)'),
  ('d5ea2e6492ad3f9c65666a055f0e64eaca1fb39589b2a8528b75f04dc318ce84', 'Imported from fingerprints.js (old formula)'),
  ('d5c96afb42a1c094bed5ce0a22e0f86f95707fad3661cfd2fd12d2e5ab423160', 'Imported from fingerprints.js (old formula)'),
  ('a4b9064bd244bb0f6d7f6f06ac00c12f815de2b11ff47bc6b0a180e668d3c3c1', 'Imported from fingerprints.js (old formula)'),
  ('263ea9d9095aa7ff59268052fa835779184daee063a87895249b45a9ab671d9e', 'Imported from fingerprints.js (old formula)'),
  ('5e1d640e3f1eceb84117515fa0885fb83fc58a1d2ffe7ea0fe7138c2ccf6ec76', 'Imported from fingerprints.js (old formula)'),
  ('3a90b7c53ca6ed5c8f12b5a4b1662fd3ae85803eb9aef62488251c3c638d8207', 'Imported from fingerprints.js (old formula)'),
  ('f3b580e94bb0c69db35ce107b550ad632894820ddcacda9e0982d13094315bac', 'Imported from fingerprints.js (old formula)'),
  ('3cc467cd12c0f2160383c33f9d126aad19b95fe7952f70d414ce485b3fc7c136', 'Imported from fingerprints.js (old formula)')
on conflict (fingerprint) do nothing;

-- ============================================================================
-- MAKE YOURSELF AN ADMIN (after running everything above)
--
-- 1. Authentication -> Users -> Add user -> Create new user. Enter your email
--    and a password, tick "Auto Confirm User", and create it.
-- 2. Put that email below, select ONLY the two lines below, and click Run:
--
-- insert into public.admins (user_id)
-- select id from auth.users where email = 'admin@example.com';
--
-- Do the same for each other admin. To remove an admin:
--
-- delete from public.admins
-- where user_id = (select id from auth.users where email = 'admin@example.com');
-- ============================================================================


-- ============================================================================
-- Portal Extension: task-type colour catalogue (added for the dynamic
-- "Color Picker per Task" feature).
--
-- task_types  the list of task categories every extension downloads and shows
--             in the popup's colour picker. Each row carries a default colour
--             and the portal's numeric task-type IDs it paints. Anyone with
--             the publishable key can READ it; only admins can ADD / EDIT /
--             REMOVE rows (same model as allowed_fingerprints above).
--
--             portal_ids  numeric data-task-type-id values this category paints
--                         on the AMS/EU/EMEA/APAC portals.
--             sgp_ids     the same, for the SGP portal (its IDs differ).
--
-- Users can still recolour any category in their own popup; that choice is
-- saved locally on their machine and never touches this table.
-- ============================================================================

create table if not exists public.task_types (
  key           text primary key check (key ~ '^[a-z0-9_]{1,40}$'),
  label         text not null check (char_length(label) between 1 and 80),
  short_name    text not null default '' check (char_length(short_name) <= 24),
  icon          text not null default 'fa-tag' check (char_length(icon) <= 40),
  default_color text not null default '#cccccc' check (default_color ~* '^#[0-9a-fA-F]{6}$'),
  portal_ids    integer[] not null default '{}',
  sgp_ids       integer[] not null default '{}',
  sort_order    integer not null default 0,
  active        boolean not null default true,
  updated_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid() references auth.users (id) on delete set null
);

alter table public.task_types enable row level security;

-- Read for everyone, add/edit/remove for signed-in users; the policies below
-- then limit writes to admins.
revoke all on public.task_types from anon, authenticated;
grant select on public.task_types to anon, authenticated;
grant insert, update, delete on public.task_types to authenticated;

drop policy if exists "Anyone can read task types" on public.task_types;
create policy "Anyone can read task types"
  on public.task_types for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins can add task types" on public.task_types;
create policy "Admins can add task types"
  on public.task_types for insert
  to authenticated
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "Admins can edit task types" on public.task_types;
create policy "Admins can edit task types"
  on public.task_types for update
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "Admins can remove task types" on public.task_types;
create policy "Admins can remove task types"
  on public.task_types for delete
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

-- Seed the categories the extension shipped with, so the picker looks the same
-- on day one. 'portal_ids' / 'sgp_ids' come from the colour map that used to be
-- hard-coded in js/asset/queue.js. Re-running leaves existing rows untouched.
insert into public.task_types (key, label, short_name, icon, default_color, portal_ids, sgp_ids, sort_order) values
  ('prep',     'Preparation and Setup',       'PS',         'fa-cog',            '#ffb55a', '{64,9}',   '{9}',  1),
  ('monitor',  'Monitoring Webinspect',       'Monitor',    'fa-search',         '#8CA4CC', '{4}',      '{10}', 2),
  ('qa1',      'Quality 1',                   'QA1',        'fa-star',           '#7ad3c6', '{5}',      '{11}', 3),
  ('auth',     'Authentication and Session',  'AS',         'fa-lock',           '#beb9db', '{84,10,11}','{84}', 4),
  ('business', 'Business Logic',              'BL',         'fa-code',           '#90E0EF', '{85}',     '{85}', 5),
  ('access',   'Access Control',              'AC',         'fa-key',            '#9bdcde', '{12}',     '{}',   6),
  ('input',    'Input Validation',            'IV',         'fa-check-square-o', '#D0ECE7', '{13}',     '{}',   7),
  ('qa2',      'Quality 2',                   'QA2',        'fa-star-o',         '#eacec4', '{14}',     '{}',   8),
  ('review',   'Review',                      'RW',         'fa-comments',       '#dccef7', '{6}',      '{7}',  9),
  ('rem1',     'Remediation 1',               'Rem1',       'fa-wrench',         '#E8DAEF', '{49}',     '{}',   10),
  ('rem2',     'Remediation 2',               'Rem2',       'fa-wrench',         '#F2D7D5', '{50}',     '{}',   11),
  ('work',     'Work',                        'Work',       'fa-briefcase',      '#baf1e4', '{46}',     '{}',   12),
  ('qw',       'Quality',                     'QW',         'fa-check-circle',   '#cf91b1', '{21}',     '{21}', 13),
  ('da',       'DA Quality',                  'DA Quality', 'fa-line-chart',     '#91cfa1', '{88}',     '{}',   14),
  ('vc',       'Vulnerability Challenge',     'VC',         'fa-shield',         '#CFCD91', '{20}',     '{}',   15),
  ('validate', 'Validate',                    'Validate',   'fa-check',          '#b8a9c9', '{54}',     '{54}', 16),
  ('advance',  'Advance',                     'Advance',    'fa-forward',        '#e3b3ab', '{16}',     '{}',   17)
on conflict (key) do nothing;


-- ============================================================================
-- Portal Extension: admin account management (added so admins can create and
-- manage other admins from the Admin Panel instead of the Supabase dashboard).
--
-- Creating the Supabase Auth user itself still happens through the public
-- sign-up endpoint (the Admin Panel calls it); these helpers only decide who
-- is an admin. They are SECURITY DEFINER and each re-checks that the caller is
-- already an admin, so the admins table keeps its "no direct writes" policy.
--
-- NOTE: for the Admin Panel's "Create admin account" to work, the project must
-- allow email sign-ups (Authentication -> Providers -> Email). If "Confirm
-- email" is on, the new admin must click the confirmation link before they can
-- sign in; the admin row is created either way.
-- ============================================================================

-- Roles: every admin row is either a 'superadmin' (can do everything, including
-- managing license keys and creating/removing superadmins) or a plain 'admin'
-- (same powers over fingerprints / task types / vuln groups, but can only see
-- and manage other admins, never superadmins, and can only VIEW license keys).
-- Existing rows default to 'admin'; to avoid locking anyone out of the new
-- superadmin-only features, the earliest admin is promoted to superadmin when
-- no superadmin exists yet. Change roles later from the Admin Panel (or with
-- the snippet at the very bottom of this file).
alter table public.admins
  add column if not exists role text not null default 'admin'
  check (role in ('superadmin', 'admin'));

update public.admins set role = 'superadmin'
  where user_id = (select user_id from public.admins order by added_at asc limit 1)
    and not exists (select 1 from public.admins where role = 'superadmin');

-- Add an existing Auth user (by id) to the admins list with a role. Any admin
-- may add a plain admin; only a superadmin may add a superadmin. An existing
-- admin's role is left unchanged here (use set_admin_role to promote/demote).
drop function if exists public.add_admin(uuid);
drop function if exists public.add_admin(uuid, text);
create or replace function public.add_admin(target uuid, new_role text default 'admin')
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  if not exists (select 1 from public.admins ad where ad.user_id = auth.uid()) then
    raise exception 'Only an admin can add admins' using errcode = '42501';
  end if;
  if new_role not in ('superadmin', 'admin') then
    raise exception 'Invalid role' using errcode = '22023';
  end if;
  if new_role = 'superadmin'
     and not exists (select 1 from public.admins ad where ad.user_id = auth.uid() and ad.role = 'superadmin') then
    raise exception 'Only a superadmin can add superadmins' using errcode = '42501';
  end if;
  insert into public.admins (user_id, role) values (target, new_role) on conflict (user_id) do nothing;
end;
$$;

-- List the admins with their email and role (admins only). A superadmin sees
-- everyone; a plain admin sees only other plain admins (superadmins are hidden).
-- auth.users is not otherwise readable through the API.
drop function if exists public.list_admins();
create or replace function public.list_admins()
  returns table (user_id uuid, email text, added_at timestamptz, role text)
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  if not exists (select 1 from public.admins ad where ad.user_id = auth.uid()) then
    raise exception 'Only an admin can list admins' using errcode = '42501';
  end if;
  return query
    select a.user_id, u.email::text, a.added_at, a.role
    from public.admins a
    join auth.users u on u.id = a.user_id
    where exists (select 1 from public.admins s where s.user_id = auth.uid() and s.role = 'superadmin')
       or a.role = 'admin'
    order by a.added_at;
end;
$$;

-- Change an admin's role. Superadmin only; refuses to demote the last superadmin.
drop function if exists public.set_admin_role(uuid, text);
create or replace function public.set_admin_role(target uuid, new_role text)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  if not exists (select 1 from public.admins ad where ad.user_id = auth.uid() and ad.role = 'superadmin') then
    raise exception 'Only a superadmin can change roles' using errcode = '42501';
  end if;
  if new_role not in ('superadmin', 'admin') then
    raise exception 'Invalid role' using errcode = '22023';
  end if;
  if new_role = 'admin'
     and (select role from public.admins where user_id = target) = 'superadmin'
     and (select count(*) from public.admins where role = 'superadmin') <= 1 then
    raise exception 'Cannot demote the last superadmin' using errcode = 'P0001';
  end if;
  update public.admins set role = new_role where user_id = target;
end;
$$;

-- Remove an admin. A plain admin may remove plain admins; only a superadmin may
-- remove a superadmin, and never the last one.
drop function if exists public.remove_admin(uuid);
create or replace function public.remove_admin(target uuid)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  caller_is_super boolean;
  target_role text;
begin
  if not exists (select 1 from public.admins ad where ad.user_id = auth.uid()) then
    raise exception 'Only an admin can remove admins' using errcode = '42501';
  end if;
  select exists (select 1 from public.admins ad where ad.user_id = auth.uid() and ad.role = 'superadmin')
    into caller_is_super;
  select ad.role into target_role from public.admins ad where ad.user_id = target;
  if target_role is null then
    return;
  end if;
  if target_role = 'superadmin' and not caller_is_super then
    raise exception 'Only a superadmin can remove a superadmin' using errcode = '42501';
  end if;
  if target_role = 'superadmin'
     and (select count(*) from public.admins where role = 'superadmin') <= 1 then
    raise exception 'Cannot remove the last superadmin' using errcode = 'P0001';
  end if;
  delete from public.admins where user_id = target;
end;
$$;

revoke all on function public.add_admin(uuid, text) from anon, authenticated;
revoke all on function public.list_admins() from anon, authenticated;
revoke all on function public.set_admin_role(uuid, text) from anon, authenticated;
revoke all on function public.remove_admin(uuid) from anon, authenticated;
grant execute on function public.add_admin(uuid, text) to authenticated;
grant execute on function public.list_admins() to authenticated;
grant execute on function public.set_admin_role(uuid, text) to authenticated;
grant execute on function public.remove_admin(uuid) to authenticated;


-- ============================================================================
-- Portal Extension: manual-module vulnerability groups (added for the dynamic
-- "Highlight Vulnerability Group by Manual Module Type" feature in the Issues
-- tab).
--
-- code_groups  the list of manual-module categories the Issues-tab "Highlight"
--              dropdown offers. Each row is one module type with the set of
--              vulnerability IDs that belong to it; picking it in the dropdown
--              turns those vulnerabilities red. Anyone with the publishable key
--              can READ it; only admins can ADD / EDIT / REMOVE rows (same
--              model as task_types above).
--
--              key     stable slug, also the dropdown's option value.
--              label   text shown in the dropdown.
--              codes   the vulnerability IDs (manual module) in this group.
-- ============================================================================

create table if not exists public.code_groups (
  key        text primary key check (key ~ '^[a-z0-9_]{1,40}$'),
  label      text not null check (char_length(label) between 1 and 80),
  codes      text[] not null default '{}',
  sort_order integer not null default 0,
  active     boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);

alter table public.code_groups enable row level security;

-- Read for everyone, add/edit/remove for signed-in users; the policies below
-- then limit writes to admins.
revoke all on public.code_groups from anon, authenticated;
grant select on public.code_groups to anon, authenticated;
grant insert, update, delete on public.code_groups to authenticated;

drop policy if exists "Anyone can read code groups" on public.code_groups;
create policy "Anyone can read code groups"
  on public.code_groups for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins can add code groups" on public.code_groups;
create policy "Admins can add code groups"
  on public.code_groups for insert
  to authenticated
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "Admins can edit code groups" on public.code_groups;
create policy "Admins can edit code groups"
  on public.code_groups for update
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "Admins can remove code groups" on public.code_groups;
create policy "Admins can remove code groups"
  on public.code_groups for delete
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

-- Seed the four module types the extension shipped with, so the Highlight
-- dropdown works the same on day one. 'codes' come from the codeGroups object
-- that used to be hard-coded in js/asset/issues.js. Re-running leaves existing
-- rows untouched.
insert into public.code_groups (key, label, codes, sort_order) values
  ('auth', 'Auth & Session'  , '{"4720","4722","4728","5153","10512","10543","10595","10963","10965","10977","11201","11278","11279","11288","11289","11303","11304","11365","11367","11500","11637","11638","D90001","D90002","D90003","D90005","D90007","D90008","D90009","D90019","D90022","D90023","D90025","D90035","D90049","D90050","D90055","D90056","D90062","D90063","D90067","D90070","D90073","D90074","D90077","D90080","D90083","D90084","D90088","D90079","11661","11496"}', 1),
  ('access', 'Access Control'  , '{"746","909","3186","10209","10210","10211","10212","10213","10214","10215","10216","10217","10218","10219","10220","10221","10222","10223","10224","10235","10241","10287","10479","10753","10810","10811","10830","10831","10832","11226","11227","11228","11229","11230","11231","11232","11233","11234","11236","11295","11342","D90003","D90004","D90008","D90014","D90018","D90020","D90029","D90036","D90039","D90046","D90047","D90051","D90064","D90065","D90066","D90071","D90078","D90082","D90084","D90091","D90079","11293","11294","11392","745","10834","1498","3508","10932","10965","10342","10779","11285","5474","D90098","10423","10763","11312","11389","10227"}', 2),
  ('business', 'Business Logic'  , '{"10287","11202","11385","D90001","D90003","D90031","D90039","D90047","D90048","D90065","D90066","D90068","D90069","D90084","D90091","D90084","D90096","D90079","909"}', 3),
  ('input', 'Input Validation', '{"742","3582","3836","4423","5649","5650","5658","10044","10395","10705","10782","10842","10962","11202","11222","10282","11270","11299","11501","11514","11515","11534","D90013","D90017","D90026","D90066","D90085","D90086","D90089","D90091","D90092","D90093","D90097","D90079","10731"}', 4)
on conflict (key) do nothing;


-- ============================================================================
-- Portal Extension: license keys (added so superadmins can manage which keys
-- activate the extension from the Admin Panel, instead of editing setup.js).
--
-- license_keys  the SHA-256 hashes of the license keys the setup page accepts.
--               Only the hash is stored (never the plaintext), the same secrecy
--               level as the old hard-coded list. The setup page hashes what the
--               user types and checks it against the active hashes it has synced.
--               Anyone with the publishable key can read the hash + active flag
--               (the extension needs them to validate activation); the human-
--               readable label is visible to signed-in admins only. Only
--               SUPERADMINS can add / edit / remove rows; plain admins can view.
-- ============================================================================

create table if not exists public.license_keys (
  id         uuid primary key default gen_random_uuid(),
  label      text not null default '' check (char_length(label) <= 80),
  key_hash   text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  active     boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);

alter table public.license_keys enable row level security;

-- The extension (anon) may read only the hash + active flag; signed-in admins
-- read the whole row (incl. the label). Writes are limited to superadmins by
-- the policies below.
revoke all on public.license_keys from anon, authenticated;
grant select (key_hash, active) on public.license_keys to anon;
grant select on public.license_keys to authenticated;
grant insert, update, delete on public.license_keys to authenticated;

drop policy if exists "Anyone can read license keys" on public.license_keys;
create policy "Anyone can read license keys"
  on public.license_keys for select
  to anon, authenticated
  using (true);

drop policy if exists "Superadmins can add license keys" on public.license_keys;
create policy "Superadmins can add license keys"
  on public.license_keys for insert
  to authenticated
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid()) and a.role = 'superadmin'));

drop policy if exists "Superadmins can edit license keys" on public.license_keys;
create policy "Superadmins can edit license keys"
  on public.license_keys for update
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid()) and a.role = 'superadmin'))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid()) and a.role = 'superadmin'));

drop policy if exists "Superadmins can remove license keys" on public.license_keys;
create policy "Superadmins can remove license keys"
  on public.license_keys for delete
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid()) and a.role = 'superadmin'));

-- Seed the keys the extension shipped with (hashes only), so activation keeps
-- working. These came from allowedLicenseHashes in js/setup.js. Re-running
-- leaves existing rows untouched.
insert into public.license_keys (label, key_hash, sort_order) values
  ('APJTEAM', '9aa94e31e90dced542f3e540f8390df17ffde60d92aeafcf4b58a9173d4009df', 1),
  ('APJ', 'a05e38e1e48ee2d80721d31777d46c9a83ab237295b839960608b033d642605b', 2),
  ('EMEA', '7e3a78f9aa16d14453f363271db2973b903b3949684f0f4be5abba0d3f070460', 3),
  ('NALA', '49d1b8b62184ec495253d77182ea0488b03dd6aa020db1d22aced7da02733f0c', 4),
  ('AVALON', '20f5ef1259f6d3f7fe51b5bafac61af2082ad2e3321ac0919bf7ab8316c45e14', 5),
  ('JMAYOR01', '3e5844bb153304013c902e36b8c9d19389e7266bd06be7f7f87b55a950936248', 6),
  ('', 'bdf902f7a3e9da2a7cfc6fdad15810aa69e44f89fcb45d924f07ebacdc993148', 7),
  ('', '1cae41978232cdf96cefaf6b907fe59d68bcc90d3d4e24bba779f0dac5701050', 8)
on conflict (key_hash) do nothing;


-- ============================================================================
-- MAKE YOURSELF A SUPERADMIN (optional)
--
-- Re-running this file auto-promotes the earliest admin to superadmin when no
-- superadmin exists, so you normally do not need this. To make a specific admin
-- a superadmin, put their email below, select ONLY these two lines, and Run:
--
-- update public.admins set role = 'superadmin'
-- where user_id = (select id from auth.users where email = 'admin@example.com');
--
-- To demote a superadmin back to a plain admin (never the last superadmin):
--
-- update public.admins set role = 'admin'
-- where user_id = (select id from auth.users where email = 'admin@example.com');
-- ============================================================================


-- ============================================================================
-- Portal Extension: note templates (added so admins can edit the text of the
-- "Generate Preparation / Handover / Monitor Completion / QA notes" buttons on
-- the Agent Detail page from the Admin Panel).
--
-- note_templates  one row per note button. body is plain text; {placeholder}
--                 tokens such as {username} or {SLA} are filled in from the
--                 scan when the note is generated (the list is in
--                 js/note-templates.js). Anyone with the publishable key can
--                 READ it; admins AND superadmins can EDIT it. The four rows are
--                 fixed (one per button), so there is no delete from the panel.
-- ============================================================================

create table if not exists public.note_templates (
  key        text primary key check (key ~ '^[a-z0-9_]{1,40}$'),
  name       text not null check (char_length(name) between 1 and 80),
  body       text not null check (char_length(body) between 1 and 10000),
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);

alter table public.note_templates enable row level security;

-- Read for everyone; add/edit for signed-in users, limited to admins below.
revoke all on public.note_templates from anon, authenticated;
grant select on public.note_templates to anon, authenticated;
grant insert, update on public.note_templates to authenticated;

drop policy if exists "Anyone can read note templates" on public.note_templates;
create policy "Anyone can read note templates"
  on public.note_templates for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins can add note templates" on public.note_templates;
create policy "Admins can add note templates"
  on public.note_templates for insert
  to authenticated
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "Admins can edit note templates" on public.note_templates;
create policy "Admins can edit note templates"
  on public.note_templates for update
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

-- Stamp every edit with its time and author, whatever the client sends.
create or replace function public.note_templates_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists note_templates_touch on public.note_templates;
create trigger note_templates_touch
  before update on public.note_templates
  for each row execute function public.note_templates_touch();

-- Seed the four notes exactly as the extension generated them before they
-- became editable. Re-running leaves edited rows untouched.
insert into public.note_templates (key, name, body, sort_order) values
  ('prep', 'Preparation Notes', $note$Preparation and Setup
[{username} | {shift} Shift | {currentDate}]
Status (Running/Paused/Complete): {stat}
{vmname}
Machine: {vm}
Scan Policy used (Standard/Passive): {policy} Policy
FOD Elapsed Time: {SLA}
WI Duration: {duration}
Scan ID:
Tree Restricted to Directory (Y/N): {restrictToDirectory}
Allow form submission during crawl (Y/N): {allowFormSubmissions}
Generate unique authentication (Y/N): {generateunique}
Added custom 404's or 500's: N/A
Added Exclusion/Sampling Regex: N/A
Network Authentication:, Proxy or VPN (Y/N): N
Credential used: 
Login Macro(Y/N): {loginmacro}
Does the application allow concurrent sessions (Y/N): 
Scan effecting Scan Log Errors: 
{crawlc}
{auditc}
{smartc}
Attacks Sent: {attacksent}
Total Requests: {totalrequest}
Failed Requests: {failedreq}
Logouts: {logout}
Macro Playbacks: {macro}
Others:$note$, 1),
  ('handover', 'Handover Notes', $note$HANDOVER
[{username} | {shift} Shift | {currentDate}]
Status (Running/Paused/Complete): {stat}
{vmname}
Machine: {vm}
Scan Policy used (Standard/Passive): {policy} Policy
FOD Elapsed Time: {SLA}
WI Duration: {duration}
Scan ID: {scanid}
Tree Restricted to Directory (Y/N): {restrictToDirectory}
Allow form submission during crawl (Y/N): {allowFormSubmissions}
Generate unique authentication (Y/N): {generateunique}
Added custom 404's or 500's: N/A
Added Exclusion/Sampling Regex: N/A
Account locked out (Traffic Monitor)(Y/N): N
Protected Pages in tree (Y/N): 
Scan effecting Scan Log Errors: 
{crawlc}
{auditc}
{smartc}
Attacks Sent: {attacksent}
Total Requests: {totalrequest}
Failed Requests: {failedreq}
Logouts: {logout}
Macro Playbacks: {macro}$note$, 2),
  ('complete', 'Monitor Completion Notes', $note$COMPLETED
[{username} | {shift} Shift | {currentDate}]
Status (Running/Paused/Complete): {stat}
{vmname}
Machine: {vm}
Scan Policy used (Standard/Passive): {policy} Policy
FOD Elapsed Time: {SLA}
WI Duration: {duration}
Scan ID:{scanid}
Tree Restricted to Directory (Y/N): {restrictToDirectory}
Allow form submission during crawl (Y/N): {allowFormSubmissions}
Generate unique authentication (Y/N): {generateunique}
Added custom 404's or 500's: N/A
Added Exclusion/Sampling Regex: N/A
Credentials:
Account locked out (Traffic Monitor)(Y/N): N
Protected Pages in tree (Y/N): 
Scan effecting Scan Log Errors: 
{crawlc}
{auditc}
{smartc}
Attacks Sent: {attacksent}
Total Requests: {totalrequest}
Failed Requests: {failedreq}
Logouts: {logout}
Macro Playbacks: {macro}
Backup Scan file Location: 
{location}
Reminders:
-completed$note$, 3),
  ('qa1', 'QA1 Notes', $note$QA1
[{username} | {shift} Shift | {currentDate}]
WI Scan Owner : 
Wi Scan Owner Shift : 
Status: QA 1 COMPLETED
SLA Timer Elapsed: {SLA}
Vuln Count:
Critical - {critical}
High - {high}
Medium - {medium}
Low - {low}
Info - {info}
BP - {bestpractice}
FP - 0$note$, 4)
on conflict (key) do nothing;


-- ============================================================================
-- Portal Extension: default scan settings (added so admins can edit what the
-- Scan Overview "Highlight all not default settings" feature checks).
--
-- default_settings  one row per setting on a Dynamic / DAST Automated Overview
--                   page. label is the setting name exactly as the page shows
--                   it; expected is its default value ('' = should be empty).
--                   A setting whose value differs is shown in bold red.
--                   Anyone with the publishable key can READ it; admins AND
--                   superadmins can ADD / EDIT / REMOVE rows.
-- ============================================================================

create table if not exists public.default_settings (
  key        text primary key check (key ~ '^[a-z0-9_]{1,40}$'),
  label      text not null check (char_length(btrim(label)) between 1 and 120),
  expected   text not null default '' check (char_length(expected) <= 500),
  sort_order integer not null default 0,
  active     boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);

-- One rule per setting name (case-insensitive).
create unique index if not exists default_settings_label_key
  on public.default_settings (lower(btrim(label)));

alter table public.default_settings enable row level security;

revoke all on public.default_settings from anon, authenticated;
grant select on public.default_settings to anon, authenticated;
grant insert, update, delete on public.default_settings to authenticated;

drop policy if exists "Anyone can read default settings" on public.default_settings;
create policy "Anyone can read default settings"
  on public.default_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins can add default settings" on public.default_settings;
create policy "Admins can add default settings"
  on public.default_settings for insert
  to authenticated
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "Admins can edit default settings" on public.default_settings;
create policy "Admins can edit default settings"
  on public.default_settings for update
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

drop policy if exists "Admins can remove default settings" on public.default_settings;
create policy "Admins can remove default settings"
  on public.default_settings for delete
  to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

-- Stamp every edit with its time and author (reuses the note_templates helper).
drop trigger if exists default_settings_touch on public.default_settings;
create trigger default_settings_touch
  before update on public.default_settings
  for each row execute function public.note_templates_touch();

-- Seed the settings the extension checked before they became editable.
-- Re-running leaves existing rows untouched.
insert into public.default_settings (key, label, expected, sort_order) values
  ('environment_facing', 'Environment Facing', 'External', 1),
  ('restrict_to_directory_and_subdirectories', 'Restrict to directory and subdirectories', 'No', 2),
  ('allow_form_submissions_during_crawl', 'Allow form submissions during crawl', 'Yes', 3),
  ('exclude_urls_which_contain', 'Exclude URLs which contain', '(not specified)', 4),
  ('include_urls', 'Include URLs', '(not specified)', 5),
  ('use_fortify_on_demand_connect', 'Use Fortify on Demand Connect', 'No', 6),
  ('proxy_ip_address', 'Proxy IP Address', '', 7),
  ('proxy_account', 'Proxy Account', '', 8),
  ('password', 'Password', '', 9),
  ('connection_timestamp', 'Connection Timestamp', '', 10),
  ('generate_unique_authentication', 'Generate unique authentication', 'No', 11),
  ('additional_authentication_instructions', 'Additional Authentication Instructions', '(not required)', 12),
  ('concurrent_request_threads', 'Concurrent Request Threads', 'Standard', 13),
  ('generate_waf_virtual_patch', 'Generate WAF Virtual Patch', 'No', 14),
  ('pre_assessment_call', 'Pre-Assessment Call', 'No', 15),
  ('additional_notes', 'Additional Notes', '(none)', 16),
  ('apis_manifest_path', 'APIs Manifest Path', '', 17),
  ('additional_instructions', 'Additional Instructions', '(no details)', 18),
  ('user_agent', 'User Agent', 'Desktop browser', 19)
on conflict do nothing;


-- ============================================================================
-- Portal Extension: allowlist size (added with fingerprint Enable / Disable).
--
-- The extension ignores an empty allowlist download, because a misconfigured
-- database also answers []. When every fingerprint is disabled the answer is
-- legitimately empty; this returns how many rows exist (enabled or not) so
-- the extension can tell the two apart. It reveals a number, nothing else.
-- ============================================================================

create or replace function public.allowlist_size()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.allowed_fingerprints;
$$;

revoke all on function public.allowlist_size() from public;
grant execute on function public.allowlist_size() to anon, authenticated;
