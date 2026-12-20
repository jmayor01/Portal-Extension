# Portal Extension

A Chrome extension for the Fortify on Demand APJ team that adds shortcuts, highlighting, and automation across the AMS/EU/EMEA/SGP/APAC admin portals — plus a daily task tracker and Daily Task Report generator in its popup.

## Documentation

- 📘 **[USER_MANUAL.md](USER_MANUAL.md)** — start here. Installing the extension, activating your license, and using it day to day.
- 📖 **[FEATURES.md](FEATURES.md)** — full reference of every feature and plugin, and what it does.

## Access

This extension only runs on machines an admin has registered. If you're not yet activated, see [USER_MANUAL.md](USER_MANUAL.md#getting-access) for how to request access.

## Releasing an update

Bump `"version"` in `Portal Extension 26.1/manifest.json` in every release (for example `26.9.9` -> `26.9.10`). The popup compares the version on disk with the running version to tell users an update is waiting, so the number must go up each release. Users update with the popup's **Update now** button (after running `updater/setup-update-button.bat` once), or by running `git pull` themselves and clicking Reload.


## Fingerprint allowlist database

The list of authorized machines is stored in Supabase so admins can change it from the Admin Panel and every user gets it automatically. To set up a new Supabase project for it, run `supabase/setup.sql` in that project's SQL Editor (instructions are at the top and bottom of the file), then put the project URL and publishable key in `Portal Extension 26.1/js/supabase-config.js` and its URL in `host_permissions` in `manifest.json`.

In the Admin Panel's **Fingerprints** tab, each machine has an **Enabled**
switch: a disabled machine keeps its row but loses access within about 5
minutes, and can be switched back on at any time. Tick several rows (Shift-click
selects a range, the header box selects all) to **Enable**, **Disable** or
**Remove** them together. Extensions only ever download enabled fingerprints
(the database hides disabled ones from them), so this works on older extension
versions too. Existing projects: re-run `supabase/setup.sql` once to add the
`enabled` column; every current fingerprint stays enabled.

## Admin accounts and roles

Admins sign in to the **Admin Panel** with a Supabase email/password account.
The panel is organised into tabs — **Fingerprints**, **Task Types & Colors**,
**Vuln Groups**, **Note Templates**, **Default Settings**, **Licenses** and **Admins** — with a **Remember me** box that
keeps the session on the device between visits.

There are two roles:

- **Superadmin** can do everything: manage fingerprints, task types, vuln
  groups, note templates and default settings, add/edit/delete **license keys**, and create or remove both admins
  and other superadmins (and promote/demote roles).
- **Admin** can manage fingerprints, task types, vuln groups, note templates and default settings and create more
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
Supabase (table `license_keys`) and shipped — never the plaintext — the same
secrecy level as the old hard-coded list. The setup page hashes what the user
types and checks it against the active hashes it has synced, with the bundled
`Portal Extension 26.1/js/license-keys.js` as the offline fallback. Keep that
file in step with the seed rows in `supabase/setup.sql`.

## Task types and colours

The colour picker in the popup is driven by a **task-type catalogue** stored in
the same Supabase project (table `task_types`, created by `supabase/setup.sql`).
Each task type has a name, a short badge, a default colour, and the portal's
numeric task-type IDs it paints (`portal_ids`, and `sgp_ids` for the SGP portal).

- **Admins** add, recolour, hide or remove task types from the **Admin Panel**
  (Task Types & Colors section). Changes reach every user within about 5 minutes,
  the same way the fingerprint allowlist does.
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
