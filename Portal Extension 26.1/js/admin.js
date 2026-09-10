// ============================================================================
// ADMIN PANEL LOGIC
// ============================================================================

// 🔐 Every accepted admin account: a SHA-256 password hash (never store
// plaintext) plus a role. "super" can see and manage the "Admin Passwords"
// panel below (add/remove any account, of either role); "admin" only
// unlocks the fingerprint tools. There can be any number of each role.
const ADMIN_ACCOUNTS = [
  { hash: "ba4c7d5c414c01fa09891ce43f02eb9106e3e987f12617e7e1c50d7112a1c86f", role: "super" },
];

// Auto-derives from the list above so any edit (add/remove/paste an export
// snippet) is detected without hand-maintaining a version number — same
// pattern as FINGERPRINT_LIST_VERSION in fingerprints.js.
function computeAdminAccountsVersion(accounts) {
  const str = accounts.map((a) => `${a.role}:${a.hash}`).join("|");
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash * 33) ^ str.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

const ADMIN_ACCOUNTS_VERSION = computeAdminAccountsVersion(ADMIN_ACCOUNTS);

// Syncs chrome.storage.local with the source-of-truth list above whenever
// the version doesn't match (i.e. admin.js changed), without clobbering
// accounts an admin already added locally that haven't been exported yet.
async function ensureAdminAccountsSynced() {
  return new Promise((resolve) => {
    chrome.storage.local.get(
      ["adminAccounts", "adminAccountsVersion"],
      (data) => {
        const needsSync =
          !data.adminAccounts ||
          !data.adminAccountsVersion ||
          data.adminAccountsVersion !== ADMIN_ACCOUNTS_VERSION;

        if (needsSync) {
          chrome.storage.local.set(
            {
              adminAccounts: ADMIN_ACCOUNTS,
              adminAccountsVersion: ADMIN_ACCOUNTS_VERSION,
            },
            () => resolve(ADMIN_ACCOUNTS)
          );
        } else {
          resolve(data.adminAccounts);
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
  const newAdminPassRole = document.getElementById("new-admin-pass-role");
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
    const accounts = await ensureAdminAccountsSynced();
    const match = accounts.find((a) => a.hash === inputHash);

    if (match) {
      // "super" accounts see and manage the Admin Passwords panel below;
      // "admin" accounts only get the fingerprint tools.
      sessionStorage.setItem("isAdminAuthenticated", "true");
      sessionStorage.setItem("isSuperAdmin", match.role === "super" ? "true" : "false");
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
  // Super admin only — lets them add or remove admin accounts of either
  // role (including additional super admins), then export the list for
  // git so the change reaches every other device once committed and pushed.
  // ================================

  function countSuperAdmins(accounts) {
    return accounts.filter((a) => a.role === "super").length;
  }

  function loadAdminPasswords() {
    chrome.storage.local.get(["adminAccounts"], (data) => {
      const list = data.adminAccounts || [];
      adminPassListBody.innerHTML = "";

      if (list.length === 0) {
        adminPassListBody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#999;">No admin passwords registered.</td></tr>`;
        return;
      }

      const superCount = countSuperAdmins(list);

      list.forEach((account, index) => {
        const tr = document.createElement("tr");
        const isSuper = account.role === "super";
        // Never let the last remaining super admin be removed from here —
        // that would leave no one able to reach this panel again.
        const isLastSuper = isSuper && superCount <= 1;
        tr.innerHTML = `
          <td style="font-weight:600;color:#495057;">${index + 1}</td>
          <td><code>${account.hash}</code></td>
          <td>${isSuper ? "👑 Super Admin" : "Admin"}</td>
          <td>${
            isLastSuper
              ? `<span style="color:#999;">Last Super Admin</span>`
              : `<button class="delete-btn delete-admin-pass-btn" data-hash="${account.hash}">🗑️ Remove</button>`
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
    const role = newAdminPassRole.value === "super" ? "super" : "admin";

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

    chrome.storage.local.get(["adminAccounts"], (data) => {
      const list = data.adminAccounts || [];

      if (list.some((a) => a.hash === newHash)) {
        adminPassMsg.style.color = "#ff8800";
        adminPassMsg.textContent = "⚠️ This password is already registered.";
        return;
      }

      list.push({ hash: newHash, role });
      chrome.storage.local.set({ adminAccounts: list }, () => {
        newAdminPassInput.value = "";
        newAdminPassRole.value = "admin";
        adminPassMsg.style.color = "#28a745";
        adminPassMsg.textContent =
          `✅ ${role === "super" ? "Super admin" : "Admin"} password added for this device. Export it below and commit it so other devices accept it too.`;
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
    chrome.storage.local.get(["adminAccounts"], (data) => {
      const list = data.adminAccounts || [];
      const target = list.find((a) => a.hash === hashToRemove);

      if (!target) return;

      if (target.role === "super" && countSuperAdmins(list) <= 1) {
        adminPassMsg.style.color = "#dc3545";
        adminPassMsg.textContent = "❌ Can't remove the last Super Admin — that would lock everyone out of this panel.";
        return;
      }

      if (!confirm("Are you sure you want to remove this admin password?")) {
        return;
      }

      const updated = list.filter((a) => a.hash !== hashToRemove);

      chrome.storage.local.set({ adminAccounts: updated }, () => {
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
        adminAccounts: ADMIN_ACCOUNTS,
        adminAccountsVersion: ADMIN_ACCOUNTS_VERSION,
      },
      () => {
        adminPassMsg.style.color = "#28a745";
        adminPassMsg.textContent = "✅ Reverted to the admin account list baked into admin.js.";
        loadAdminPasswords();
        setTimeout(() => (adminPassMsg.textContent = ""), 5000);
      }
    );
  };

  exportAdminPassBtn.onclick = () => {
    chrome.storage.local.get(["adminAccounts"], (data) => {
      const list = data.adminAccounts || [];

      if (list.length === 0) {
        adminPassExportOutput.value = "// No admin passwords to export";
        return;
      }

      const timestamp = new Date().toISOString().split("T")[0];

      const codeSnippet = `// ============================================================================
// COPY THIS INTO js/admin.js, REPLACING ADMIN_ACCOUNTS
// Last updated: ${timestamp}
// Total admin accounts: ${list.length}
// ============================================================================

const ADMIN_ACCOUNTS = [
${list.map((a) => `  { hash: "${a.hash}", role: "${a.role}" },`).join("\n")}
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