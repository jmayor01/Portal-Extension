// ============================================================================
// Background Service Worker
// ============================================================================

// ✅ Shared data and settings
importScripts("portal-sites.js", "task-types.js", "code-groups.js", "supabase-config.js");

// ============================================================================
// STABLE DEVICE ID
// ⚠️ The machine fingerprint (auth.js / setup.js) used to be derived
// straight from navigator.userAgent + language + hardwareConcurrency +
// platform. userAgent embeds Chrome's own version number, so the very
// same physical machine's fingerprint silently changed every time Chrome
// auto-updated and the browser next restarted — breaking access days
// after activation with nothing the user did wrong. The fix: generate one
// random ID per installation, persist it, and hash THAT instead — stable
// forever regardless of browser/OS updates.
//
// Generation is centralized here (not in each content script / popup /
// setup page) so multiple contexts asking for it at the same moment on a
// brand-new install can't each generate a different ID and race each
// other into storage — they all resolve the same in-flight promise.
// ============================================================================

let _deviceIdPromise = null;

function getOrCreateDeviceId() {
  if (_deviceIdPromise) return _deviceIdPromise;

  _deviceIdPromise = new Promise((resolve) => {
    chrome.storage.local.get(["deviceInstallId"], (data) => {
      if (data.deviceInstallId) {
        resolve(data.deviceInstallId);
        return;
      }

      const newId = crypto.randomUUID();
      chrome.storage.local.set({ deviceInstallId: newId }, () => {
        resolve(newId);
      });
    });
  });

  return _deviceIdPromise;
}

// ============================================================================
// PORTAL PASSWORD ENCRYPTION
// Portal passwords (used by AutoLogin) used to sit in chrome.storage.local
// as plain text, readable by anyone who opened the extension's DevTools and
// ran chrome.storage.local.get(). They are now stored AES-GCM encrypted.
// The key is a non-extractable CryptoKey kept in this extension's
// IndexedDB: code can use it to decrypt, but its bytes can't be read out
// or copied into storage. This stops casual viewing and copying of the
// storage; it does not stop someone with full access to this computer and
// browser profile.
//
// Only this background worker touches the key. The popup and content
// scripts ask for passwords with the "getCredentials" / "saveCredentials"
// messages. Values written before this change (plain text) are still
// readable and are encrypted the next time the worker starts.
// ============================================================================

const ENCRYPTED_PREFIX = "enc:v1:";
const PASSWORD_KEYS = ["amspass", "emeapass", "sgppass", "apacpass", "eupass"];

function openKeyDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("portal-extension-keys", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("keys");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbRequest(db, mode, run) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("keys", mode);
    const req = run(tx.objectStore("keys"));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}

let _credentialKeyPromise = null;

function getCredentialKey() {
  if (_credentialKeyPromise) return _credentialKeyPromise;

  _credentialKeyPromise = (async () => {
    const db = await openKeyDb();
    try {
      let key = await idbRequest(db, "readonly", (store) => store.get("credentials"));
      if (!key) {
        key = await crypto.subtle.generateKey(
          { name: "AES-GCM", length: 256 },
          false, // non-extractable
          ["encrypt", "decrypt"],
        );
        await idbRequest(db, "readwrite", (store) => store.put(key, "credentials"));
      }
      return key;
    } finally {
      db.close();
    }
  })();

  // Don't cache a failure forever; let the next call try again.
  _credentialKeyPromise.catch(() => {
    _credentialKeyPromise = null;
  });

  return _credentialKeyPromise;
}

function bytesToBase64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function base64ToBytes(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function encryptSecret(plain) {
  if (!plain) return "";
  const key = await getCredentialKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plain),
  );
  return `${ENCRYPTED_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(cipher)}`;
}

async function decryptSecret(stored) {
  if (!stored) return "";
  if (!stored.startsWith(ENCRYPTED_PREFIX)) return stored; // legacy plain text

  try {
    const [ivB64, cipherB64] = stored.slice(ENCRYPTED_PREFIX.length).split(":");
    const key = await getCredentialKey();
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(ivB64) },
      key,
      base64ToBytes(cipherB64),
    );
    return new TextDecoder().decode(plain);
  } catch (err) {
    // Key missing or data damaged (e.g. site data was cleared): the user
    // has to enter the password again.
    console.warn("Could not decrypt a saved portal password:", err.message);
    return "";
  }
}

async function readCredentials(keys) {
  const data = await chrome.storage.local.get(keys);
  const values = {};
  for (const key of keys) {
    values[key] = PASSWORD_KEYS.includes(key)
      ? await decryptSecret(data[key])
      : data[key] || "";
  }
  return values;
}

async function saveCredentials(values) {
  const toStore = {};
  for (const [key, value] of Object.entries(values)) {
    toStore[key] = PASSWORD_KEYS.includes(key) ? await encryptSecret(value) : value;
  }
  await chrome.storage.local.set(toStore);
}

// Encrypt any password still stored as plain text by an older version.
async function migratePlaintextPasswords() {
  const data = await chrome.storage.local.get(PASSWORD_KEYS);
  const updates = {};
  for (const key of PASSWORD_KEYS) {
    const value = data[key];
    if (value && !value.startsWith(ENCRYPTED_PREFIX)) {
      updates[key] = await encryptSecret(value);
    }
  }
  if (Object.keys(updates).length) await chrome.storage.local.set(updates);
}

migratePlaintextPasswords().catch((err) =>
  console.warn("Password migration failed:", err.message),
);

