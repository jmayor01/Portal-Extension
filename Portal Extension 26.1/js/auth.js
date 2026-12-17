// ============================================================================
// auth.js - SHARED LICENSE & FINGERPRINT VALIDATION
// ============================================================================
// Uses the list from fingerprints.js (loaded before this in manifest)

const SECRET_SALT = "FOD-EXT-2024-jmayor-SECRET-v2";

// ✅ Re-export for admin panel (fingerprints.js is global)
if (typeof window !== "undefined") {
  window.DEFAULT_ALLOWED_FINGERPRINTS = DEFAULT_ALLOWED_FINGERPRINTS;
}

// Helper to get allowed fingerprints dynamically from local storage
async function getAllowedFingerprints() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["allowedFingerprints", "fpListVersion", "fpListSource"], (data) => {
      
      // A list downloaded from Supabase (background.js) wins over the
      // bundled copy in fingerprints.js, which is only the offline fallback.
      const fromServer = data.fpListSource === "server" && Array.isArray(data.allowedFingerprints);
      const needsSync = !fromServer && (
                       !data.allowedFingerprints || 
                       !data.fpListVersion || 
                       data.fpListVersion !== FINGERPRINT_LIST_VERSION);
      
      if (needsSync) {
        console.log(`🔄 [Auth] Auto-syncing fingerprints (v${FINGERPRINT_LIST_VERSION})`);
        chrome.storage.local.set({ 
          allowedFingerprints: DEFAULT_ALLOWED_FINGERPRINTS,
          fpListVersion: FINGERPRINT_LIST_VERSION
        }, () => {
          resolve(DEFAULT_ALLOWED_FINGERPRINTS);
        });
      } else {
        resolve(data.allowedFingerprints);
      }
    });
  });
}

async function hashString(str) {
  const encoder = new TextEncoder();
  const data = encoder.encode(str);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ⚠️ Fingerprint is derived from a stable per-installation device ID
// (generated once, centrally, by background.js — see getOrCreateDeviceId
// there) rather than navigator.userAgent/platform/etc. Those drift on
// their own: userAgent embeds Chrome's version number, so the SAME
// machine's fingerprint used to change silently every time Chrome
// auto-updated, breaking access days after activation for no visible
// reason. A persisted random ID never changes on its own.
function getDeviceId() {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ action: "getDeviceId" }, (response) => {
      if (chrome.runtime.lastError || !response?.deviceId) {
        reject(new Error(chrome.runtime.lastError?.message || "Failed to get device ID"));
        return;
      }
      resolve(response.deviceId);
    });
  });
}

async function getMachineFingerprint() {
  const deviceId = await getDeviceId();
  return await hashString(deviceId);
}

let _cachedLicense = null;

const LicenseGuard = {
  async isLicensed() {
    if (_cachedLicense !== null) return _cachedLicense;

    try {
      const data = await new Promise((resolve) => {
        chrome.storage.local.get(
          ["licenseActivated", "activatedFingerprint", "licenseHash", "licenseToken"],
          resolve
        );
      });

      if (!data.licenseActivated || !data.activatedFingerprint || !data.licenseToken) {
        _cachedLicense = false;
        return false;
      }

      const currentFp = await getMachineFingerprint();
      if (currentFp !== data.activatedFingerprint) {
        _cachedLicense = false;
        return false;
      }

      const allowedFingerprints = await getAllowedFingerprints();
      if (!allowedFingerprints.includes(currentFp)) {
        _cachedLicense = false;
        return false;
      }

      const expected = await hashString(`${currentFp}|${data.licenseHash}|${SECRET_SALT}`);
      if (expected !== data.licenseToken) {
        _cachedLicense = false;
        return false;
      }

      _cachedLicense = true;
      return true;
    } catch (error) {
      _cachedLicense = false;
      return false;
    }
  },

  clearCache() { _cachedLicense = null; },

  showLockedBanner() {
    if (document.getElementById("__fod-locked__")) return;
    const div = document.createElement("div");
    div.id = "__fod-locked__";
    div.style.cssText = `
      position: fixed; top: 0; left: 0; right: 0; z-index: 999999;
      background: linear-gradient(135deg, #c0392b 0%, #8e44ad 100%);
      color: white; text-align: center; padding: 14px;
      font-size: 15px; font-weight: bold;
      box-shadow: 0 2px 10px rgba(0,0,0,0.3);
    `;
    div.innerHTML = `
      🔒 Extension Locked - Machine Not Authorized
      <button id="__fod-activate__" style="
        margin-left: 15px; padding: 6px 16px; cursor: pointer;
        border-radius: 5px; border: 2px solid white;
        background: rgba(255,255,255,0.2); color: white;
        font-weight: bold; font-size: 14px;
      ">Activate License</button>
    `;
    document.body.prepend(div);
    document.getElementById("__fod-activate__").onclick = () => {
      chrome.runtime.sendMessage({ action: "openSetup" });
    };
  }
};

if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.licenseActivated || changes.activatedFingerprint || 
        changes.licenseToken || changes.allowedFingerprints) {
      LicenseGuard.clearCache();
    }
  });
}