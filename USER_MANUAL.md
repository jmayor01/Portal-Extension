# Portal Extension — User Manual

A practical, step-by-step guide to getting set up and using the extension day to day. For a full description of every individual feature, see [FEATURES.md](FEATURES.md) — this manual focuses on *how to use it*, not an exhaustive list of what every checkbox does.

---

## Getting Access

The extension only works on machines an admin has registered. You don't need to do anything special to get your fingerprint — the extension generates and shows it to you automatically the first time you try to activate (see [Activating Your License](#activating-your-license) below). If your machine isn't recognized, the activation screen gives you a ready-made **📧 Email Admin for Access** button with your fingerprint already filled in — just send it and wait for confirmation that you've been added.

---

## Installing the Extension

1. Get the project folder onto your machine (clone or pull the repository).
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked**.
5. Select the `Portal Extension 26.1` folder.
6. The extension icon should now appear in your toolbar. If nothing was activated yet, an **Activate License** tab opens automatically.

### Keeping It Up to Date

**One-time setup for the Update button** (do this once per computer):

1. Make sure **Git for Windows** is installed (you already used git to clone the repository).
2. In your copy of the repository, open the `updater` folder and double-click **`setup-update-button.bat`**. It needs no admin rights. It only registers the updater so the button can start it — it creates no scheduled task and nothing runs in the background.
3. Fully close the browser and reopen it.

**To update**, open the popup and click **⬇️ Update now** (at the bottom). A small window appears while it downloads the new version, then the extension reloads itself. Portal pages that were open show a "refresh this page" notice — click **Refresh**.

The button only works if you cloned with git (not a ZIP), loaded the extension from the `Portal Extension 26.1` folder of that clone, and haven't edited files in your copy (edits stop the update instead of being overwritten).

**If the popup says Git couldn't be found**, click **Install Git**. It downloads Portable Git from the official Git for Windows releases on GitHub into your own user folder (`%LOCALAPPDATA%\Programs\Git`), so no admin rights are needed. It checks the download's checksum (and its signature, if it has one) before unpacking it. When it's done, click **Update now** again. You can also install Git yourself: `winget install --id Git.Git -e --scope user`, Git for Windows, or GitHub Desktop.

**When a new version is out**, the extension tells you: Chrome shows a notification ("Portal Extension … is available"), the extension icon gets a green **NEW** badge, and the popup's **About** tab gets an orange dot and says which version is available and what's new. Click the notification (or open the popup → **About**) and click **Update now**. It checks about every 30 minutes and notifies you once per version; the badge stays until you've updated. (This only works once a team lead has entered the new version in the Admin Panel, below.)

**If you can't use the button** (for example, your computer blocks the setup script): run `git pull` in the repository folder yourself, then click **🔄 Reload to finish update** in the popup, or the 🔄 icon on the extension's card in the browser's extensions page. To turn the button off, run `remove-update-button.bat`.

### Switching to This Version

This version gives the extension a fixed ID. Your browser treats it as a new extension once, so:

1. In `chrome://extensions`, click **Remove** on the old Portal Extension.
2. `git pull`, then **Load unpacked** the `Portal Extension 26.1` folder again.
3. Activate your license again and send your new fingerprint to your admin, then re-enter your settings and portal credentials.

This is a one-time step; later updates keep your settings.

---

## Activating Your License