// ============================================================================
// UPDATE CHECK (no background scripts, nothing installed on the computer)
// The extension is loaded unpacked from a git clone. When someone runs
// "git pull" in that folder, the files on disk change but the browser keeps
// running the old version until the extension is reloaded. An extension can
// read its own files, so it compares the version in manifest.json ON DISK
// with the version it is RUNNING. When they differ, a new version has been
// pulled and is waiting; the popup shows it and a Reload button, and
// reloading (chrome.runtime.reload, a browser action) loads the new files.
// Each release must bump "version" in manifest.json for this to notice it.
// ============================================================================

const UPDATER_HOST = "com.apj.portal_extension_updater";

// Ask the local updater (updater\portal-updater.ps1, registered once by
// updater\setup-update-button.bat) to run git for us. A visible window
// appears while it runs. Nothing runs unless the button is clicked.
function askUpdater(command) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendNativeMessage(UPDATER_HOST, { command }, (response) => {
        const message = chrome.runtime.lastError?.message || "";
        if (message) {
          const code = /not found/i.test(message)
            ? "notInstalled"
            : /forbidden/i.test(message)
              ? "forbidden"
              : "hostError";
          resolve({ ok: false, code, error: message });
          return;
        }
        resolve(response || { ok: false, code: "hostError", error: "No answer from the updater." });
      });
    } catch (err) {
      resolve({ ok: false, code: "hostError", error: err.message });
    }
  });
}

