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
