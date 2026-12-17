// ============================================================================
// LICENSE ACTIVATION SYSTEM (UI for setup.html)
// ============================================================================
// ⚠️ Fingerprints are loaded from js/fingerprints.js (included in setup.html)
// ⚠️ This file uses FINGERPRINT_LIST_VERSION and DEFAULT_ALLOWED_FINGERPRINTS
//    from fingerprints.js (global variables)

const SECRET_SALT = "FOD-EXT-2024-jmayor-SECRET-v2";
const ADMIN_EMAIL = "jmayor@opentext.com";

// ================================
// 🔹 License Keys (Hashed)
// ================================
const allowedLicenseHashes = [
  "9aa94e31e90dced542f3e540f8390df17ffde60d92aeafcf4b58a9173d4009df", // APJTEAM
  "a05e38e1e48ee2d80721d31777d46c9a83ab237295b839960608b033d642605b", // APJ
  "7e3a78f9aa16d14453f363271db2973b903b3949684f0f4be5abba0d3f070460", // EMEA
  "49d1b8b62184ec495253d77182ea0488b03dd6aa020db1d22aced7da02733f0c", // NALA
  "20f5ef1259f6d3f7fe51b5bafac61af2082ad2e3321ac0919bf7ab8316c45e14", // AVALON
  "3e5844bb153304013c902e36b8c9d19389e7266bd06be7f7f87b55a950936248", // JMAYOR01
  "bdf902f7a3e9da2a7cfc6fdad15810aa69e44f89fcb45d924f07ebacdc993148",
  "1cae41978232cdf96cefaf6b907fe59d68bcc90d3d4e24bba779f0dac5701050",
];

// ================================
// 🔹 Crypto Utilities
// ================================
async function hashString(str) {
  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(str);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch (error) {
    console.error("Error hashing string:", error);
    throw new Error("Failed to generate hash");
  }
}

// ================================
// 🔹 Machine Fingerprinting
// ⚠️ MUST MATCH auth.js: derived from the stable per-installation device
// ID generated centrally by background.js (getOrCreateDeviceId), not from
// navigator.userAgent/platform/etc. — those drift on their own (userAgent
// embeds Chrome's version number), which used to silently change a
// machine's fingerprint whenever Chrome auto-updated.
// ================================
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
  try {
    const deviceId = await getDeviceId();
    return await hashString(deviceId);
  } catch (error) {
    console.error("Error generating machine fingerprint:", error);
    throw new Error("Failed to generate machine fingerprint");
  }
}

// ================================
// 🔹 Ensure Storage is Synced
// Uses FINGERPRINT_LIST_VERSION and DEFAULT_ALLOWED_FINGERPRINTS from fingerprints.js
// ================================
// Ask the background to download the latest allowlist from Supabase, so a
// fingerprint an admin added a moment ago is accepted. Gives up after 8s
// (offline): the last downloaded or bundled list is used instead.
function requestServerSync() {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: "timeout" }), 8000);
    chrome.runtime.sendMessage({ action: "syncFingerprints" }, (response) => {
      clearTimeout(timer);
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || { ok: false });
    });
  });
}

async function ensureStorageSynced() {
  const serverSync = await requestServerSync();
  if (!serverSync.ok) {
    console.warn("[Setup] Could not download the latest fingerprint list:", serverSync.error);
  }

  return new Promise((resolve) => {
    chrome.storage.local.get(["allowedFingerprints", "fpListVersion", "fpListSource"], (data) => {
      
      // Downloaded from Supabase: nothing to do, the bundled list is only a fallback.
      if (data.fpListSource === "server" && Array.isArray(data.allowedFingerprints)) {
        resolve();
        return;
      }
      
      // Check if version from fingerprints.js is defined
      if (typeof FINGERPRINT_LIST_VERSION === 'undefined') {
        console.error("❌ [Setup] FINGERPRINT_LIST_VERSION not found! Make sure fingerprints.js is loaded.");
        resolve();
        return;
      }

      if (typeof DEFAULT_ALLOWED_FINGERPRINTS === 'undefined') {
        console.error("❌ [Setup] DEFAULT_ALLOWED_FINGERPRINTS not found! Make sure fingerprints.js is loaded.");
        resolve();
        return;
      }
      
      const needsSync = !data.allowedFingerprints || 
                       !data.fpListVersion || 
                       data.fpListVersion !== FINGERPRINT_LIST_VERSION;
      
      if (needsSync) {
        console.log(`🔄 [Setup] Auto-syncing ${DEFAULT_ALLOWED_FINGERPRINTS.length} fingerprints (v${FINGERPRINT_LIST_VERSION})`);
        
        chrome.storage.local.set({ 
          allowedFingerprints: DEFAULT_ALLOWED_FINGERPRINTS,
          fpListVersion: FINGERPRINT_LIST_VERSION
        }, () => {
          console.log(`✅ [Setup] Fingerprints synced successfully`);
          resolve();
        });
      } else {
        console.log(`✅ [Setup] Storage already synced (v${data.fpListVersion})`);
        resolve();
      }
    });
  });
}

