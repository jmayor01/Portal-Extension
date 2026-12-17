# Portal Extension

A Chrome extension for the Fortify on Demand APJ team that adds shortcuts, highlighting, and automation across the AMS/EU/EMEA/SGP/APAC admin portals — plus a daily task tracker and Daily Task Report generator in its popup.

## Documentation

- 📘 **[USER_MANUAL.md](USER_MANUAL.md)** — start here. Installing the extension, activating your license, and using it day to day.
- 📖 **[FEATURES.md](FEATURES.md)** — full reference of every feature and plugin, and what it does.

## Access

This extension only runs on machines an admin has registered. If you're not yet activated, see [USER_MANUAL.md](USER_MANUAL.md#getting-access) for how to request access.

## Releasing an update

Bump `"version"` in `Portal Extension 26.1/manifest.json` (for example `26.9.7` → `26.9.8`) in every release. It's the only place the version lives: the popup reads it from there. Browsers only treat a build as an update when this number goes up, which matters once the extension is installed from a store or through policy.

## Fingerprint allowlist database

The list of authorized machines is stored in Supabase so admins can change it from the Admin Panel and every user gets it automatically. To set up a new Supabase project for it, run `supabase/setup.sql` in that project's SQL Editor (instructions are at the top and bottom of the file), then put the project URL and publishable key in `Portal Extension 26.1/js/supabase-config.js` and its URL in `host_permissions` in `manifest.json`.