1. The **Activate License** page opens automatically on first install (or click the extension icon, which redirects you there if you're not yet licensed).
2. Enter the license key you were given and click **Activate**.
3. If your machine isn't registered yet, you'll see an **Unauthorized Machine** message with your fingerprint and an **Email Admin for Access** button — send that email and wait to be added.
4. Once your fingerprint is registered and your license key is valid, the page asks for **one more step**: click **Allow access** and accept Chrome's prompt, so the extension can run on the portal. Then the tab closes on its own. Reload any portal tabs that were already open.

If an admin adds a new portal site later, the popup shows **Allow access** at the top; click it once.

You only need to do this once per machine, unless an admin later removes your fingerprint (see [If You See "Extension Locked"](#if-you-see-extension-locked) below).

---

## Using the Popup

Click the extension icon in your toolbar to open the control panel.

### Today's Tasks & Daily Task Report

- Tasks you're actively working (any task tile showing a "Work Task" button) are logged into today's list automatically just by visiting the Task Queue page.
- Click **Add Task** to add one manually, or edit any cell directly in the table.
- Click **Save Tasks** to keep your changes.
- Click **Copy Tasks** to copy the table as a formatted table you can paste into an email or Teams message.
- At the end of your shift, click **Generate DTR** — it builds your full Daily Task Report from the table plus your saved name/email, copies it to your clipboard, and opens a blank email ready for you to paste it into.
- Click **Clear Tasks** to reset the list for the day (you'll be asked to confirm).

### Turning On the Plugins You Want

1. Click **Show Settings** to expand the plugin toggles.
2. Turn on whichever plugins are useful to you (see [FEATURES.md](FEATURES.md) for what each one does — they're grouped by which portal tab they apply to: Task Queue, Scan Overview, Issues, History, Tasks, and Agent Details).
3. Click **Save Configuration**.
4. Refresh the portal page for changes to take effect.

Prefer to turn everything on or off at once? Use **Enable All Plugins** / **Disable All Plugins**.

### Saving Your Portal Credentials

Click **Show Advanced Settings**, then under **Portal Accounts** enter your username and password for each region and click **Save Credential**. This only matters if you enable the **AutoLogin** plugin, which uses these to log you in automatically on that region's login page.

### Personalizing Fonts and Task Colors

Still under **Show Advanced Settings**:
- Pick a font from the dropdown and click **Save Fontstyle Configuration** to change the font used across the portal.
- Adjust any task-type color swatch (used by the **Color Coded Task** plugin) and click **Save Color Configuration**. Each swatch has its own reset button; **Reset Default Colors** resets all of them at once.

### User Details

Fill in your Username, Shift, Full Name, Email, and scan-file save location under **User Details** — these feed into the Daily Task Report and the note-generation plugin on Agent Detail pages.

---

## Using the Plugins on the Portal

Once a plugin is enabled and saved, just browse to the relevant portal page and it activates automatically — there's nothing further to click to "run" it (with the exception of buttons the plugins themselves add, like a "Generate Notes" button, which you click when you're ready to use it).

For what each individual plugin does, see the tables in [FEATURES.md](FEATURES.md#3-task-queue-plugins) — they're organized by page: Task Queue, Scan Overview, Issues, History, Tasks, and Agent Details.

---

## If You See "🔒 Extension Locked"

This banner means the extension no longer recognizes your machine as licensed — most often because an admin removed your fingerprint from the allowlist, or your license data got cleared somehow. Click **Activate License** on the banner to go back through [Activating Your License](#activating-your-license). If that still doesn't work, contact your admin.

---

## Getting Help

If something isn't working as expected, or you need your fingerprint registered, contact your admin. The setup page shows the support email your admins have set.

---

## For Team Leads: the Admin Panel

If you've been given admin access, open the **🔐 Admin Panel** button at the bottom of the popup and sign in with your admin email and password.

- **To give someone access:** paste the fingerprint they emailed you, optionally type their name, and click **Add Fingerprint**. They can activate right away; everyone else's extension picks up the change within about 5 minutes.
- **To revoke access:** click **Remove** next to their fingerprint. They lose access within about 5 minutes.
- **To announce a new version:** after the new version is pushed to GitHub, go to **Settings**, put it in **Latest version** (click **Use this extension's version** if your own extension is already updated), optionally write a short **What's new**, and click **Save settings**. Everyone on an older version gets a notification within about 30 minutes. Clear the field to stop announcing.

*Setup for the update notice (once, by whoever manages the Supabase project):* run this in the Supabase SQL Editor. It lets the extension read only the latest version and its notes, nothing else from the settings:

```sql
create or replace function public.latest_release()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'version', coalesce((select s.value from public.app_settings s where s.key = 'latest_version'), ''),
    'notes',   coalesce((select s.value from public.app_settings s where s.key = 'latest_notes'), ''));
$$;

revoke all on function public.latest_release() from public, anon, authenticated;
grant execute on function public.latest_release() to anon, authenticated;
```

Until it's run, the extension simply shows no update notices.

**Forgot your password?** On the sign-in screen click **Forgot password?**, enter your email and click **Send reset link**. Open the email and click **Reset password**: a page opens where you type your new password twice. Then sign in to the Admin Panel with it. A reset link works once and expires after a while; send a new one if it says it has expired. If the link opens a page that won't load, copy that page's address, go back to the Admin Panel's **Forgot password?** screen, click **The link didn't open?** and paste it there.

*Setup (once, by whoever manages the Supabase project):* in Supabase → **Authentication → URL Configuration → Redirect URLs**, add `chrome-extension://pkbnclnalfjgedpdgfcddfbhdjlgafhe/html/reset.html` (the extension's ID is fixed by the `key` in `manifest.json`). Without it, the link falls back to the project's Site URL and won't open. (Optional: with custom SMTP set up, `supabase/email-templates/reset-password.html` adds a code to the email, which the panel also accepts.)

Changes are saved online, so there's nothing to commit or push. Admin accounts are created by whoever manages the Supabase project (see `supabase/setup.sql`).
