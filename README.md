# Portal Extension

A Chrome extension that adds shortcuts, highlighting, and automation to a team's web portal (one site per region) — plus a daily task tracker and Daily Task Report generator in its popup.

The portal addresses are **not** in this repository: an admin enters them in the Admin Panel's **Portal Sites** tab and only activated machines receive them (see [Security](#security-what-is-kept-out-of-the-source-code)).

## Documentation

- 📘 **[USER_MANUAL.md](USER_MANUAL.md)** — start here. Installing the extension, activating your license, and using it day to day.
- 📖 **[FEATURES.md](FEATURES.md)** — full reference of every feature and plugin, and what it does.

## Access

This extension only runs on machines an admin has registered. If you're not yet activated, see [USER_MANUAL.md](USER_MANUAL.md#getting-access) for how to request access.

## Releasing an update

Bump `"version"` in `Portal Extension 26.1/manifest.json` in every release (for example `26.9.9` -> `26.9.10`). The popup compares the version on disk with the running version to tell users an update is waiting, so the number must go up each release. Users update with the popup's **Update now** button (after running `updater/setup-update-button.bat` once), or by running `git pull` themselves and clicking Reload.


## Security: what is kept out of the source code

Nothing in this repository names the portal, its addresses or the team, and
there is no secret in it. Everything sensitive lives in Supabase:

- **Activation is decided by the server.** The setup page sends the SHA-256 of
  the typed license key; the function `activate_device` checks that this
  machine's fingerprint is on the allowlist and enabled and that the key is
  active, then issues a random token (only its hash is stored, in
  `device_activations`). The extension calls `check_device` on start-up and
  every 5 minutes; an admin disabling the machine or the key locks it within
  about 5 minutes. When the server can't be reached, the last answer is kept.
- **The fingerprint and license-key lists are not readable with the public
  key** any more; only signed-in admins can read them.
- **Portal addresses** (table `portal_sites`) are returned only to an
  activated, enabled machine. `manifest.json` lists no portal: the user allows
  the sites once when Chrome asks (setup page, or the popup when an admin adds
  a site), and the extension then registers its page scripts for exactly those
  sites. Page checks in the code look at the path only (`/Task/Queue`, ...).
- **Support email and the report header** (table `app_settings`) are set in
  the Admin Panel's **Portal Sites** tab, under **Settings**.

What still gives hints: the page paths and element names the features look
for, and the site list shown under *Site access* in `chrome://extensions` on an
installed copy.

Installations activated before this change move to the server automatically
on their next check (they still hold the key hash), and are asked once to
allow the portal sites.

To undo the database part after reverting the code, run
`supabase/rollback-server-activation.sql`.

## Fingerprint allowlist database

The list of authorized machines is stored in Supabase so admins can change it from the Admin Panel. To set up a new Supabase project for it, run `supabase/setup.sql` in that project's SQL Editor (instructions are at the top and bottom of the file), then put the project URL and publishable key in `Portal Extension 26.1/js/supabase-config.js` and its URL in `host_permissions` in `manifest.json`. Then add the portal sites, license keys and settings in the Admin Panel.

In the Admin Panel's **Fingerprints** tab, each machine has an **Enabled**
switch: a disabled machine keeps its row but loses access within about 5
minutes, and can be switched back on at any time. Tick several rows (Shift-click
selects a range, the header box selects all) to **Enable**, **Disable** or
**Remove** them together. The server checks the machine's state every time
the extension asks (`check_device`). Existing projects: re-run
`supabase/setup.sql` once to add the `enabled` column; every current
fingerprint stays enabled.

## Admin accounts and roles

Admins sign in to the **Admin Panel** with a Supabase email/password account.
The panel is organised into tabs — **Fingerprints**, **Task Types & Colors**,
**Vuln Groups**, **Note Templates**, **Default Settings**, **Portal Sites**, **Licenses** and **Admins** — with a **Remember me** box that
keeps the session on the device between visits.

There are two roles:

- **Superadmin** can do everything: manage fingerprints, task types, vuln
  groups, note templates, default settings and portal sites, add/edit/delete **license keys**, and create or remove both admins
  and other superadmins (and promote/demote roles).
- **Admin** can manage fingerprints, task types, vuln groups, note templates, default settings and portal sites and create more
  **admin** accounts, but cannot create superadmins, cannot see superadmin
  users in the Admins tab, and can only **view** the license keys.

