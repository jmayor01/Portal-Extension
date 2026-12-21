# Portal Extension — Feature Reference

This document describes every feature the Portal Extension provides: what it does, where it applies, and where to configure it. It covers the security/licensing system, the popup control panel, and every plugin that runs on the portal sites set in the Admin Panel.

Settings are toggled from the extension's popup (click the toolbar icon). Most plugins are off by default — enable the ones you want under **Show Settings** in the popup, then click **Save Configuration**.

---

## 1. Security & Licensing System

The extension only works on machines an admin has explicitly registered. This is enforced everywhere the extension runs (the popup, the setup page, and every portal page plugin).

### Machine Fingerprint
Each installation gets a random ID generated once and persisted locally, and the fingerprint is the SHA-256 hash of that ID. This identifies the specific browser installation, not the person — and unlike deriving it from browser/OS properties, it never changes on its own (earlier versions hashed the browser's user agent string, which changes with every Chrome update and caused machines to silently fall out of authorization days after activation; this was fixed by switching to a persisted random ID instead).

### License Activation (`setup.html`)
Shown automatically on first install, or whenever the extension isn't yet licensed. The user:
1. Enters a license key (issued by an admin). Only its SHA-256 hash is sent.
2. The server (`activate_device`) checks the machine's fingerprint and the key. If the fingerprint isn't on the allowlist, the page shows an "Unauthorized Machine" message with the fingerprint (click to copy) and, when an admin has set a support email, a pre-filled **Email Admin for Access** button.
3. If both check out, the server issues a token and the list of portal sites.
4. **One more step:** Chrome asks the user to allow the extension on those sites (**Allow access**). Then the page closes.

Re-opening `setup.html` on an already-activated machine asks the server again rather than trusting a cached flag — if access was later revoked, the activation form reappears instead of an "already activated" message.

### Fingerprint Allowlist and server check (online, in Supabase)
The list of authorized machines lives in a Supabase database (table `allowed_fingerprints`; see `supabase/setup.sql`). Admins change it from the **Admin Panel** — no code edits, commits or pushes needed.
- The extension never downloads the list. It asks the server about its own machine (`check_device`) on start-up and every 5 minutes, and keeps the last answer so it keeps working offline.
- So a new user can activate as soon as an admin has added them, and disabling or removing a machine (or its license key) locks it within about 5 minutes.
- Only signed-in admins can read the fingerprint and license-key lists; the extension's public key cannot. The database enforces this.
- `supabase/setup.sql` seeds no fingerprints and no license keys, so re-running it never brings deleted ones back.

### Portal Sites (online, in Supabase)
The portal addresses are not in the source code or `manifest.json`. Admins keep them in the Admin Panel's **Portal Sites** tab (key, tab name, address, order, active). Activated machines receive the active sites with each server check; the user allows them once in Chrome (setup page, or an **Allow access** notice in the popup when a new site appears), and the extension runs its page features on exactly the allowed sites. The site key links a site to its saved login in the popup and its region tab on the Task Queue.

The same tab has **Settings**: the support email shown on the setup page, and the header lines of the Daily Task Report (also shown under the popup title).

### Enforcement
Every real feature — every portal plugin in `content.js`, and the popup's controls — checks `LicenseGuard.isLicensed()` (in `js/auth.js`) before doing anything. An unlicensed or de-registered machine sees a "🔒 Extension Locked" banner on the portal instead of any plugin running, and the popup redirects to the activation page instead of showing its controls. This re-checks live, so revoking a fingerprint takes effect the next time the page or popup is opened (no need to wait for a full browser restart).

### Admin Panel (`admin.html`)
Open it with the **🔐 Admin Panel** button in the popup. Admins sign in with their own Supabase account (email + password):
- **Registered Fingerprints** — every allowed fingerprint with an optional name and the date it was added, with add / remove controls. Changes are saved online straight away.
- Only accounts listed in the database's `admins` table can sign in or make changes. Admins are added and removed in the Supabase dashboard (see the end of `supabase/setup.sql`), not from the extension.

---

## 2. Popup Control Panel

Opened by clicking the extension's toolbar icon.

### Today's Tasks
A daily task tracker (Scan ID, Portal, Task Name, Status, Remarks):
- **Add Task** — adds a blank editable row.
- **Save Tasks** — persists the table for today's date.
- **Copy Tasks** — copies the table as a formatted HTML table (paste into Outlook/Teams).
- **Clear Tasks** — clears today's list (with a confirmation prompt).
- **Generate DTR** — builds a full Daily Task Report (header, the task table, and a blank "Training/Other Learning Activities" section) using your saved Full Name and Email, copies it to the clipboard, and opens a blank Outlook email with the subject pre-filled.
- Tasks are also captured automatically: visiting the Task Queue page logs any task showing a "Work Task" button into today's list (deduplicated).

### Portal Credentials
Per-region login (Username/Password) for each portal site (matched by the site's key), used by the **AutoLogin** plugin (see below). **Save Credential** / **Reset Credential** buttons. Passwords are stored encrypted (AES-GCM, with a key that can't be read out of the browser), so they can't be read by simply opening the extension's storage. This protects against casual viewing, not against someone with full access to your computer and browser profile. If the browser's site data for the extension is cleared, saved passwords can't be decrypted and need to be entered again.

### Font Style
Pick a font from a large preset list; applied site-wide on portal pages via the **Change Font Style** setting.

### Task Color Picker
Customize the background color used for each task category on the Task Queue (Preparation, Monitoring, QA1, Authentication, Business Logic, Access Control, Input Validation, QA2, Review, Remediation 1/2, Work, Quality, DA Quality, Vulnerability Challenge) — used by the **Color Coded Task** plugin. Each swatch has an individual reset button, plus a **Reset Default Colors** button for all of them.

### User Details
Username, Shift, Full Name, Email, and a scan-file save location — used by the DTR generator and the note-generation plugin below.

### Configuration Buttons
- **Save Configuration** — saves everything (fonts, colors, user details, plugin toggles) at once.
- **Enable All Plugins** / **Disable All Plugins** — bulk toggle every plugin checkbox.
- **Reset All** — clears all settings back to defaults.

---

## 3. Task Queue Plugins
*(Apply to the Task Queue page, e.g. `.../Task/Queue`)*

| Setting | What it does |
|---|---|
| **Display Portal Shortcuts** | Adds a rounded bar of region tabs (one per portal site in the Admin Panel, Portal Sites) above the task list; the current region is filled blue. Each tab shows a live count of pending tasks (gray = 0, yellow = under 10, red = 10 or more; "…" while loading), and hovering shows "N tasks waiting". A **Scanner Farm** button sits on the right. |
| **Filter by Assessment Type** | Adds an "Assessment type" row of chips above the task list: **All** with the total, then one chip per Dynamic / DAST assessment type with its count. Click a chip to show only that type, click it again or **All** to show every task. It combines with **Filter by Task Type** (for example IV tasks on Dynamic+ Website Assessment scans only). |
| **Filter by Task Type** | Adds a row of rounded chips next to "My Assigned Tasks": an **All** chip with the total, then one chip per task type on the page in that type's color with its count. Click a chip to show only that type (the other chips fade and the selected one gets a blue ring); click it again or **All** to show every task. Works with or without Color Coded Task. |
| **Color Coded Task** | Colors each task tile's background based on its task type, using the colors set in the popup's Task Color Picker. Also scrolls the browser tab title to show the total task count. |
| **Priority Scan / Nearing SLA Highlight** | Compares each task's elapsed time with its SLA (in days) and adds a small progress bar under **Elapsed**: green while there is time, amber in the last day, red once the SLA has run out. Tasks in their last day get an amber **Due in 22h 44m** label and an amber outline; overdue tasks get a red **Overdue by 4h 10m** label and a red outline. Hover the bar for the percentage of the SLA used. If a tile has no SLA value, tasks 2+ days old still get the red **Prioritized** label. |
| **Blackout Scanning Window Highlight** | Bolds and color-codes "Blackout Begins" (red), "Blackout Ends" (green), and "Inside Blackout Window" (brown) labels so blackout status is easy to spot at a glance. |
| **Display Tester Names and Connect Status** | For each task tile, reads the scan's detail pages in the background and adds one line of stage pills under the tile, e.g. **AS ✓** Ana › **BL ✓** Ben › **AC ⏸** Ana *waiting* › **IV ●** Ben *assigned* (QA1/QA2/REM on Review tasks; PS/M on Monitor and QA tasks). Each stage chip uses that task's color from Color Coded Task (including colors you pick in the popup), and the small icon in it shows the status: green ✓ done, amber ⏸ waiting, blue ● assigned, indigo ▶ in progress. The pill for the tile's own task is outlined; hover a pill for the portal's full text. Connect status and automated scan status appear as small labels under the task name (Connect: Yes in red). Stages not assigned yet show as ○ *Not assigned yet* (or *Available*). The task type is read from the task-type list, so it also works on sites with their own task-type IDs (the "sgp" site). Names are shown as plain text. |
| **Display Claimed Machine on Task Queue** | Fetches each task's Overview page and shows which scanner VM is assigned directly on the tile, with a link to it (or a "claim a machine" shortcut if unassigned). |

---

## 4. Scan Overview Plugins
*(Apply to a scan's Overview page)*

| Setting | What it does |
|---|---|
| **Scanning Window Conversion** | Shows the scan's schedule as a week timeline in Manila time (UTC+8), with exact times (e.g. 9:00 AM – 9:00 PM). Hours that cross midnight land on the right day. A status bar says whether scanning is allowed right now and when the next window opens or the current one closes, with a countdown. Hover an hour to see it in both time zones. Switch to the scan's own time zone, open a table view, copy a summary, or collapse the card. If every hour of the week is allowed, the status says **No scanning window** (scanning allowed at any time, no blackout hours); the grid and table still show the schedule. |
| **Display all notes on original format with proper spacing** | Fixes the "Additional Authentication Instructions" note field so multi-line text keeps its original line breaks instead of collapsing into one line. |
| **Highlight all not default settings** | Compares a list of scan settings (Environment Facing, Restrict to Directory, Allow Form Submissions, Proxy settings, etc.) against their expected default values and bolds/reddens any label whose value differs from the default — quick way to spot non-standard configuration. The list of settings and their defaults is editable by admins and superadmins in the Admin Panel's **Default Settings** tab. |
| **Copy Scan Name Button** | Adds a button to copy the full scan name (breadcrumb) to the clipboard, plus a button to copy the current page URL. |
| **Copy Credential Button** | Makes the Username/Password (and Role, if shown) table cells click-to-copy, and adds a combined "copy both" column per row. |
| **Dynamic Site URL Button** | Adds buttons next to "Dynamic Site URL" to copy the full requested URL, copy just the domain, and generate a ready-to-use allowed-host regex for that domain. |
| **Scanner Assignment Button** | Adds a shortcut next to the scan status: if unassigned, a link to the Scanner Farm to claim a machine; if assigned, a link to that machine plus a button to copy "scan name – VM name" to the clipboard. |

---

## 5. Issues Tab Plugins
*(Apply to a scan's Issues tab)*

| Setting | What it does |
|---|---|
| **Highlight Possible Duplicate Vulnerability** | Colors a vulnerability group's badge red whenever its count isn't exactly 1 (a possible duplicate). Also adds a `Ctrl+Shift+Z` shortcut to copy the current domain + page path shown in the code viewer. |
| **Highlight Vulnerability Group by Manual Module Type** | Adds a "Highlight" dropdown (Auth & Session / Access Control / Business Logic / Input Validation) that bolds and reddens the group headers whose vulnerability code belongs to the selected category. |
| **Add Scrollbar on vulnerability list** | Makes the vulnerability list panel sticky with its own scrollbar (capped at ~70% of viewport height) instead of scrolling the whole page. |
| **Out of Scope and Outdated vulnerability Checker** | On a Dynamic / DAST Automated Issues page, shows a "Scope & response check" strip of three cards: the scan's **Requested URL** (from its Overview page, with Copy; for an API scan — Assessment Type containing "API" — with no site URL, it says the URL can't be read from the collection file), **Domain** (the open vulnerability's request Host vs. the scan's domain: Matched, or Unmatched / possibly out of scope with both hosts shown) and **Response date** (the response's Date header vs. the scan start: Up to date or Out of date, with both dates). It waits until the vulnerability's HTTP request has finished loading and stopped changing before showing a result ("Checking…" until then), re-checks automatically when another vulnerability is opened, and has a Re-check button. The Host and Date values it used are highlighted in the request/response. |
| **Stick Issues Tab Navigations** | Fixes the Issues/Publisher/Filter panel to the bottom-right of the screen (so it stays visible while scrolling) and widens the main content column. |
| **Issue Validation Detection** | Watches the Issues filter list for an "ISSUEVALIDATION" filter; if present, highlights it red and pops an alert suggesting the scan file be re-imported. |

---

## 6. History Tab Plugin
*(Applies to the EventLog / History tab)*

| Setting | What it does |
|---|---|
| **Align history logs table for better visibility** | Fixes the history log table's column widths and enables text wrapping in each cell, so long entries don't overflow or get cut off. |

---

## 7. Tasks Tab Plugin
*(Applies to a scan's Tasks tab)*

| Setting | What it does |
|---|---|
| **Check All Done Button** | Adds a "Check All Done" shortcut that ticks every "Done" checkbox on the tab at once, and wires the Resume/Take Task buttons to refresh the page after being clicked. |

---

## 8. Dynamic Agent Details Plugin
*(Applies to an Agent Detail page, `.../Agent/Detail/...`)*

| Setting | What it does |
|---|---|
| **Add Generate Preparation/Handover/Monitor Completion/QA notes Button** | Adds a **Copy notes** panel under the scan URL on an Agent Detail page, with four labelled buttons: **Preparation**, **Handover**, **Monitor complete** and **QA1**. The buttons stay disabled (with a spinner) while the scan's details load, then the panel shows which scan the notes are for and when the data was read. Each button pulls the scan's live data (status, duration, SLA, traffic stats, vulnerability counts, scan settings, assigned VM, event log scan ID, etc. — fetched from related pages in the background), formats it into a ready-to-paste note using your saved Username/Shift/Location, copies it to the clipboard, turns green ("Copied") and shows a confirmation toast. The data is then refreshed in the background for the next note; **Refresh** reads it again on demand, and choosing another scan in the dropdown reloads it. The text of each note is editable by admins and superadmins in the Admin Panel's **Note Templates** tab. |

---

## 9. Other Plugins

| Setting | What it does |
|---|---|
| **Enable Dark Mode** | Switches the portal's color scheme to dark mode. |
| **Hide Publish Scan Button** | Removes the "Publish" button on Overview/Tasks/etc. pages unless the currently assigned task is specifically a "Review" task. |
| **Stick Navigation Bar** | Pins the portal's primary navigation bar to the top of the page while scrolling. |
| **AutoLogin** | On a portal login page, automatically fills in the saved Username/Password for that region (from the popup's Portal Credentials) and submits the form. |

A site-wide **Change Font Style** and an **auto-refresh** timer (reloads the page on an interval, if configured) also apply across all portal pages regardless of which plugins above are enabled.

---

## 10. Background Behavior

Runs continuously while the browser is open (not tied to any single tab):

- **New-version notice** — an admin enters the newest version (and an optional "What's new") in the Admin Panel's Settings; they are stored in `app_settings` (`latest_version`, `latest_notes`) and read through the public function `latest_release()`, which returns only those two values. The background worker asks every 30 minutes and when the browser starts; when the published version is newer than the running one (compared number by number, e.g. 26.12.21), it shows a Chrome notification once per version (needs the `notifications` permission), a green **NEW** badge on the extension icon, and an orange dot plus the version and notes on the popup's About tab. Clicking the notification opens the popup on About. If the function is missing or the server can't be reached, nothing is shown. Installing is still the **Update now** button below.
- **Update button** — the popup's **Update now** button updates the extension through a native-messaging helper (`updater/portal-updater.ps1`, registered once by `updater/setup-update-button.bat`). The helper runs `git pull` in the clone — a window is shown, nothing runs in the background — and the extension then reloads onto the new files. It only runs when the button is clicked, and only this extension may start it. If the helper isn't set up, the popup still offers a manual `git pull` + **Reload** path. Local edits or commits stop the update instead of being overwritten.
- **Live Task Queue counters** — every 5 seconds, fetches each allowed portal site's Task Queue page and pushes the pending-task counts to any open portal tab, powering the region badges used by **Display Portal Shortcuts**. If Chrome puts the extension's background worker to sleep, a 30-second alarm wakes it and the 5-second refresh resumes, so counts are never more than about 30 seconds old.
- **Auto-open setup on install** — the first time the extension is installed, if no license is active yet, it automatically opens the activation page.

---

## 11. Not Currently Active

- **`html/sidebar.html`** (a Vulnerability Library search tool) exists in the codebase but isn't wired into the extension's manifest — it isn't reachable from the popup or any Chrome UI surface at the moment.
- An **auto-refresh badge countdown** exists in `background.js` (would show a countdown badge and reload the active tab on a timer) but has no way to be started from the current UI, so it's effectively dormant.
