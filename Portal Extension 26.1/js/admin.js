// ============================================================================
// ADMIN PANEL LOGIC
// The fingerprint allowlist lives in Supabase (see supabase/setup.sql).
// Admins sign in with their Supabase account; the database itself checks
// they are listed in public.admins before accepting a change, so nothing in
// this file can grant access on its own.
// Every extension downloads the list (background.js), so changes reach all
// users without editing code or pushing to git.
// ============================================================================

const AUTH_URL = `${SUPABASE_URL}/auth/v1`;
const REST_URL = `${SUPABASE_URL}/rest/v1`;
const SESSION_KEY = "adminSession"; // sessionStorage: cleared when the browser closes

// Accounts from the old password-hash login are no longer used.
chrome.storage.local.remove(["adminAccounts", "adminAccountsVersion"]);

// ================================
// 🔹 Supabase Auth
// ================================
function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY)) || null;
  } catch {
    return null;
  }
}

function saveSession(data) {
  const session = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
    userId: data.user?.id,
    email: data.user?.email,
  };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
}

async function authRequest(grantType, body) {
  const response = await fetch(`${AUTH_URL}/token?grant_type=${grantType}`, {
    method: "POST",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error_description || data.msg || data.message || `Sign-in failed (HTTP ${response.status})`);
  }
  return saveSession(data);
}

function signIn(email, password) {
  return authRequest("password", { email, password });
}

// Returns a valid access token, refreshing it when it is about to expire.
async function getAccessToken() {
  let session = loadSession();
  if (!session) throw new Error("Not signed in.");
  if (Date.now() > session.expiresAt - 60 * 1000) {
    session = await authRequest("refresh_token", { refresh_token: session.refreshToken });
  }
  return session.accessToken;
}