async function readOwnJson(path) {
  try {
    const response = await fetch(chrome.runtime.getURL(path), { cache: "no-store" });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function checkForNewFiles() {
  const manifest = await readOwnJson("manifest.json");
  const runningVersion = chrome.runtime.getManifest().version;
  const diskVersion = manifest?.version || runningVersion;
  const hasNewFiles = diskVersion !== runningVersion;

  await chrome.storage.local.set({
    pendingUpdate: hasNewFiles ? { version: diskVersion } : null,
  });
  return { hasNewFiles, version: diskVersion };
}

function applyUpdate() {
  // Record what we are updating to, then restart onto the new files.
  chrome.storage.local.set(
    {
      lastAppliedUpdate: { to: null, at: Date.now() },
      pendingUpdate: null,
    },
    () => chrome.runtime.reload(),
  );
}

// ============================================================================
// NEW-VERSION NOTICE
// An admin publishes the newest version in the Admin Panel (Settings: "Latest
// version" and "What's new"). Every 30 minutes, and when the browser starts,
// the extension asks the server for it (Supabase function latest_release).
// When it is newer than the running version:
//   - the toolbar icon shows a "NEW" badge,
//   - Chrome shows one notification per version,
//   - the popup's About tab says so; "Update now" installs it.
// Stored in chrome.storage.local:
//   availableUpdate      { version, notes } or null
//   notifiedUpdateVersion  the last version a notification was shown for
// When the function is missing or the server can't be reached, nothing changes.
// ============================================================================

const RELEASE_CHECK_ALARM = "releaseCheck";
const UPDATE_NOTIFICATION_ID = "pe-update-available";
const VERSION_RE = /^\d{1,4}(\.\d{1,4}){0,3}$/;

// 26.12.21 vs 26.12.3 -> compares number by number. >0 when a is newer.
function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

async function showUpdateBadge(on) {
  try {
    await chrome.action.setBadgeText({ text: on ? "NEW" : "" });
    if (on) await chrome.action.setBadgeBackgroundColor({ color: "#198754" });
    if (on && chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ color: "#ffffff" });
    await chrome.action.setTitle({ title: on ? "Portal Extension: a new version is available" : "Portal Extension" });
  } catch (err) {
    console.debug("Badge update failed:", err.message);
  }
}

// minAgeMs: skip the request when the last one is more recent than that
// (the service worker wakes often; the alarm and the popup always ask).
async function checkLatestRelease({ minAgeMs = 0 } = {}) {
  const running = chrome.runtime.getManifest().version;
  const stored = await chrome.storage.local.get(["availableUpdate", "releaseCheckedAt"]);
  if (minAgeMs && Date.now() - (stored.releaseCheckedAt || 0) < minAgeMs) {
    // Already up to date with what was found (e.g. just after updating).
    const still = stored.availableUpdate && compareVersions(stored.availableUpdate.version, running) > 0;
    if (stored.availableUpdate && !still) await chrome.storage.local.set({ availableUpdate: null });
    await showUpdateBadge(Boolean(still));
    return still ? stored.availableUpdate : null;
  }
  await chrome.storage.local.set({ releaseCheckedAt: Date.now() });

  let release;
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/latest_release`, {
      method: "POST",
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
    });
    if (!response.ok) return null;
    release = await response.json();
  } catch {
    return null;
  }

  const version = typeof release?.version === "string" ? release.version.trim() : "";
  const notes = typeof release?.notes === "string" ? release.notes.trim().slice(0, 500) : "";
  const newer = VERSION_RE.test(version) && compareVersions(version, running) > 0;
  const availableUpdate = newer ? { version, notes } : null;

  await chrome.storage.local.set({ availableUpdate });
  await showUpdateBadge(newer);

  if (newer && chrome.notifications) {
    const { notifiedUpdateVersion } = await chrome.storage.local.get("notifiedUpdateVersion");
    if (notifiedUpdateVersion !== version) {
      await chrome.storage.local.set({ notifiedUpdateVersion: version });
      try {
        await chrome.notifications.create(UPDATE_NOTIFICATION_ID, {
          type: "basic",
          iconUrl: chrome.runtime.getURL("icons/icon128.png"),
          title: `Portal Extension ${version} is available`,
          message: notes || `You have ${running}. Open the extension, go to About and click "Update now".`,
          contextMessage: notes ? `You have ${running}. Open About > Update now.` : "",
          priority: 1,
        });
      } catch (err) {
        console.debug("Notification failed:", err.message);
      }
    }
  }
  return availableUpdate;
}

if (chrome.notifications) {
  chrome.notifications.onClicked.addListener(async (id) => {
    if (id !== UPDATE_NOTIFICATION_ID) return;
    chrome.notifications.clear(id);
    await chrome.storage.local.set({ openAboutTab: Date.now() });
    try {
      await chrome.action.openPopup();
    } catch {
      // No browser window has focus: the badge on the icon stays as a reminder.
    }
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === RELEASE_CHECK_ALARM) checkLatestRelease();
});

chrome.alarms.get(RELEASE_CHECK_ALARM, (existing) => {
  if (!existing) chrome.alarms.create(RELEASE_CHECK_ALARM, { periodInMinutes: 30 });
});

checkLatestRelease({ minAgeMs: 10 * 60 * 1000 });

// ============================================================================
// LICENSE CHECK AND PORTAL SITES
// Activation is decided by the server (Supabase functions activate_device and
// check_device, see supabase/setup.sql); nothing secret is in this code.
//
//   activateDevice()  the setup page sends the SHA-256 of the typed license
//                     key; the server checks this machine's fingerprint and
//                     the key and returns a token plus the portal sites.
//   checkLicense()    on start-up and every 5 minutes: the server confirms the
//                     token, that the machine is still enabled and the key
//                     still active, and returns the current portal sites.
//
// The answer is kept in chrome.storage.local:
//   licenseCheck  { ok, reason, fingerprint }      read by LicenseGuard (auth.js);
//                 rewritten only when the answer changes (licenseCheckedAt
//                 holds the time of the last check)
//   portalSites   [{ key, label, origin }]          read by PortalSites
//   reportHeader  text an admin set for the popup's Daily Task Report
// When the server cannot be reached the last answer is kept, so the
// extension keeps working offline.
//
// The portal sites are not in manifest.json either. The user allows them
// once (the setup page or the popup asks; chrome.permissions), and
// refreshPortalScripts() then registers the content scripts for exactly the
// allowed sites.
//
// Installations activated before this change have a license key hash but no
// token: checkLicense() activates them on the server once, with no action
// from the user.
// ============================================================================

const LICENSE_CHECK_ALARM = "licenseCheck";
const PORTAL_SCRIPT_ID = "pe-portal";
const PORTAL_SCRIPT_FILES = [
  "js/portal-sites.js",
  "js/task-types.js",
  "js/code-groups.js",
  "js/auth.js",
  "js/font-catalog.js",
  "js/content.js",
  "js/asset/history.js",
  "js/asset/issues.js",
  "js/default-settings.js",
  "js/asset/overview.js",
  "js/asset/queue.js",
  "js/asset/tasks.js",
  "js/note-templates.js",
  "js/asset/agent.js",
];

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Same value as getMachineFingerprint() in auth.js / setup.js.
async function currentFingerprint() {
  return sha256Hex(await getOrCreateDeviceId());
}

async function callLicenseRpc(name, body) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (!data || typeof data.ok !== "boolean") throw new Error("Unexpected answer from the server");
  return data;
}

// Sites this browser has allowed (a subset of the stored list).
async function allowedPortalSites() {
  const { portalSites } = await chrome.storage.local.get("portalSites");
  const sites = PortalSites.normalize(portalSites);
  const allowed = [];
  for (const site of sites) {
    try {
      if (await chrome.permissions.contains({ origins: [PortalSites.matchPattern(site.origin)] })) {
        allowed.push(site);
      }
    } catch {
      /* malformed origin: skip */
    }
  }
  return allowed;
}

let _portalScriptsQueue = Promise.resolve();

// Register the content scripts for every allowed portal site (or remove them
// when there are none). Calls run one after another.
function refreshPortalScripts() {
  _portalScriptsQueue = _portalScriptsQueue
    .catch(() => {})
    .then(async () => {
      const sites = await allowedPortalSites();
      const matches = sites.map((s) => PortalSites.matchPattern(s.origin));
      const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [PORTAL_SCRIPT_ID] });

      if (!matches.length) {
        if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [PORTAL_SCRIPT_ID] });
        return [];
      }

      const script = {
        id: PORTAL_SCRIPT_ID,
        matches,
        js: PORTAL_SCRIPT_FILES,
        runAt: "document_idle",
        persistAcrossSessions: true,
      };
      if (existing.length) await chrome.scripting.updateContentScripts([script]);
      else await chrome.scripting.registerContentScripts([script]);
      return matches;
    });
  return _portalScriptsQueue;
}

async function storePortalSites(sites) {
  const list = PortalSites.normalize(sites);
  const { portalSites } = await chrome.storage.local.get("portalSites");
  if (JSON.stringify(portalSites || []) !== JSON.stringify(list)) {
    await chrome.storage.local.set({ portalSites: list });
  }
  await refreshPortalScripts();
  return list;
}

// Texts an admin sets in the Admin Panel (Settings), sent with the answer.
async function storeServerSettings(answer) {
  const reportHeader = typeof answer.report_header === "string" ? answer.report_header.slice(0, 500) : "";
  await chrome.storage.local.set({ reportHeader });
}

// Store the answer only when it changed. Every open portal tab watches
// licenseCheck, so rewriting it on each 5-minute check would make them react
// for nothing. The time of the last check is kept separately.
async function recordLicenseCheck(ok, reason, fingerprint) {
  const licenseCheck = { ok, reason: reason || null, fingerprint };
  const { licenseCheck: previous } = await chrome.storage.local.get("licenseCheck");
  const changed =
    !previous ||
    previous.ok !== licenseCheck.ok ||
    (previous.reason || null) !== licenseCheck.reason ||
    previous.fingerprint !== licenseCheck.fingerprint;
  if (changed) await chrome.storage.local.set({ licenseCheck });
  await chrome.storage.local.set({ licenseCheckedAt: Date.now() });
  return changed ? licenseCheck : previous;
}

// Called by the setup page with the SHA-256 of the license key.
async function activateDevice(licenseHash) {
  const fingerprint = await currentFingerprint();
  const answer = await callLicenseRpc("activate_device", {
    p_fingerprint: fingerprint,
    p_key_hash: String(licenseHash || "").toLowerCase(),
  });
  if (!answer.ok) {
    return { ok: false, reason: answer.reason, fingerprint };
  }

  await chrome.storage.local.set({
    licenseActivated: true,
    activatedFingerprint: fingerprint,
    licenseHash: String(licenseHash).toLowerCase(),
    deviceToken: answer.token,
    activationDate: new Date().toISOString(),
  });
  // Left over from before activation moved to the server.
  await chrome.storage.local.remove([
    "licenseToken", "allowedFingerprints", "fpListVersion", "fpListSource", "fpListSyncedAt",
    "licenseKeyHashes", "licenseKeysSource", "licenseKeysSyncedAt",
  ]);
  await recordLicenseCheck(true, null, fingerprint);
  await storeServerSettings(answer);
  const sites = await storePortalSites(answer.sites);
  return { ok: true, fingerprint, sites };
}

let _licenseCheckInFlight = null;

// Ask the server whether this machine may use the extension. Always resolves
// with the stored licenseCheck (the previous one when the server is
// unreachable).
function checkLicense() {
  if (_licenseCheckInFlight) return _licenseCheckInFlight;

  _licenseCheckInFlight = (async () => {
    const data = await chrome.storage.local.get([
      "licenseActivated", "activatedFingerprint", "licenseHash", "deviceToken", "licenseCheck",
    ]);
    const fingerprint = await currentFingerprint();

    if (!data.licenseActivated || !data.licenseHash || data.activatedFingerprint !== fingerprint) {
      return recordLicenseCheck(false, "not_activated", fingerprint);
    }

    try {
      let answer = data.deviceToken
        ? await callLicenseRpc("check_device", { p_fingerprint: fingerprint, p_token: data.deviceToken })
        : { ok: false, reason: "not_activated" };

      // Activated before activation moved to the server (no token yet), or the
      // server has no activation for this machine: activate with the stored key.
      if (!answer.ok && answer.reason === "not_activated") {
        const activated = await activateDevice(data.licenseHash);
        if (activated.ok) return (await chrome.storage.local.get("licenseCheck")).licenseCheck;
        answer = activated;
      }

      if (!answer.ok) return recordLicenseCheck(false, answer.reason || "refused", fingerprint);

      await storeServerSettings(answer);
      await storePortalSites(answer.sites);
      return recordLicenseCheck(true, null, fingerprint);
    } catch (err) {
      console.warn("License check failed; keeping the last result:", err.message);
      return data.licenseCheck || { ok: false, reason: "offline", fingerprint };
    }
  })().finally(() => {
    _licenseCheckInFlight = null;
  });

  return _licenseCheckInFlight;
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === LICENSE_CHECK_ALARM) checkLicense();
});

chrome.alarms.get(LICENSE_CHECK_ALARM, (existing) => {
  if (!existing) chrome.alarms.create(LICENSE_CHECK_ALARM, { periodInMinutes: 5 });
});

chrome.permissions.onAdded.addListener(() => {
  refreshPortalScripts().catch((err) => console.warn("Could not register the portal scripts:", err.message));
});
chrome.permissions.onRemoved.addListener(() => {
  refreshPortalScripts().catch((err) => console.warn("Could not register the portal scripts:", err.message));
});

refreshPortalScripts().catch((err) => console.warn("Could not register the portal scripts:", err.message));
checkLicense();

// ============================================================================
// TASK TYPES SYNC
// The task-type colour catalogue lives in Supabase (table task_types, see
// supabase/setup.sql). Admins edit it from the Admin Panel; every extension
// downloads it on start-up and every 5 minutes and keeps the last good copy
// in chrome.storage.local (taskTypesList, with taskTypesSource = "server"),
// so the colour picker and portal colour-coding keep working offline. Until
// the first successful download, the bundled list in task-types.js is used.
//
// As with the fingerprint list, an empty answer is ignored rather than stored
// (a misconfigured database returns [] for "not allowed to read").
// ============================================================================

const TASK_TYPES_SYNC_ALARM = "taskTypesSync";
let _taskTypesSyncInFlight = null;

function normalizeTaskType(row) {
  if (!row || typeof row.key !== "string") return null;
  const ids = (v) =>
    Array.isArray(v)
      ? v.map((n) => parseInt(n, 10)).filter((n) => Number.isInteger(n))
      : [];
  return {
    key: row.key,
    label: typeof row.label === "string" ? row.label : row.key,
    short_name: typeof row.short_name === "string" ? row.short_name : "",
    icon: typeof row.icon === "string" && row.icon ? row.icon : "fa-tag",
    default_color: /^#[0-9a-fA-F]{6}$/.test(row.default_color || "")
      ? row.default_color
      : "#cccccc",
    portal_ids: ids(row.portal_ids),
    sgp_ids: ids(row.sgp_ids),
    sort_order: Number.isInteger(row.sort_order) ? row.sort_order : 0,
    active: row.active !== false,
  };
}

function syncTaskTypesFromServer() {
  if (_taskTypesSyncInFlight) return _taskTypesSyncInFlight;

  _taskTypesSyncInFlight = (async () => {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/task_types?select=key,label,short_name,icon,default_color,portal_ids,sgp_ids,sort_order,active&active=eq.true&order=sort_order.asc`,
      { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, cache: "no-store" },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const rows = await response.json();
    const list = Array.isArray(rows)
      ? rows.map(normalizeTaskType).filter(Boolean)
      : [];
    if (list.length === 0) {
      throw new Error("The server returned an empty task-type list; keeping the current one.");
    }

    await chrome.storage.local.set({
      taskTypesList: list,
      taskTypesSource: "server",
      taskTypesSyncedAt: Date.now(),
    });
    return list;
  })().finally(() => {
    _taskTypesSyncInFlight = null;
  });

  return _taskTypesSyncInFlight;
}

