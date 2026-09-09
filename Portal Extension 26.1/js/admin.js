// ============================================================================
// ADMIN PANEL LOGIC
// ============================================================================

// 🔐 Change this to your secure admin password hash
// Default password: "admin123" (CHANGE THIS!)
const ADMIN_PASSWORD_HASH = "240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9";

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

    if (inputHash === ADMIN_PASSWORD_HASH) {
      sessionStorage.setItem("isAdminAuthenticated", "true");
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
    loginSection.classList.remove("hidden");
    mgmtSection.classList.add("hidden");
    exportOutput.value = "";
    copyExportBtn.classList.add("hidden");
  });

  // ================================
  // 🔹 Show Dashboard
  // ================================
  function showDashboard() {
    loginSection.classList.add("hidden");
    mgmtSection.classList.remove("hidden");
    loadFingerprints();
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
});