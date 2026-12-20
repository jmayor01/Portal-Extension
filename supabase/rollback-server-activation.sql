-- ============================================================================
-- UNDO for "server-side activation and portal sites"
--
-- Only needed if you go back to an extension version from before that change
-- (one that downloads the fingerprint and license-key lists and checks them
-- itself). Run it in the Supabase SQL Editor AFTER reverting the code.
--
-- It lets the publishable key read the enabled fingerprints and the active
-- license-key hashes again, as the old versions need. It keeps the new
-- tables (portal_sites, device_activations, app_settings) and functions,
-- which do no harm; drop them by hand if you want them gone.
-- ============================================================================

-- Fingerprints: anyone may read the ENABLED rows again.
grant select on public.allowed_fingerprints to anon;
drop policy if exists "Anyone can read enabled fingerprints" on public.allowed_fingerprints;
create policy "Anyone can read enabled fingerprints"
  on public.allowed_fingerprints for select
  to anon, authenticated
  using (enabled);

-- The old extension asks how many fingerprints exist before trusting an
-- empty list.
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

-- License keys: anyone may read the hash and active flag again.
grant select (key_hash, active) on public.license_keys to anon;
drop policy if exists "Anyone can read license keys" on public.license_keys;
create policy "Anyone can read license keys"
  on public.license_keys for select
  to anon, authenticated
  using (true);