function syncTaskTypesQuietly() {
  syncTaskTypesFromServer().catch((err) =>
    console.warn("Task-type list sync failed:", err.message),
  );
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === TASK_TYPES_SYNC_ALARM) syncTaskTypesQuietly();
});

chrome.alarms.get(TASK_TYPES_SYNC_ALARM, (existing) => {
  if (!existing) chrome.alarms.create(TASK_TYPES_SYNC_ALARM, { periodInMinutes: 5 });
});

syncTaskTypesQuietly();

// ============================================================================
// CODE GROUPS SYNC
// The manual-module vulnerability groups live in Supabase (table code_groups,
// see supabase/setup.sql). Admins edit them from the Admin Panel; every
// extension downloads them on start-up and every 5 minutes and keeps the last
// good copy in chrome.storage.local (codeGroupsList, with codeGroupsSource =
// "server"), so the Issues-tab "Highlight" dropdown keeps working offline.
// Until the first successful download, the bundled list in code-groups.js is
// used. An empty answer is ignored rather than stored.
// ============================================================================

const CODE_GROUPS_SYNC_ALARM = "codeGroupsSync";
let _codeGroupsSyncInFlight = null;

function normalizeCodeGroup(row) {
  if (!row || typeof row.key !== "string") return null;
  const codes = Array.isArray(row.codes)
    ? row.codes
        .map((c) => (c == null ? "" : String(c).trim()))
        .filter((c) => c.length > 0)
    : [];
  return {
    key: row.key,
    label: typeof row.label === "string" && row.label ? row.label : row.key,
    codes,
    sort_order: Number.isInteger(row.sort_order) ? row.sort_order : 0,
    active: row.active !== false,
  };
}

