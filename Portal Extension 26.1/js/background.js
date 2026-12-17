// ============================================================================
// Background Service Worker
// ============================================================================

// ✅ Load shared fingerprints
importScripts("fingerprints.js", "supabase-config.js");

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
// AUTOMATIC UPDATES
// The extension is loaded unpacked from a git clone. A Windows scheduled task
// (updater\setup-auto-update.bat) runs git pull every 30 minutes and writes
// update-status.json into this folder. An extension can't run git, but it
// can read its own files from disk, so every 5 minutes (and on start-up) it
// compares the manifest on disk, and the commit in update-status.json, with
// what it is running. When they differ it reloads itself to load the new
// files, but only when that can't interrupt work: when the computer has
// been idle for 5 minutes or is locked, or when no portal page is open.
// Otherwise the popup offers "Load it now".
//
// The commit it is running is kept in chrome.storage.session, which is
// cleared exactly when the files are loaded again (extension reload or
// browser restart), so the first read after that is the running commit.
// ============================================================================

const SELF_UPDATE_ALARM = "selfUpdateCheck";
const IDLE_SECONDS = 300;

async function readOwnJson(path) {
  try {
    const response = await fetch(chrome.runtime.getURL(path), { cache: "no-store" });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function getRunningCommit(status) {
  const { runningCommit } = await chrome.storage.session.get("runningCommit");
  if (runningCommit !== undefined) return runningCommit;
  const commit = status?.commit || null;
  await chrome.storage.session.set({ runningCommit: commit });
  return commit;
}

async function portalTabsOpen() {
  const matches = chrome.runtime.getManifest().content_scripts?.[0]?.matches || [];
  if (!matches.length) return false;
  const tabs = await chrome.tabs.query({ url: matches });
  return tabs.length > 0;
}

function applyUpdateNow(newVersion) {
  chrome.storage.local.set(
    {
      lastAutoUpdate: {
        from: chrome.runtime.getManifest().version,
        to: newVersion,
        at: Date.now(),
      },
      pendingUpdate: null,
    },
    () => chrome.runtime.reload(),
  );
}

let _selfUpdateCheckInFlight = null;

function checkForNewFiles() {
  if (_selfUpdateCheckInFlight) return _selfUpdateCheckInFlight;

  _selfUpdateCheckInFlight = (async () => {
    const [manifest, status] = await Promise.all([
      readOwnJson("manifest.json"),
      readOwnJson("update-status.json"),
    ]);
    const runningVersion = chrome.runtime.getManifest().version;
    const runningCommit = await getRunningCommit(status);
    const diskVersion = manifest?.version || runningVersion;

    const hasNewFiles =
      diskVersion !== runningVersion ||
      Boolean(status?.commit && runningCommit && status.commit !== runningCommit);

    await chrome.storage.local.set({
      autoUpdateStatus: status,
      pendingUpdate: hasNewFiles ? { version: diskVersion } : null,
    });

    if (hasNewFiles) {
      const state = await chrome.idle.queryState(IDLE_SECONDS);
      if (state !== "active" || !(await portalTabsOpen())) {
        applyUpdateNow(diskVersion);
      }
    }
    return { hasNewFiles, version: diskVersion, status };
  })().finally(() => {
    _selfUpdateCheckInFlight = null;
  });

  return _selfUpdateCheckInFlight;
}

function checkForNewFilesQuietly() {
  checkForNewFiles().catch((err) => console.warn("Update check failed:", err.message));
}

chrome.idle.setDetectionInterval(IDLE_SECONDS);
chrome.idle.onStateChanged.addListener((state) => {
  if (state !== "active") checkForNewFilesQuietly();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SELF_UPDATE_ALARM) checkForNewFilesQuietly();
});

chrome.alarms.get(SELF_UPDATE_ALARM, (existing) => {
  if (!existing) chrome.alarms.create(SELF_UPDATE_ALARM, { periodInMinutes: 5 });
});

checkForNewFilesQuietly();

// ============================================================================
// FINGERPRINT ALLOWLIST SYNC
// The allowlist lives in Supabase (table allowed_fingerprints, see
// supabase/setup.sql). Admins change it from the Admin Panel; every
// extension downloads it on start-up and every 5 minutes, and keeps the last
// good copy in chrome.storage.local (allowedFingerprints, with
// fpListSource = "server"), so it keeps working offline. Until the first
// successful download, the bundled list in fingerprints.js is used.
//
// An empty answer is ignored rather than stored: a misconfigured database
// returns [] for "not allowed to read", and storing that would lock everyone
// out.
// ============================================================================

const FINGERPRINT_SYNC_ALARM = "fingerprintSync";
let _fingerprintSyncInFlight = null;

function syncFingerprintsFromServer() {
  if (_fingerprintSyncInFlight) return _fingerprintSyncInFlight;

  _fingerprintSyncInFlight = (async () => {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/allowed_fingerprints?select=fingerprint`,
      { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, cache: "no-store" },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const rows = await response.json();
    const list = Array.isArray(rows)
      ? rows.map((r) => r?.fingerprint).filter((fp) => /^[0-9a-f]{64}$/.test(fp || ""))
      : [];
    if (list.length === 0) {
      throw new Error("The server returned an empty list; keeping the current one.");
    }

    await chrome.storage.local.set({
      allowedFingerprints: list,
      fpListSource: "server",
      fpListSyncedAt: Date.now(),
    });
    return list;
  })().finally(() => {
    _fingerprintSyncInFlight = null;
  });

  return _fingerprintSyncInFlight;
}

function syncFingerprintsQuietly() {
  syncFingerprintsFromServer().catch((err) =>
    console.warn("Fingerprint list sync failed:", err.message),
  );
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === FINGERPRINT_SYNC_ALARM) syncFingerprintsQuietly();
});

chrome.alarms.get(FINGERPRINT_SYNC_ALARM, (existing) => {
  if (!existing) chrome.alarms.create(FINGERPRINT_SYNC_ALARM, { periodInMinutes: 5 });
});

syncFingerprintsQuietly();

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
  
  // ✅ Return fingerprints from shared file
  if (msg.action === "getDefaultFingerprints") {
    sendResponse({ fingerprints: DEFAULT_ALLOWED_FINGERPRINTS });
    return true;
  }

  // ✅ Stable per-installation device ID — see comment above getOrCreateDeviceId()
  if (msg.action === "getDeviceId") {
    getOrCreateDeviceId().then((deviceId) => sendResponse({ deviceId }));
    return true;
  }

  // ✅ Download the allowlist now (setup page, Admin Panel after a change)
  if (msg.action === "syncFingerprints") {
    syncFingerprintsFromServer()
      .then((list) => sendResponse({ ok: true, count: list.length }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  // ✅ Automatic updates — see AUTOMATIC UPDATES above
  if (msg.action === "checkForUpdates") {
    checkForNewFiles()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg.action === "applyUpdateNow") {
    chrome.storage.local.get("pendingUpdate", ({ pendingUpdate }) => {
      if (pendingUpdate) applyUpdateNow(pendingUpdate.version);
    });
    return false;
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

let regionNumbers = {
  ams: "0",
  eu: "0",
  emea: "0",
  apac: "0",
  sgp: "0",
};

const regionUrls = {
  ams: "https://admin.ams.fortify.com/Task/Queue",
  eu: "https://admin.eu.fortify.com/Task/Queue",
  emea: "https://admin.emea.fortify.com/Task/Queue",
  apac: "https://admin.apac.fortify.com/Task/Queue",
  sgp: "https://admin.sgp.fortify.com/Task/Queue",
};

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

async function fetchRegionNumber(region) {
  try {
    await ensureOffscreen();

    const url = regionUrls?.[region];
    if (!url) {
      throw new Error(`No URL configured for region: ${region}`);
    }

    console.log(`[${region}] Fetching URL: ${url}`);

    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
      redirect: "follow",
    });

    console.log(
      `[${region}] Response: ${response.status} ${response.statusText}`,
    );

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    const html = await response.text();
    console.log(`[${region}] HTML length: ${html.length}`);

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
    pushRegionNumbersToAllTabs();
  } catch (err) {
    console.error(`Error fetching ${region}:`, {
      message: err?.message,
      stack: err?.stack,
      region,
      url: regionUrls?.[region],
    });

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