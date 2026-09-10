// ============================================================================
// ADMIN PANEL LOGIC
// ============================================================================

// 🔐 SHA-256 hashes of every accepted admin password (never store plaintext
// here). ⚠️ Index 0 is the SUPER ADMIN password — only whoever logs in with
// that exact entry can see or manage the "Admin Passwords" panel below;
// every other entry is a regular admin password that only unlocks the
// fingerprint tools. Keep index 0 first if you paste in an export snippet.
const ADMIN_PASSWORD_HASHES = [
  "ba4c7d5c414c01fa09891ce43f02eb9106e3e987f12617e7e1c50d7112a1c86f",
];

// Auto-derives from the list above so any edit (add/remove/paste an export
// snippet) is detected without hand-maintaining a version number — same
// pattern as FINGERPRINT_LIST_VERSION in fingerprints.js.
function computeAdminPasswordListVersion(list) {
  const str = list.join("|");
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash * 33) ^ str.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

const ADMIN_PASSWORD_LIST_VERSION = computeAdminPasswordListVersion(ADMIN_PASSWORD_HASHES);

// Syncs chrome.storage.local with the source-of-truth list above whenever
// the version doesn't match (i.e. admin.js changed), without clobbering
// passwords an admin already added locally that haven't been exported yet.
async function ensureAdminPasswordsSynced() {
  return new Promise((resolve) => {
    chrome.storage.local.get(
      ["adminPasswordHashes", "adminPasswordListVersion"],
      (data) => {
        const needsSync =
          !data.adminPasswordHashes ||
          !data.adminPasswordListVersion ||
          data.adminPasswordListVersion !== ADMIN_PASSWORD_LIST_VERSION;

        if (needsSync) {
          chrome.storage.local.set(
            {
              adminPasswordHashes: ADMIN_PASSWORD_HASHES,
              adminPasswordListVersion: ADMIN_PASSWORD_LIST_VERSION,
            },
            () => resolve(ADMIN_PASSWORD_HASHES)
          );
        } else {
          resolve(data.adminPasswordHashes);
        }
      }
    );
  });
}