function syncCodeGroupsFromServer() {
  if (_codeGroupsSyncInFlight) return _codeGroupsSyncInFlight;

  _codeGroupsSyncInFlight = (async () => {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/code_groups?select=key,label,codes,sort_order,active&active=eq.true&order=sort_order.asc`,
      { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, cache: "no-store" },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const rows = await response.json();
    const list = Array.isArray(rows)
      ? rows.map(normalizeCodeGroup).filter(Boolean)
      : [];
    if (list.length === 0) {
      throw new Error("The server returned an empty code-group list; keeping the current one.");
    }

    await chrome.storage.local.set({
      codeGroupsList: list,
      codeGroupsSource: "server",
      codeGroupsSyncedAt: Date.now(),
    });
    return list;
  })().finally(() => {
    _codeGroupsSyncInFlight = null;
  });

  return _codeGroupsSyncInFlight;
}

function syncCodeGroupsQuietly() {
  syncCodeGroupsFromServer().catch((err) =>
    console.warn("Code-group list sync failed:", err.message),
  );
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CODE_GROUPS_SYNC_ALARM) syncCodeGroupsQuietly();
});

chrome.alarms.get(CODE_GROUPS_SYNC_ALARM, (existing) => {
  if (!existing) chrome.alarms.create(CODE_GROUPS_SYNC_ALARM, { periodInMinutes: 5 });
});

syncCodeGroupsQuietly();

// ============================================================================
// NOTE TEMPLATES SYNC
// The text of the Agent-page "Generate ... Notes" buttons lives in Supabase
// (table note_templates, see supabase/setup.sql). Admins and superadmins edit
// it from the Admin Panel; every extension downloads it on start-up and every
// 5 minutes and keeps the last good copy in chrome.storage.local
// (noteTemplatesList). Until the first download, the bundled text in
// note-templates.js is used. An empty answer is ignored rather than stored.
// ============================================================================

const NOTE_TEMPLATES_SYNC_ALARM = "noteTemplatesSync";
let _noteTemplatesSyncInFlight = null;

function syncNoteTemplatesFromServer() {
  if (_noteTemplatesSyncInFlight) return _noteTemplatesSyncInFlight;

  _noteTemplatesSyncInFlight = (async () => {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/note_templates?select=key,name,body,sort_order&order=sort_order.asc`,
      { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, cache: "no-store" },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const rows = await response.json();
    const list = Array.isArray(rows)
      ? rows
          .filter((r) => r && typeof r.key === "string" && typeof r.body === "string" && r.body.trim())
          .map((r) => ({
            key: r.key,
            name: typeof r.name === "string" && r.name ? r.name : r.key,
            body: r.body,
            sort_order: Number.isInteger(r.sort_order) ? r.sort_order : 0,
          }))
      : [];
    if (list.length === 0) {
      throw new Error("The server returned no note templates; keeping the current ones.");
    }

    await chrome.storage.local.set({
      noteTemplatesList: list,
      noteTemplatesSyncedAt: Date.now(),
    });
    return list;
  })().finally(() => {
    _noteTemplatesSyncInFlight = null;
  });

  return _noteTemplatesSyncInFlight;
}

function syncNoteTemplatesQuietly() {
  syncNoteTemplatesFromServer().catch((err) =>
    console.warn("Note template sync failed:", err.message),
  );
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === NOTE_TEMPLATES_SYNC_ALARM) syncNoteTemplatesQuietly();
});

chrome.alarms.get(NOTE_TEMPLATES_SYNC_ALARM, (existing) => {
  if (!existing) chrome.alarms.create(NOTE_TEMPLATES_SYNC_ALARM, { periodInMinutes: 5 });
});

