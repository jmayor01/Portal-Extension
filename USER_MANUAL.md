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

### Turning On Automatic Updates

Do this once per computer, after installing the extension:

1. Make sure **Git for Windows** is installed (you already used git to clone the repository).
2. In your copy of the repository, open the `updater` folder and double-click **`setup-auto-update.bat`**. It needs no admin rights. It should say "Automatic updates are on."

That's all. From then on:
- Every 30 minutes, a hidden Windows task downloads any new version from GitHub (`git pull`).
- The extension notices and reloads itself onto the new version when you're away from the computer (idle for 5 minutes or locked), or straight away if no portal page is open, so it doesn't interrupt your work.
- **To update right away**, click **⬇️ Update now** at the bottom of the popup. A page opens, downloads the newest version and reloads the extension onto it. The first time, your browser asks whether to open **Portal Extension Updater**: tick **Always allow** and click **Open**.
- If an update was downloaded while you were working, the popup also shows **⬇️ Load it now**.
- Portal pages that were open during an update show a small "Portal Extension was updated" notice: click **Refresh**.

The bottom of the popup shows whether automatic updates are on and when they last ran.

Automatic updates only work if:
- you cloned the repository with git (not downloaded a ZIP);
- you loaded the extension from the `Portal Extension 26.1` folder of that clone;
- you haven't edited files in your copy. If you have, updates are skipped instead of overwriting your changes, and the popup says so.

If you move the repository folder, run `setup-auto-update.bat` again from the new place. To turn automatic updates off, run `remove-auto-update.bat`.

**Updating by hand** (if you can't use the updater): `git pull` the repository, then go to `chrome://extensions` and click the reload icon (🔄) on the extension's card. Pulling new code alone doesn't update the running extension.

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
4. Once your fingerprint is registered and your license key is valid, you'll see **License Activated Successfully!** and the tab closes on its own.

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

Click **Show Advanced Settings**, then under **Portal Accounts** enter your username and password for each region (AMS, EMEA, SGP, APAC, EU) and click **Save Credential**. This only matters if you enable the **AutoLogin** plugin, which uses these to log you in automatically on that region's login page.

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

If something isn't working as expected, or you need your fingerprint registered:

📧 **jmayor@opentext.com**

---

## For Team Leads: the Admin Panel

If you've been given admin access, open the **🔐 Admin Panel** button at the bottom of the popup and sign in with your admin email and password.

- **To give someone access:** paste the fingerprint they emailed you, optionally type their name, and click **Add Fingerprint**. They can activate right away; everyone else's extension picks up the change within about 5 minutes.
- **To revoke access:** click **Remove** next to their fingerprint. They lose access within about 5 minutes.

Changes are saved online, so there's nothing to commit or push. Admin accounts are created by whoever manages the Supabase project (see `supabase/setup.sql`).