async function signOut() {
  const session = loadSession();
  clearSession();
  if (!session) return;
  try {
    await fetch(`${AUTH_URL}/logout`, {
      method: "POST",
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session.accessToken}` },
    });
  } catch {
    // Signing out locally is enough; the token expires on its own.
  }
}

// ================================
// 🔹 Database (PostgREST) requests as the signed-in admin
// ================================
async function api(path, { method = "GET", body, prefer } = {}) {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${await getAccessToken()}`,
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;

  const response = await fetch(`${REST_URL}/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const err = new Error(data?.message || `Request failed (HTTP ${response.status})`);
    err.status = response.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

async function isAdmin(userId) {
  const rows = await api(`admins?select=user_id&user_id=eq.${encodeURIComponent(userId)}`);
  return Array.isArray(rows) && rows.length > 0;
}

// Tell this computer's extension to download the new list right away.
function syncThisDevice() {
  chrome.runtime.sendMessage({ action: "syncFingerprints" }, () => void chrome.runtime.lastError);
}

// ================================
// 🔹 Page
// ================================
document.addEventListener("DOMContentLoaded", () => {
  const loginSection = document.getElementById("login-section");
  const mgmtSection = document.getElementById("management-section");
  const loginForm = document.getElementById("admin-login-form");
  const emailInput = document.getElementById("admin-email");
  const passInput = document.getElementById("admin-pass");
  const loginBtn = document.getElementById("login-btn");
  const loginError = document.getElementById("login-error");
  const logoutBtn = document.getElementById("logout-btn");
  const emailLabel = document.getElementById("admin-email-label");

  const newFpInput = document.getElementById("new-fingerprint");
  const newLabelInput = document.getElementById("new-label");
  const addBtn = document.getElementById("add-btn");
  const actionMsg = document.getElementById("action-msg");
  const fpListBody = document.getElementById("fingerprint-list");
  const listCount = document.getElementById("list-count");
  const refreshBtn = document.getElementById("refresh-btn");

  let msgTimer = null;
  function showAction(text, color, keep = false) {
    clearTimeout(msgTimer);
    actionMsg.style.color = color;
    actionMsg.textContent = text;
    if (!keep) msgTimer = setTimeout(() => (actionMsg.textContent = ""), 6000);
  }

  function showLogin(message = "") {
    loginSection.classList.remove("hidden");
    mgmtSection.classList.add("hidden");
    loginError.textContent = message;
  }

  // Any request that fails because the session ended sends the admin back
  // to the login form.
  function handleApiError(err, prefix) {
    if (err.status === 401 || /not signed in|refresh token/i.test(err.message)) {
      clearSession();
      showLogin("❌ Your session ended. Please log in again.");
      return;
    }
    showAction(`❌ ${prefix}: ${err.message}`, "#dc3545", true);
  }

  async function showDashboard() {
    const session = loadSession();
    emailLabel.textContent = session?.email || "";
    loginSection.classList.add("hidden");
    mgmtSection.classList.remove("hidden");
    await loadFingerprints();
  }

  // Already signed in during this browser session?
  if (loadSession()) {
    showDashboard();
  }

  // ================================
  // 🔹 Login / Logout
  // ================================
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = emailInput.value.trim();
    const password = passInput.value;
    if (!email || !password) {
      loginError.textContent = "❌ Please enter your email and password";
      return;
    }

    loginBtn.disabled = true;
    loginError.textContent = "";
    try {
      const session = await signIn(email, password);
      if (!(await isAdmin(session.userId))) {
        await signOut();
        loginError.textContent = "❌ This account is not an admin.";
        return;
      }
      passInput.value = "";
      await showDashboard();
    } catch (err) {
      clearSession();
      loginError.textContent = `❌ ${err.message}`;
      passInput.value = "";
      passInput.focus();
    } finally {
      loginBtn.disabled = false;
    }
  });

  logoutBtn.addEventListener("click", async () => {
    await signOut();
    fpListBody.textContent = "";
    showLogin();
  });

  // ================================
  // 🔹 Load and Render Fingerprints
  // ================================
  function cell(tr, content) {
    const td = document.createElement("td");
    if (content instanceof Node) td.appendChild(content);
    else td.textContent = content;
    tr.appendChild(td);
    return td;
  }

  function renderMessageRow(text) {
    fpListBody.textContent = "";
    const tr = document.createElement("tr");
    const td = cell(tr, text);
    td.colSpan = 5;
    td.style.cssText = "text-align:center;color:#999;";
    fpListBody.appendChild(tr);
  }

  async function loadFingerprints() {
    renderMessageRow("Loading…");
    let rows;
    try {
      rows = await api("allowed_fingerprints?select=fingerprint,label,added_at&order=added_at.desc");
    } catch (err) {
      renderMessageRow("Could not load the list.");
      handleApiError(err, "Could not load the list");
      return;
    }

    listCount.textContent = `${rows.length} fingerprint${rows.length === 1 ? "" : "s"}`;
    if (rows.length === 0) {
      renderMessageRow("No fingerprints registered yet.");
      return;
    }

    fpListBody.textContent = "";
    rows.forEach((row, index) => {
      const tr = document.createElement("tr");
      const num = cell(tr, String(index + 1));
      num.style.cssText = "font-weight:600;color:#495057;";

      const code = document.createElement("code");
      code.textContent = row.fingerprint;
      cell(tr, code);
      cell(tr, row.label || "");
      cell(tr, row.added_at ? new Date(row.added_at).toLocaleDateString() : "");

      const btn = document.createElement("button");
      btn.className = "delete-btn";
      btn.textContent = "🗑️ Remove";
      btn.addEventListener("click", () => removeFingerprint(row.fingerprint));
      cell(tr, btn);

      fpListBody.appendChild(tr);
    });
  }

  refreshBtn.addEventListener("click", loadFingerprints);

  // ================================
  // 🔹 Add New Fingerprint
  // ================================
  addBtn.addEventListener("click", async () => {
    const newFp = newFpInput.value.trim().toLowerCase();
    const label = newLabelInput.value.trim();

    if (!newFp) {
      showAction("❌ Please enter a fingerprint.", "#dc3545");
      return;
    }
    if (!/^[a-f0-9]{64}$/.test(newFp)) {
      showAction("❌ Invalid format. Must be a 64-character SHA-256 hash (lowercase hex).", "#dc3545");
      return;
    }

    addBtn.disabled = true;
    try {
      await api("allowed_fingerprints", {
        method: "POST",
        body: { fingerprint: newFp, label: label || null },
        prefer: "return=minimal",
      });
      newFpInput.value = "";
      newLabelInput.value = "";
      showAction("✅ Fingerprint added. Every user's extension picks it up within about 5 minutes.", "#28a745");
      syncThisDevice();
      await loadFingerprints();
    } catch (err) {
      if (err.code === "23505") {
        showAction("⚠️ This fingerprint already exists in the list.", "#ff8800");
      } else if (err.code === "42501") {
        showAction("❌ The database refused the change: this account is not an admin.", "#dc3545", true);
      } else {
        handleApiError(err, "Could not add the fingerprint");
      }
    } finally {
      addBtn.disabled = false;
    }
  });

  // Allow Enter key in the inputs
  [newFpInput, newLabelInput].forEach((input) =>
    input.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addBtn.click();
      }
    }),
  );

  // ================================
  // 🔹 Remove Fingerprint
  // ================================
  async function removeFingerprint(fpToRemove) {
    const shortFp = fpToRemove.substring(0, 16) + "...";
    if (!confirm(`Are you sure you want to remove this fingerprint?\n\n${shortFp}`)) {
      return;
    }

    try {
      const deleted = await api(`allowed_fingerprints?fingerprint=eq.${encodeURIComponent(fpToRemove)}`, {
        method: "DELETE",
        prefer: "return=representation",
      });
      if (!Array.isArray(deleted) || deleted.length === 0) {
        showAction("❌ Nothing was removed: it was already gone, or this account is not an admin.", "#dc3545", true);
      } else {
        showAction("🗑️ Fingerprint removed. That user loses access within about 5 minutes.", "#28a745");
        syncThisDevice();
      }
      await loadFingerprints();
    } catch (err) {
      handleApiError(err, "Could not remove the fingerprint");
    }
  }
});