async function hashString(str) {
  const encoder = new TextEncoder();
  const data = encoder.encode(str);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

document.addEventListener("DOMContentLoaded", () => {
  const loginSection = document.getElementById("login-section");
  const mgmtSection = document.getElementById("management-section");
  const loginForm = document.getElementById("admin-login-form");
  const passInput = document.getElementById("admin-pass");
  const loginError = document.getElementById("login-error");
  const logoutBtn = document.getElementById("logout-btn");
  
  const newFpInput = document.getElementById("new-fingerprint");
  const addBtn = document.getElementById("add-btn");
  const actionMsg = document.getElementById("action-msg");
  const fpListBody = document.getElementById("fingerprint-list");
  
  const exportBtn = document.getElementById("export-btn");
  const exportOutput = document.getElementById("export-output");
  const copyExportBtn = document.getElementById("copy-export-btn");

  // ✅ NEW: Sync button elements
  const syncSourceBtn = document.getElementById("sync-source-btn");
  const syncMsg = document.getElementById("sync-msg");

  // ✅ NEW: Admin password management elements (super admin only)
  const adminPasswordsPanel = document.getElementById("admin-passwords-panel");
  const newAdminPassInput = document.getElementById("new-admin-pass");
  const addAdminPassBtn = document.getElementById("add-admin-pass-btn");
  const adminPassMsg = document.getElementById("admin-pass-msg");
  const adminPassListBody = document.getElementById("admin-pass-list");
  const syncAdminPassBtn = document.getElementById("sync-admin-pass-btn");
  const exportAdminPassBtn = document.getElementById("export-admin-pass-btn");
  const adminPassExportOutput = document.getElementById("admin-pass-export-output");
  const copyAdminPassExportBtn = document.getElementById("copy-admin-pass-export-btn");

  // Check if already logged in during this session
  if (sessionStorage.getItem("isAdminAuthenticated") === "true") {
    showDashboard();
  }

  // ================================
  // 🔹 Login Handler
  // ================================
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const inputPass = passInput.value.trim();
    
    if (!inputPass) {
      loginError.textContent = "❌ Please enter a password";
      return;
    }

    const inputHash = await hashString(inputPass);
    const allowedHashes = await ensureAdminPasswordsSynced();

    if (allowedHashes.includes(inputHash)) {
      // Index 0 is reserved for the super admin password — see the comment
      // above ADMIN_PASSWORD_HASHES. Everyone else gets the fingerprint
      // tools only; the Admin Passwords panel stays hidden for them.
      const isSuperAdmin = inputHash === allowedHashes[0];
      sessionStorage.setItem("isAdminAuthenticated", "true");
      sessionStorage.setItem("isSuperAdmin", isSuperAdmin ? "true" : "false");
      showDashboard();
      loginError.textContent = "";
      passInput.value = "";
    } else {
      loginError.textContent = "❌ Incorrect Admin Password";
      passInput.value = "";
      passInput.focus();
    }
  });

  // ================================
  // 🔹 Logout Handler
  // ================================
  logoutBtn.addEventListener("click", () => {
    sessionStorage.removeItem("isAdminAuthenticated");
    sessionStorage.removeItem("isSuperAdmin");
    loginSection.classList.remove("hidden");
    mgmtSection.classList.add("hidden");
    exportOutput.value = "";
    copyExportBtn.classList.add("hidden");
    adminPassExportOutput.value = "";
    copyAdminPassExportBtn.classList.add("hidden");
  });

  // ================================
  // 🔹 Show Dashboard
  // ================================
  function showDashboard() {
    loginSection.classList.add("hidden");
    mgmtSection.classList.remove("hidden");
    loadFingerprints();

    // Only the super admin (password at index 0) sees or manages the
    // Admin Passwords panel — everyone else gets the fingerprint tools only.
    if (sessionStorage.getItem("isSuperAdmin") === "true") {
      adminPasswordsPanel.classList.remove("hidden");
      loadAdminPasswords();
    } else {
      adminPasswordsPanel.classList.add("hidden");
    }
  }

  // ================================
  // 🔹 ✅ NEW: Sync from Source Code
  // ================================
  syncSourceBtn.onclick = () => {
    syncMsg.style.color = "#856404";
    syncMsg.textContent = "⏳ Syncing...";

    chrome.runtime.sendMessage({ action: "getDefaultFingerprints" }, (response) => {
      if (chrome.runtime.lastError) {
        syncMsg.style.color = "#dc3545";
        syncMsg.textContent = "❌ Error: " + chrome.runtime.lastError.message;
        return;
      }

      if (response && response.fingerprints && Array.isArray(response.fingerprints)) {
        chrome.storage.local.set({ 
          allowedFingerprints: response.fingerprints 
        }, () => {
          syncMsg.style.color = "#28a745";
          syncMsg.textContent = `✅ Synced ${response.fingerprints.length} fingerprints from source code!`;
          loadFingerprints(); // Refresh the table
          
          // Clear export if it was showing old data
          exportOutput.value = "";
          copyExportBtn.classList.add("hidden");
          
          setTimeout(() => (syncMsg.textContent = ""), 5000);
        });
      } else {
        syncMsg.style.color = "#dc3545";
        syncMsg.textContent = "❌ Failed to get fingerprints from source code.";
      }
    });
  };

  // ================================
  // 🔹 Load and Render Fingerprints
  // ================================
  function loadFingerprints() {
    chrome.storage.local.get(["allowedFingerprints"], (data) => {
      const list = data.allowedFingerprints || [];
      fpListBody.innerHTML = "";

      if (list.length === 0) {
        fpListBody.innerHTML = `<tr><td colspan="3" style="text-align:center;color:#999;">No fingerprints registered yet.</td></tr>`;
        return;
      }

      list.forEach((fp, index) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td style="font-weight:600;color:#495057;">${index + 1}</td>
          <td><code>${fp}</code></td>
          <td><button class="delete-btn" data-fp="${fp}">🗑️ Remove</button></td>
        `;
        fpListBody.appendChild(tr);
      });

      // Attach delete handlers
      document.querySelectorAll(".delete-btn").forEach((btn) => {
        btn.onclick = () => {
          const targetFp = btn.getAttribute("data-fp");
          removeFingerprint(targetFp);
        };
      });
    });
  }

  // ================================
  // 🔹 Add New Fingerprint
  // ================================
  addBtn.onclick = () => {
    const newFp = newFpInput.value.trim().toLowerCase();
    
    if (!newFp) {
      actionMsg.style.color = "#dc3545";
      actionMsg.textContent = "❌ Please enter a fingerprint.";
      return;
    }

    if (!/^[a-f0-9]{64}$/.test(newFp)) {
      actionMsg.style.color = "#dc3545";
      actionMsg.textContent = "❌ Invalid format. Must be a 64-character SHA-256 hash (lowercase hex).";
      return;
    }

    chrome.storage.local.get(["allowedFingerprints"], (data) => {
      const list = data.allowedFingerprints || [];
      
      if (list.includes(newFp)) {
        actionMsg.style.color = "#ff8800";
        actionMsg.textContent = "⚠️ This fingerprint already exists in the list.";
        return;
      }

      list.push(newFp);
      chrome.storage.local.set({ allowedFingerprints: list }, () => {
        newFpInput.value = "";
        actionMsg.style.color = "#28a745";
        actionMsg.textContent = "✅ Fingerprint added successfully!";
        loadFingerprints();
        
        exportOutput.value = "";
        copyExportBtn.classList.add("hidden");
        
        setTimeout(() => (actionMsg.textContent = ""), 5000);
      });
    });
  };

  // Allow Enter key in input
  newFpInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addBtn.click();
    }
  });

  // ================================
  // 🔹 Remove Fingerprint
  // ================================
  function removeFingerprint(fpToRemove) {
    const shortFp = fpToRemove.substring(0, 16) + "...";
    if (!confirm(`Are you sure you want to remove this fingerprint?\n\n${shortFp}`)) {
      return;
    }

    chrome.storage.local.get(["allowedFingerprints"], (data) => {
      let list = data.allowedFingerprints || [];
      list = list.filter((fp) => fp !== fpToRemove);

      chrome.storage.local.set({ allowedFingerprints: list }, () => {
        actionMsg.style.color = "#28a745";
        actionMsg.textContent = "🗑️ Fingerprint removed successfully.";
        loadFingerprints();
        
        exportOutput.value = "";
        copyExportBtn.classList.add("hidden");
        
        setTimeout(() => (actionMsg.textContent = ""), 5000);
      });
    });
  }

  // ================================
  // 🔹 Export to Code Snippet
  // ================================
  exportBtn.onclick = () => {
    chrome.storage.local.get(["allowedFingerprints"], (data) => {
      const list = data.allowedFingerprints || [];
      
      if (list.length === 0) {
        exportOutput.value = "// No fingerprints to export";
        return;
      }

      const timestamp = new Date().toISOString().split('T')[0];
      
      const codeSnippet = `// ============================================================================
// COPY THIS INTO BOTH js/auth.js AND js/background.js
// (Replace DEFAULT_ALLOWED_FINGERPRINTS in auth.js)
// (Replace SOURCE_FINGERPRINTS in background.js)
// Last updated: ${timestamp}
// Total fingerprints: ${list.length}
// ============================================================================

const DEFAULT_ALLOWED_FINGERPRINTS = [
${list.map((fp, i) => `  "${fp}", // #${i + 1}`).join('\n')}
];`;

      exportOutput.value = codeSnippet;
      copyExportBtn.classList.remove("hidden");
      exportOutput.scrollTop = 0;
    });
  };

  // ================================
  // 🔹 Copy Export to Clipboard
  // ================================
  copyExportBtn.onclick = async () => {
    exportOutput.select();
    
    try {
      await navigator.clipboard.writeText(exportOutput.value);
      copyExportBtn.textContent = "✅ Copied!";
      copyExportBtn.style.background = "#28a745";
      
      setTimeout(() => {
        copyExportBtn.textContent = "📋 Copy to Clipboard";
        copyExportBtn.style.background = "";
      }, 2000);
    } catch (err) {
      document.execCommand("copy");
      copyExportBtn.textContent = "✅ Copied!";

      setTimeout(() => {
        copyExportBtn.textContent = "📋 Copy to Clipboard";
      }, 2000);
    }
  };

  // ================================
  // 🔹 NEW: Admin Password Management
  // Only reachable once already logged in — lets a logged-in admin add or
  // remove accepted admin passwords, then export them for git so the
  // change reaches every other device once committed and pushed.
  // ================================

  function loadAdminPasswords() {
    chrome.storage.local.get(["adminPasswordHashes"], (data) => {
      const list = data.adminPasswordHashes || [];
      adminPassListBody.innerHTML = "";

      if (list.length === 0) {
        adminPassListBody.innerHTML = `<tr><td colspan="3" style="text-align:center;color:#999;">No admin passwords registered.</td></tr>`;
        return;
      }

      list.forEach((hash, index) => {
        const tr = document.createElement("tr");
        const isSuperAdminRow = index === 0;
        tr.innerHTML = `
          <td style="font-weight:600;color:#495057;">${index + 1}</td>
          <td><code>${hash}</code></td>
          <td>${
            isSuperAdminRow
              ? `<span style="color:#999;">👑 Super Admin</span>`
              : `<button class="delete-btn delete-admin-pass-btn" data-hash="${hash}">🗑️ Remove</button>`
          }</td>
        `;
        adminPassListBody.appendChild(tr);
      });

      document.querySelectorAll(".delete-admin-pass-btn").forEach((btn) => {
        btn.onclick = () => {
          removeAdminPassword(btn.getAttribute("data-hash"));
        };
      });
    });
  }

  addAdminPassBtn.onclick = async () => {
    const newPw = newAdminPassInput.value;

    if (!newPw) {
      adminPassMsg.style.color = "#dc3545";
      adminPassMsg.textContent = "❌ Please enter a password.";
      return;
    }

    if (newPw.length < 6) {
      adminPassMsg.style.color = "#dc3545";
      adminPassMsg.textContent = "❌ Password must be at least 6 characters.";
      return;
    }

    const newHash = await hashString(newPw);

    chrome.storage.local.get(["adminPasswordHashes"], (data) => {
      const list = data.adminPasswordHashes || [];

      if (list.includes(newHash)) {
        adminPassMsg.style.color = "#ff8800";
        adminPassMsg.textContent = "⚠️ This password is already registered.";
        return;
      }

      list.push(newHash);
      chrome.storage.local.set({ adminPasswordHashes: list }, () => {
        newAdminPassInput.value = "";
        adminPassMsg.style.color = "#28a745";
        adminPassMsg.textContent =
          "✅ Password added for this device. Export it below and commit it so other devices accept it too.";
        loadAdminPasswords();

        adminPassExportOutput.value = "";
        copyAdminPassExportBtn.classList.add("hidden");

        setTimeout(() => (adminPassMsg.textContent = ""), 6000);
      });
    });
  };

  newAdminPassInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addAdminPassBtn.click();
    }
  });

  function removeAdminPassword(hashToRemove) {
    chrome.storage.local.get(["adminPasswordHashes"], (data) => {
      const list = data.adminPasswordHashes || [];

      if (list.length > 0 && hashToRemove === list[0]) {
        adminPassMsg.style.color = "#dc3545";
        adminPassMsg.textContent = "❌ Can't remove the Super Admin password.";
        return;
      }

      if (list.length <= 1) {
        adminPassMsg.style.color = "#dc3545";
        adminPassMsg.textContent = "❌ Can't remove the last admin password — that would lock everyone out.";
        return;
      }

      if (!confirm("Are you sure you want to remove this admin password?")) {
        return;
      }

      const updated = list.filter((hash) => hash !== hashToRemove);

      chrome.storage.local.set({ adminPasswordHashes: updated }, () => {
        adminPassMsg.style.color = "#28a745";
        adminPassMsg.textContent =
          "🗑️ Password removed for this device. Export and commit this change so it takes effect everywhere.";
        loadAdminPasswords();

        adminPassExportOutput.value = "";
        copyAdminPassExportBtn.classList.add("hidden");

        setTimeout(() => (adminPassMsg.textContent = ""), 6000);
      });
    });
  }

  syncAdminPassBtn.onclick = () => {
    chrome.storage.local.set(
      {
        adminPasswordHashes: ADMIN_PASSWORD_HASHES,
        adminPasswordListVersion: ADMIN_PASSWORD_LIST_VERSION,
      },
      () => {
        adminPassMsg.style.color = "#28a745";
        adminPassMsg.textContent = "✅ Reverted to the admin password list baked into admin.js.";
        loadAdminPasswords();
        setTimeout(() => (adminPassMsg.textContent = ""), 5000);
      }
    );
  };

  exportAdminPassBtn.onclick = () => {
    chrome.storage.local.get(["adminPasswordHashes"], (data) => {
      const list = data.adminPasswordHashes || [];

      if (list.length === 0) {
        adminPassExportOutput.value = "// No admin passwords to export";
        return;
      }

      const timestamp = new Date().toISOString().split("T")[0];

      const codeSnippet = `// ============================================================================
// COPY THIS INTO js/admin.js, REPLACING ADMIN_PASSWORD_HASHES
// Last updated: ${timestamp}
// Total admin passwords: ${list.length}
// ============================================================================

const ADMIN_PASSWORD_HASHES = [
${list.map((hash) => `  "${hash}",`).join("\n")}
];`;

      adminPassExportOutput.value = codeSnippet;
      copyAdminPassExportBtn.classList.remove("hidden");
      adminPassExportOutput.scrollTop = 0;
    });
  };

  copyAdminPassExportBtn.onclick = async () => {
    adminPassExportOutput.select();

    try {
      await navigator.clipboard.writeText(adminPassExportOutput.value);
      copyAdminPassExportBtn.textContent = "✅ Copied!";
      copyAdminPassExportBtn.style.background = "#28a745";

      setTimeout(() => {
        copyAdminPassExportBtn.textContent = "📋 Copy to Clipboard";
        copyAdminPassExportBtn.style.background = "";
      }, 2000);
    } catch (err) {
      document.execCommand("copy");
      copyAdminPassExportBtn.textContent = "✅ Copied!";

      setTimeout(() => {
        copyAdminPassExportBtn.textContent = "📋 Copy to Clipboard";
      }, 2000);
    }
  };
});