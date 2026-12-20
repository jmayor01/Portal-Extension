// ============================================================================
// auth.js - SHARED LICENSE CHECK (content scripts and popup)
// ============================================================================
// The server decides whether this machine may use the extension (Supabase
// functions activate_device / check_device). background.js asks it on
// start-up and every 5 minutes and stores the answer in
// chrome.storage.local.licenseCheck = { ok, reason, fingerprint, at }.
// This file only reads that answer; there is no secret in it.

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

// Ask the background to check with the server now. Gives up after 10s
// (offline) and answers null.
function requestLicenseCheck() {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 10000);
    chrome.runtime.sendMessage({ action: "checkLicense" }, (response) => {
      clearTimeout(timer);
      if (chrome.runtime.lastError) {
        resolve(null);
        return;
      }
      resolve(response?.check || null);
    });
  });
}

let _cachedLicense = null;

const LicenseGuard = {
  async isLicensed() {
    if (_cachedLicense !== null) return _cachedLicense;

    try {
      const data = await new Promise((resolve) => {
        chrome.storage.local.get(
          ["licenseActivated", "activatedFingerprint", "licenseCheck"],
          resolve
        );
      });

      if (!data.licenseActivated || !data.activatedFingerprint) {
        _cachedLicense = false;
        return false;
      }

      const currentFp = await getMachineFingerprint();
      if (currentFp !== data.activatedFingerprint) {
        _cachedLicense = false;
        return false;
      }

      // No answer for this machine yet (e.g. just updated from a version that
      // checked locally): ask the server now instead of locking the page.
      let check = data.licenseCheck;
      if (!check || check.fingerprint !== currentFp) {
        check = await requestLicenseCheck();
      }

      _cachedLicense = !!(check && check.ok && check.fingerprint === currentFp);
      return _cachedLicense;
    } catch (error) {
      _cachedLicense = false;
      return false;
    }
  },

  clearCache() { _cachedLicense = null; },

  showLockedBanner() {
    if (document.getElementById("__pe-locked__")) return;
    const div = document.createElement("div");
    div.id = "__pe-locked__";
    div.style.cssText = `
      position: fixed; top: 0; left: 0; right: 0; z-index: 999999;
      background: linear-gradient(135deg, #c0392b 0%, #8e44ad 100%);
      color: white; text-align: center; padding: 14px;
      font-size: 15px; font-weight: bold;
      box-shadow: 0 2px 10px rgba(0,0,0,0.3);
    `;
    div.innerHTML = `
      🔒 Extension Locked - Machine Not Authorized
      <button id="__pe-activate__" style="
        margin-left: 15px; padding: 6px 16px; cursor: pointer;
        border-radius: 5px; border: 2px solid white;
        background: rgba(255,255,255,0.2); color: white;
        font-weight: bold; font-size: 14px;
      ">Activate License</button>
    `;
    document.body.prepend(div);
    document.getElementById("__pe-activate__").onclick = () => {
      chrome.runtime.sendMessage({ action: "openSetup" });
    };
  }
};

if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.licenseActivated || changes.activatedFingerprint || changes.licenseCheck) {
      LicenseGuard.clearCache();
    }
  });
}