// ================================
// 🔹 UI Utilities
// ================================
function displayMessage(message, type = "error") {
  const messageEl = document.getElementById("message");
  if (!messageEl) return;

  const icons = { 
    error: "❌", 
    success: "✅", 
    info: "ℹ️" 
  };
  
  messageEl.innerHTML = `${icons[type] || ""} ${message}`;
  messageEl.className = `message ${type}`;

  if (type === "success") {
    setTimeout(() => {
      messageEl.innerHTML = "";
      messageEl.className = "message";
    }, 3000);
  }
}

function setLoadingState(isLoading) {
  const submitBtn = document.querySelector('button[type="submit"]');
  const licenseInput = document.getElementById("license-key");
  
  if (!submitBtn || !licenseInput) return;

  if (isLoading) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Validating...";
    licenseInput.disabled = true;
  } else {
    submitBtn.disabled = false;
    submitBtn.textContent = "Activate";
    licenseInput.disabled = false;
  }
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    displayMessage("Fingerprint copied to clipboard!", "success");
  } catch (error) {
    console.error("Failed to copy:", error);
    // Fallback for older browsers
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
    displayMessage("Fingerprint copied to clipboard!", "success");
  }
}

// ================================
// 🔹 Validation Logic
// ================================
async function validateMachineFingerprint(fingerprint) {
  // Ensure storage is synced from fingerprints.js before checking
  await ensureStorageSynced();
  
  return new Promise((resolve) => {
    chrome.storage.local.get(["allowedFingerprints"], (data) => {
      const list = data.allowedFingerprints || [];
      console.log("🔍 [Setup] Checking fingerprint:", fingerprint);
      console.log("🔍 [Setup] Against list of", list.length, "fingerprints");
      
      const isAllowed = list.includes(fingerprint);
      console.log("🔍 [Setup] Is allowed?", isAllowed);
      
      resolve(isAllowed);
    });
  });
}

// Validate a typed-in key's hash against the license list synced from Supabase
// (chrome.storage.local.licenseKeyHashes). Falls back to the bundled list
// (DEFAULT_LICENSE_KEY_HASHES) and finally the in-file allowedLicenseHashes,
// so activation keeps working before the first sync or offline.
function getLicenseKeyHashes() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["licenseKeyHashes"], (data) => {
      if (Array.isArray(data.licenseKeyHashes) && data.licenseKeyHashes.length) {
        resolve(data.licenseKeyHashes);
        return;
      }
      const bundled =
        (typeof DEFAULT_LICENSE_KEY_HASHES !== "undefined" && DEFAULT_LICENSE_KEY_HASHES) ||
        (typeof globalThis !== "undefined" && globalThis.DEFAULT_LICENSE_KEY_HASHES) ||
        allowedLicenseHashes;
      resolve(bundled);
    });
  });
}

async function validateLicenseKey(licenseHash) {
  const list = await getLicenseKeyHashes();
  const isValid = list.map((h) => String(h).toLowerCase()).includes(String(licenseHash).toLowerCase());
  console.log("🔍 [Setup] License hash valid?", isValid);
  return isValid;
}

async function activateLicense(fingerprint, licenseHash) {
  const licenseToken = await hashString(`${fingerprint}|${licenseHash}|${SECRET_SALT}`);
  
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(
      {
        licenseActivated: true,
        activatedFingerprint: fingerprint,
        licenseHash: licenseHash,
        licenseToken: licenseToken,
        activationDate: new Date().toISOString(),
      },
      () => {
        if (chrome.runtime.lastError) {
          console.error("❌ [Setup] Activation failed:", chrome.runtime.lastError);
          reject(chrome.runtime.lastError);
        } else {
          console.log("✅ [Setup] License activated successfully");
          resolve();
        }
      }
    );
  });
}