Managing users is done from the **Admins** tab via the `add_admin` /
`list_admins` / `set_admin_role` / `remove_admin` SQL functions in
`supabase/setup.sql`, so **re-run that file** in the SQL Editor after updating.
Re-running auto-promotes the earliest admin to superadmin when none exists yet;
there are snippets at the bottom of `setup.sql` to promote/demote a specific
email. The last superadmin cannot be removed or demoted.

Creating accounts uses Supabase Auth email sign-up, so enable it under
**Authentication -> Providers -> Email**. If email confirmation is on, the new
user must confirm their address before signing in.

## License keys

The setup page activates a machine only when the user enters a valid license
key. That list is now managed from the **Licenses** tab (superadmins add / edit
/ delete; admins view). Only the SHA-256 **hash** of each key is stored in
Supabase (table `license_keys`) — never the plaintext — and nothing about the
keys is in the extension. The setup page hashes what the user types and the
server checks it (`activate_device`). `setup.sql` adds no keys: create them in
the Licenses tab. Turning a key off, or deleting it, locks every machine that
activated with it within about 5 minutes.

## Task types and colours

The colour picker in the popup is driven by a **task-type catalogue** stored in
the same Supabase project (table `task_types`, created by `supabase/setup.sql`).
Each task type has a name, a short badge, a default colour, and the portal's
numeric task-type IDs it paints (`portal_ids`, and `sgp_ids` for the portal site whose key is `sgp`).

- **Admins** add, recolour, hide or remove task types from the **Admin Panel**
  (Task Types & Colors section). Changes reach every user within about 5 minutes.
- **Users** can still recolour any task in their own popup; that choice is saved
  locally (`taskColorOverrides` in `chrome.storage`) and never touches the shared
  list. The reset buttons revert a task to the admin-managed default.
- To make a **new** task type actually colour tiles on the portal, give it the
  portal's numeric task-type ID(s) when adding it.
- Offline / before the first sync, the bundled list in
  `Portal Extension 26.1/js/task-types.js` is used. Keep it in step with the seed
  rows in `supabase/setup.sql`.

## Vulnerability groups (Issues-tab Highlight)

The Issues tab's **Highlight** dropdown ("Highlight Vulnerability Group by Manual
Module Type") is also driven from Supabase (table `code_groups`). Each row is one
manual-module group — a name shown in the dropdown and the set of vulnerability
IDs that belong to it. Picking a group turns those vulnerabilities red on the
portal.

- **Admins** add, edit (rename, change the ID list, show/hide) or delete groups
  from the **Admin Panel** (Vuln Groups tab). IDs are entered separated by
  commas, spaces or new lines and may contain letters (e.g. `D90001`). Changes
  reach every user within about 5 minutes.
- Offline / before the first sync, the bundled list in
  `Portal Extension 26.1/js/code-groups.js` is used. Keep it in step with the
  seed rows in `supabase/setup.sql`.

## Note templates (Agent page "Generate ... Notes" buttons)

The text of the four notes the Dynamic Agent Details Plugin copies (Preparation,
Handover, Monitor Completion and QA1) lives in Supabase (table `note_templates`).

- **Admins and superadmins** edit it from the **Admin Panel** (Note Templates
  tab): type the note as it should be pasted, and click a value such as
  `{username}`, `{SLA}` or `{critical}` to insert it; it is filled in from the
  scan when the note is generated. The tab shows a live preview with sample
  values, warns about unknown `{values}` (they are copied as typed) and has
  **Restore default**. Changes reach every user within about 5 minutes.
- Offline / before the first sync, the bundled text in
  `Portal Extension 26.1/js/note-templates.js` is used (it is also the
  "default"). Keep it in step with the seed rows in `supabase/setup.sql`.
- Existing projects: re-run `supabase/setup.sql` once to create the table; the
  seed reproduces the notes exactly as before.

## Default scan settings (Scan Overview "Highlight all not default settings")

The settings this feature checks on a Dynamic / DAST Automated Overview page
live in Supabase (table `default_settings`): the setting name exactly as the
page shows it, and its default value (empty = the field should be blank). A
setting whose value differs turns bold red, with the default in its tooltip.

- **Admins and superadmins** add, edit, turn off (**Checked**) or remove
  settings from the **Admin Panel** (Default Settings tab). Changes reach every
  user within about 5 minutes and apply to open Overview pages without a reload.
- Offline / before the first sync, the bundled list in
  `Portal Extension 26.1/js/default-settings.js` is used. Keep it in step with
  the seed rows in `supabase/setup.sql`.
- Existing projects: re-run `supabase/setup.sql` once to create the table; the
  seed holds the same 19 settings the extension checked before.
