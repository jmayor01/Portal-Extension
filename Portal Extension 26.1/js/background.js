// ============================================================================
// Background Service Worker
// ============================================================================

// ✅ Load shared fingerprints
importScripts("fingerprints.js");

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

  // ... keep your existing logic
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
async function fetchAllRegions() {
  for (const region of Object.keys(regionUrls)) {
    await fetchRegionNumber(region);
  }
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
// FLAGGED: this uses setInterval inside a Manifest V3 service
// worker. Chrome can terminate an idle service worker at any
// time, and when that happens this interval is simply gone —
// it does not resume automatically when the worker wakes back
// up for an unrelated event (e.g. a message from the popup).
// In practice this means the 5s region refresh can silently
// stop running until the browser restarts the worker for some
// other reason. The standard MV3-safe replacement is the
// chrome.alarms API (chrome.alarms.create + onAlarm), which
// persists across service worker restarts — but swapping to it
// is a real behavior change (different scheduling guarantees,
// minimum 1-minute granularity unless using a workaround), so
// it's called out here rather than changed.
// ============================================================

(async () => {
  try {
    await fetchAllRegions();
    setInterval(fetchAllRegions, 5000);
  } catch (err) {
    console.error("Initial region fetch failed:", err);
  }
})();

// ------------------------
// Clean up when extension unloads
// ------------------------
chrome.runtime.onSuspend.addListener(() => {
  if (autoRefreshIntervalId) {
    clearInterval(autoRefreshIntervalId);
    autoRefreshIntervalId = null;
  }
});