// ================================
// 🔹 Form Handler
// ================================
async function handleLicenseActivation(event) {
  event.preventDefault();

  const licenseInput = document.getElementById("license-key");
  if (!licenseInput) {
    displayMessage("License input not found", "error");
    return;
  }

  const licenseKey = licenseInput.value.trim().toUpperCase();
  if (!licenseKey) {
    displayMessage("Please enter a license key", "error");
    return;
  }

  setLoadingState(true);

  try {
    // Step 1: Generate machine fingerprint
    console.log("🔍 [Setup] Generating machine fingerprint...");
    const fingerprint = await getMachineFingerprint();
    console.log("🔍 [Setup] Fingerprint:", fingerprint);

    // Step 2: Validate machine fingerprint
    console.log("🔍 [Setup] Validating machine...");
    const isAllowed = await validateMachineFingerprint(fingerprint);

    if (!isAllowed) {
      // Generate email link
      const subject = encodeURIComponent("Extension Fingerprint Authorization Request");
      const body = encodeURIComponent(
        `Hello Admin,\n\n` +
        `I need authorization to use the Portal Extension.\n\n` +
        `My Machine Fingerprint:\n${fingerprint}\n\n` +
        `Name: [Your Name]\n` +
        `Region: [APJ/EMEA/NALA/SGP/APAC]\n` +
        `Team: [Your Team]\n\n` +
        `Please add my fingerprint to the allowlist.\n\n` +
        `Thank you!`
      );
      const mailtoLink = `mailto:${ADMIN_EMAIL}?subject=${subject}&body=${body}`;

      const fingerprintCode = `<code class="fingerprint" title="Click to copy" onclick="copyToClipboard('${fingerprint}')">${fingerprint}</code>`;
      
      displayMessage(
        `<strong>Unauthorized Machine</strong><br><br>` +
        `Your machine is not registered. Please request access:<br><br>` +
        `${fingerprintCode}<br>` +
        `<small>(Click to copy)</small><br><br>` +
        `<a href="${mailtoLink}" class="email-btn">📧 Email Admin for Access</a><br>` +
        `<small style="color:#666;">Or manually send the fingerprint to ${ADMIN_EMAIL}</small>`,
        "error"
      );
      setLoadingState(false);
      return;
    }

    // Step 3: Validate license key
    console.log("🔍 [Setup] Validating license key...");
    const licenseHash = await hashString(licenseKey);
    
    if (!(await validateLicenseKey(licenseHash))) {
      displayMessage(
        "Invalid License Key.<br><br>Please check your license key and try again.",
        "error"
      );
      setLoadingState(false);
      return;
    }

    // Step 4: Activate license
    console.log("🔍 [Setup] Activating license...");
    await activateLicense(fingerprint, licenseHash);
    
    displayMessage("License Activated Successfully!", "success");

    setTimeout(() => {
      window.close();
    }, 1500);
    
  } catch (error) {
    console.error("❌ [Setup] Activation error:", error);
    displayMessage(
      "An error occurred during activation.<br>Please try again or contact support.",
      "error"
    );
    setLoadingState(false);
  }
}

// ================================
// 🔹 Initialization
// ================================
// ⚠️ Re-validates the full license, not just the "licenseActivated" flag.
// That flag is set once at activation and never cleared, so trusting it
// alone would let a device an admin has since removed from the allowlist
// keep sailing past this page with "License already activated!" forever.
// This re-checks the fingerprint against the live (auto-synced) allowlist
// and the license token every time the setup page opens, matching what
// LicenseGuard.isLicensed() (auth.js) already does for the popup/content
// scripts.
async function checkExistingLicense() {
  const data = await new Promise((resolve) => {
    chrome.storage.local.get(
      ["licenseActivated", "activatedFingerprint", "licenseHash", "licenseToken"],
      resolve
    );
  });

  if (!data.licenseActivated || !data.activatedFingerprint || !data.licenseHash || !data.licenseToken) {
    return false;
  }

  try {
    const currentFp = await getMachineFingerprint();
    if (currentFp !== data.activatedFingerprint) {
      return false;
    }

    const isAllowed = await validateMachineFingerprint(currentFp);
    if (!isAllowed) {
      return false;
    }

    const expectedToken = await hashString(`${currentFp}|${data.licenseHash}|${SECRET_SALT}`);
    return expectedToken === data.licenseToken;
  } catch (error) {
    console.error("❌ [Setup] Error re-validating existing license:", error);
    return false;
  }
}

async function initializeSetup() {
  try {
    console.log("🔄 [Setup] Initializing...");
    
    // Check if fingerprints.js is loaded
    if (typeof FINGERPRINT_LIST_VERSION === 'undefined' || 
        typeof DEFAULT_ALLOWED_FINGERPRINTS === 'undefined') {
      console.error("❌ [Setup] fingerprints.js not loaded! Make sure it's included before setup.js in setup.html");
      displayMessage(
        "Configuration error. Please contact administrator.<br>" +
        "<small>Missing fingerprints.js</small>",
        "error"
      );
      return;
    }
    
    console.log(`✅ [Setup] Loaded fingerprints.js (v${FINGERPRINT_LIST_VERSION}, ${DEFAULT_ALLOWED_FINGERPRINTS.length} fingerprints)`);
    
    // Sync storage before checking activation
    await ensureStorageSynced();
    
    // Check if already activated
    const isActivated = await checkExistingLicense();
    if (isActivated) {
      displayMessage(
        "License already activated!<br>This window will close shortly.",
        "success"
      );
      setTimeout(() => window.close(), 2000);
      return;
    }

    // Attach form handler
    const form = document.getElementById("license-form");
    if (form) {
      form.addEventListener("submit", handleLicenseActivation);
      console.log("✅ [Setup] Form handler attached");
    } else {
      console.error("❌ [Setup] License form not found");
    }

    // Focus on license input
    const licenseInput = document.getElementById("license-key");
    if (licenseInput) {
      licenseInput.focus();
    }
    
    console.log("✅ [Setup] Initialization complete");
    
  } catch (error) {
    console.error("❌ [Setup] Initialization error:", error);
    displayMessage("Failed to initialize setup page", "error");
  }
}

// ================================
// 🔹 Global Functions (for HTML onclick)
// ================================
window.copyToClipboard = copyToClipboard;

// ================================
// 🔹 Start
// ================================
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeSetup);
} else {
  initializeSetup();
}