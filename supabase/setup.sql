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
drop policy if exists "Anyone can read the allowlist" on public.allowed_fingerprints;
create policy "Anyone can read the allowlist"
  on public.allowed_fingerprints for select
  to anon, authenticated
  using (true);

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