syncNoteTemplatesQuietly();

// ============================================================================
// DEFAULT SCAN SETTINGS SYNC
// The settings "Highlight all not default settings" checks live in Supabase
// (table default_settings, see supabase/setup.sql). Admins and superadmins
// edit them from the Admin Panel; every extension downloads the whole list
// (inactive rows included, so turning every rule off is honoured) on start-up
// and every 5 minutes into chrome.storage.local (defaultSettingsList). Until
// the first download, the bundled list in default-settings.js is used. An
// empty table is ignored rather than stored.
// ============================================================================

const DEFAULT_SETTINGS_SYNC_ALARM = "defaultSettingsSync";
let _defaultSettingsSyncInFlight = null;

function syncDefaultSettingsFromServer() {
  if (_defaultSettingsSyncInFlight) return _defaultSettingsSyncInFlight;

  _defaultSettingsSyncInFlight = (async () => {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/default_settings?select=key,label,expected,sort_order,active&order=sort_order.asc`,
      { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, cache: "no-store" },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const rows = await response.json();
    const list = Array.isArray(rows)
      ? rows
          .filter((r) => r && typeof r.key === "string" && typeof r.label === "string" && r.label.trim())
          .map((r) => ({
            key: r.key,
            label: r.label,
            expected: r.expected == null ? "" : String(r.expected),
            sort_order: Number.isInteger(r.sort_order) ? r.sort_order : 0,
            active: r.active !== false,
          }))
      : [];
    if (list.length === 0) {
      throw new Error("The server returned no default settings; keeping the current list.");
    }

    await chrome.storage.local.set({
      defaultSettingsList: list,
      defaultSettingsSyncedAt: Date.now(),
    });
    return list;
  })().finally(() => {
    _defaultSettingsSyncInFlight = null;
  });

  return _defaultSettingsSyncInFlight;
}

function syncDefaultSettingsQuietly() {
  syncDefaultSettingsFromServer().catch((err) =>
    console.warn("Default settings sync failed:", err.message),
  );
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === DEFAULT_SETTINGS_SYNC_ALARM) syncDefaultSettingsQuietly();
});

chrome.alarms.get(DEFAULT_SETTINGS_SYNC_ALARM, (existing) => {
  if (!existing) chrome.alarms.create(DEFAULT_SETTINGS_SYNC_ALARM, { periodInMinutes: 5 });
});

syncDefaultSettingsQuietly();

// Auto-open setup page on fresh install
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.storage.local.get(["licenseActivated", "activatedFingerprint"], (data) => {
      if (!data.licenseActivated || !data.activatedFingerprint) {
        chrome.tabs.create({ url: chrome.runtime.getURL("html/setup.html") });
      }
    });
  }
});

// Message handlers
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "openSetup") {
    chrome.tabs.create({ url: chrome.runtime.getURL("html/setup.html") });
  }
  
  if (msg.action === "openAdmin") {
    chrome.tabs.create({ url: chrome.runtime.getURL("html/admin.html") });
  }
  
  // ✅ Stable per-installation device ID — see comment above getOrCreateDeviceId()
  if (msg.action === "getDeviceId") {
    getOrCreateDeviceId().then((deviceId) => sendResponse({ deviceId }));
    return true;
  }

  // ✅ Activate this machine (setup page) — see LICENSE CHECK above
  if (msg.action === "activateDevice") {
    activateDevice(msg.licenseHash)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ ok: false, reason: "offline", error: err.message }));
    return true;
  }

  // ✅ Ask the server now (setup page, popup, Admin Panel after a change)
  if (msg.action === "checkLicense") {
    checkLicense().then((check) => sendResponse({ check }));
    return true;
  }

  // ✅ Support email for the setup page (set by an admin; "" when none)
  if (msg.action === "getSupportContact") {
    fetch(`${SUPABASE_URL}/rest/v1/rpc/support_contact`, {
      method: "POST",
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : ""))
      .then((email) => sendResponse({ email: typeof email === "string" ? email : "" }))
      .catch(() => sendResponse({ email: "" }));
    return true;
  }

  // ✅ After the user allowed (or removed) portal access
  if (msg.action === "refreshPortalScripts") {
    refreshPortalScripts()
      .then((matches) => sendResponse({ ok: true, count: matches.length }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  // ✅ Download the task-type catalogue now (Admin Panel after a change).
  if (msg.action === "syncTaskTypes") {
    syncTaskTypesFromServer()
      .then((list) => sendResponse({ ok: true, count: list.length }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  // ✅ Download the code-group catalogue now (Admin Panel after a change).
  if (msg.action === "syncCodeGroups") {
    syncCodeGroupsFromServer()
      .then((list) => sendResponse({ ok: true, count: list.length }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  // ✅ Download the default scan settings now (Admin Panel after a change).
  if (msg.action === "syncDefaultSettings") {
    syncDefaultSettingsFromServer()
      .then((list) => sendResponse({ ok: true, count: list.length }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  // ✅ Download the note templates now (Admin Panel after a change).
  if (msg.action === "syncNoteTemplates") {
    syncNoteTemplatesFromServer()
      .then((list) => sendResponse({ ok: true, count: list.length }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  // ✅ Download the license-key list now (Admin Panel after a change).

  // ✅ Update check — see UPDATE CHECK above
  if (msg.action === "checkForUpdates") {
    checkForNewFiles()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  // ✅ Ask the server for the newest published version (popup, Admin Panel)
  if (msg.action === "checkLatestRelease") {
    checkLatestRelease()
      .then((availableUpdate) => sendResponse({ ok: true, availableUpdate }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg.action === "applyUpdateNow") {
    applyUpdate();
    return false;
  }

  // ✅ "Update now" button: run git pull through the local updater, then
  // restart onto the new files. See the UPDATE CHECK / askUpdater notes.
  if (msg.action === "updateViaHelper") {
    askUpdater("update").then((result) => {
      sendResponse(result);
      if (result.ok && result.updated) {
        setTimeout(applyUpdate, 1200);
      }
    });
    return true;
  }

  // ✅ "Install Git" button (shown when the updater can't find Git): the
  // updater downloads Portable Git into the user's folder, no admin needed.
  // The state is kept so a reopened popup can show it.
  if (msg.action === "installGitViaHelper") {
    chrome.storage.local.set({ gitInstall: { state: "running", at: Date.now() } });
    askUpdater("installGit").then((result) => {
      chrome.storage.local.set({
        gitInstall: { state: result.ok ? "done" : "failed", at: Date.now(), result },
      });
      sendResponse(result);
    });
    return true;
  }

  // ✅ Encrypted portal passwords — see PORTAL PASSWORD ENCRYPTION above
  if (msg.action === "getCredentials") {
    readCredentials(msg.keys || [])
      .then((values) => sendResponse({ values }))
      .catch((err) => sendResponse({ values: {}, error: err.message }));
    return true;
  }

  if (msg.action === "saveCredentials") {
    saveCredentials(msg.values || {})
      .then(() => sendResponse({ success: true }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }
});


let autoRefreshIntervalId = null;

// ============================================================
// AUTO-REFRESH TIMER (badge countdown + reload active tab)
//
// FLAGGED: updateBadgeText() and startAutoRefreshTimer() below
// are fully implemented but never called anywhere in this file.
// Nothing reads the "autoRefreshEnabled" / "refreshInterval"
// values (set in onInstalled below) and calls
// startAutoRefreshTimer() with them — there's also no message
// handler here to start/stop it from the popup. As written,
// this whole feature is currently inert. Left as-is rather than
// removed, since unlike a genuine duplicate this is the only
// copy of the feature and may just be missing its trigger
// (e.g. a storage.onChanged listener, or a message handler)
// rather than being intentionally unused.
// ============================================================

function updateBadgeText(seconds) {
  if (!chrome?.action) return;

  try {
    chrome.action.setBadgeText({
      text: seconds > 0 ? seconds.toString() : "",
    });
  } catch (err) {
    console.debug("Badge update failed:", err.message);
  }
}

function startAutoRefreshTimer(refreshInterval) {
  if (autoRefreshIntervalId) clearInterval(autoRefreshIntervalId);

  let remainingTime = refreshInterval;
  updateBadgeText(remainingTime);

  autoRefreshIntervalId = setInterval(() => {
    remainingTime--;
    updateBadgeText(remainingTime);

    if (remainingTime <= 0) {
      if (chrome?.tabs) {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (chrome.runtime?.lastError) {
            console.debug(
              "Tab query failed:",
              chrome.runtime.lastError.message,
            );
            return;
          }

          if (tabs && tabs.length > 0 && tabs[0].id) {
            try {
              chrome.tabs.reload(tabs[0].id);
            } catch (err) {
              console.debug("Tab reload failed:", err.message);
            }
          }
        });
      }

      remainingTime = refreshInterval;
    }
  }, 1000);
}

// ============================================================
// INITIAL STORAGE SETUP
// Runs once when the extension is installed/updated.
// ============================================================

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    lowercaseEnabled: false,
    backgroundColorEnabled: false,
    autoRefreshEnabled: false,
    refreshInterval: 10,
    originalContent: "",
  });
});

// ============================================================
// OFFSCREEN DOCUMENT
// The offscreen document is what actually parses the fetched
// Task Queue HTML (DOM parsing isn't available directly inside
// a service worker), created lazily and reused across calls.
// ============================================================

async function ensureOffscreen() {
  if (!chrome?.offscreen) return;

  try {
    const offscreenUrl = chrome.runtime.getURL("html/offscreen.html");
    const hasOffscreen = await chrome.offscreen.hasDocument();

    if (!hasOffscreen) {
      await chrome.offscreen.createDocument({
        url: offscreenUrl,
        reasons: ["DOM_PARSER"],
        justification: "Parse task queue HTML to extract numbers",
      });
    }
  } catch (err) {
    console.warn("Offscreen creation failed:", err.message);
    throw err;
  }
}

// ============================================================
// REGION TRACKING
// Tracks the latest Task Queue count per portal region.
// ============================================================

// Keyed by portal site key (see portal-sites.js). Only the sites this
// browser has allowed are fetched, and only while the license is valid.
let regionNumbers = {};
let regionUrls = {};

async function refreshRegionUrls() {
  const { licenseCheck } = await chrome.storage.local.get("licenseCheck");
  const sites = licenseCheck && licenseCheck.ok ? await allowedPortalSites() : [];
  regionUrls = Object.fromEntries(sites.map((s) => [s.key, `${s.origin}/Task/Queue`]));
  Object.keys(regionNumbers).forEach((key) => {
    if (!(key in regionUrls)) delete regionNumbers[key];
  });
  return regionUrls;
}

// ============================================================
// SAFE MESSAGING WRAPPER
// Wraps chrome.tabs.sendMessage so a tab with no listener
// (e.g. a non-portal page) doesn't throw or spam the console
// with unhandled errors.
// ============================================================

function safeSendMessage(tabId, msg) {
  if (!chrome?.tabs || !chrome?.runtime?.id || !tabId) return;

  try {
    chrome.tabs.sendMessage(tabId, msg, () => {
      if (chrome.runtime.lastError) {
        console.debug("Message failed:", chrome.runtime.lastError.message);
      }
    });
  } catch (err) {
    console.debug("Error sending to tab:", err.message);
  }
}

// ============================================================
// PUSH LATEST REGION NUMBERS TO ALL TABS
// Broadcasts to every open tab; safeSendMessage above absorbs
// the expected "no receiver" errors from tabs that aren't
// listening (e.g. non-portal tabs).
// ============================================================

function pushRegionNumbersToAllTabs() {
  if (!chrome?.tabs) return;

  chrome.tabs.query({}, (tabs) => {
    if (chrome.runtime?.lastError) {
      console.debug("Tab query failed:", chrome.runtime.lastError.message);
      return;
    }

    tabs.forEach((tab) => {
      if (tab?.id) {
        safeSendMessage(tab.id, {
          action: "pushRegionNumbers",
          numbers: regionNumbers,
        });
      }
    });
  });
}

// ============================================================
// FETCH AND DELEGATE PARSING
// Fetches a region's Task Queue page, hands the raw HTML off
// to the offscreen document to parse, and stores the result.
// ============================================================

// Regions whose last fetch failed (so the failure is logged only once).
const regionFailing = new Set();

async function fetchRegionNumber(region) {
  try {
    await ensureOffscreen();

    const url = regionUrls?.[region];
    if (!url) {
      throw new Error(`No URL configured for region: ${region}`);
    }

    console.debug(`[${region}] Fetching URL: ${url}`);

    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
      redirect: "follow",
    });

    console.debug(
      `[${region}] Response: ${response.status} ${response.statusText}`,
    );

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    const html = await response.text();
    console.debug(`[${region}] HTML length: ${html.length}`);

    const result = await new Promise((resolve) => {
      if (!chrome?.runtime?.id) {
        resolve("0");
        return;
      }

      try {
        chrome.runtime.sendMessage({ action: "parseHTML", html }, (resp) => {
          if (chrome.runtime.lastError) {
            console.debug(
              `[${region}] Offscreen message failed:`,
              chrome.runtime.lastError.message,
            );
            resolve("0");
          } else {
            resolve(resp?.value || "0");
          }
        });
      } catch (err) {
        console.debug(`[${region}] SendMessage exception:`, err.message);
        resolve("0");
      }
    });

    regionNumbers[region] = result;
    if (regionFailing.has(region)) {
      regionFailing.delete(region);
      console.info(`[${region}] Task Queue count is updating again.`);
    }
    pushRegionNumbersToAllTabs();
  } catch (err) {
    // Usually: not logged in to that region (the portal redirects to its
    // login page), an expired session, or no network. This runs every few
    // seconds, so say it once per region until it works again, as a
    // warning rather than an error.
    if (!regionFailing.has(region)) {
      regionFailing.add(region);
      console.warn(
        `[${region}] Could not read the Task Queue count (${err?.message || err}). ` +
          "Are you logged in to this region? The badge shows 0 until it works again.",
      );
    }

    regionNumbers[region] = "0";
    pushRegionNumbersToAllTabs();
  }
}

// ------------------------
// Fetch all regions sequentially
// ------------------------
// If a round is still running (slow portal), callers share it instead of
// starting a second one on top of it.
let _fetchAllInFlight = null;

function fetchAllRegions() {
  if (_fetchAllInFlight) return _fetchAllInFlight;

  _fetchAllInFlight = (async () => {
    await refreshRegionUrls();
    for (const region of Object.keys(regionUrls)) {
      await fetchRegionNumber(region);
    }
  })().finally(() => {
    _fetchAllInFlight = null;
  });

  return _fetchAllInFlight;
}

// ============================================================
// LISTENER FOR CONTENT SCRIPTS / POPUP
// ============================================================

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "getRegionNumbers") {
    sendResponse({ numbers: regionNumbers });
    return true;
  }

  if (msg.action === "updateAllRegions") {
    fetchAllRegions()
      .then(() => sendResponse({ success: true }))
      .catch((err) => {
        console.error("updateAllRegions failed:", err);
        sendResponse({
          success: false,
          error: err?.message || "Unknown error",
        });
      });

    return true;
  }

  return false;
});

// ============================================================
// START PERIODIC UPDATES
//
// Chrome stops an idle MV3 service worker at any time, and a setInterval
// dies with it; nothing restarts it until some other event wakes the
// worker. So two things work together here:
//   - setInterval refreshes every 5s while the worker is running;
//   - a chrome.alarms alarm (which survives the worker being stopped)
//     wakes the worker every 30s. Waking reruns this file from the top,
//     which starts the 5s refresh again.
// Worst case after the worker sleeps, counts are about 30s old instead of
// frozen until the browser restarts.
// ============================================================

const REGION_REFRESH_MS = 5000;
const REGION_WAKE_ALARM = "regionRefreshWake";

let regionRefreshIntervalId = null;

function startRegionRefresh() {
  if (regionRefreshIntervalId) return;

  const refresh = () =>
    fetchAllRegions().catch((err) => console.error("Region refresh failed:", err));

  refresh();
  regionRefreshIntervalId = setInterval(refresh, REGION_REFRESH_MS);
}

// Listener must be registered at the top level so a waking worker sees it.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REGION_WAKE_ALARM) startRegionRefresh();
});

chrome.alarms.get(REGION_WAKE_ALARM, (existing) => {
  if (!existing) {
    // 0.5 min is Chrome's minimum period (Chrome 120+).
    chrome.alarms.create(REGION_WAKE_ALARM, { periodInMinutes: 0.5 });
  }
});

startRegionRefresh();

// ------------------------
// Clean up when extension unloads
// ------------------------
chrome.runtime.onSuspend.addListener(() => {
  if (autoRefreshIntervalId) {
    clearInterval(autoRefreshIntervalId);
    autoRefreshIntervalId = null;
  }
});