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
    await loadTaskTypes();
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

  // ================================
  // 🔹 Task Types & Colours
  // The task-type catalogue lives in Supabase (table task_types). Admins add,
  // recolour, hide or remove categories here; every extension downloads the
  // list (background.js) so changes reach all users without touching code.
  // ================================
  const ttLabel = document.getElementById("tt-label");
  const ttShort = document.getElementById("tt-short");
  const ttColor = document.getElementById("tt-color");
  const ttPortalIds = document.getElementById("tt-portal-ids");
  const ttSgpIds = document.getElementById("tt-sgp-ids");
  const ttIcon = document.getElementById("tt-icon");
  const ttAddBtn = document.getElementById("tt-add-btn");
  const ttActionMsg = document.getElementById("tt-action-msg");
  const ttListBody = document.getElementById("tasktype-list");
  const ttListCount = document.getElementById("tt-list-count");
  const ttRefreshBtn = document.getElementById("tt-refresh-btn");

  let ttMsgTimer = null;
  let taskTypesCache = [];

  function showTtAction(text, color, keep = false) {
    clearTimeout(ttMsgTimer);
    ttActionMsg.style.color = color;
    ttActionMsg.textContent = text;
    if (!keep) ttMsgTimer = setTimeout(() => (ttActionMsg.textContent = ""), 6000);
  }

  // Tell this computer's extension to download the new catalogue right away.
  function syncTaskTypesDevice() {
    chrome.runtime.sendMessage({ action: "syncTaskTypes" }, () => void chrome.runtime.lastError);
  }

  // "84, 85 90" -> [84, 85, 90]; keeps whole numbers only, de-duplicated.
  function parseIdList(text) {
    return [
      ...new Set(
        (text || "")
          .split(/[^0-9]+/)
          .map((s) => parseInt(s, 10))
          .filter((n) => Number.isInteger(n) && n >= 0),
      ),
    ];
  }

  // Build a stable key from the name, unique against the ones already used.
  function slugify(label, taken) {
    let base = (label || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40);
    if (!base) base = "task";
    let key = base;
    let n = 2;
    while (taken.has(key)) key = `${base}_${n++}`.slice(0, 40);
    return key;
  }

  function ttMessageRow(text) {
    ttListBody.textContent = "";
    const tr = document.createElement("tr");
    const td = cell(tr, text);
    td.colSpan = 8;
    td.style.cssText = "text-align:center;color:#999;";
    ttListBody.appendChild(tr);
  }

  async function loadTaskTypes() {
    if (!ttListBody) return;
    ttMessageRow("Loading…");
    let rows;
    try {
      rows = await api(
        "task_types?select=key,label,short_name,icon,default_color,portal_ids,sgp_ids,sort_order,active&order=sort_order.asc",
      );
    } catch (err) {
      ttMessageRow("Could not load task types.");
      handleApiError(err, "Could not load task types");
      return;
    }

    taskTypesCache = Array.isArray(rows) ? rows : [];
    ttListCount.textContent = `${taskTypesCache.length} task type${taskTypesCache.length === 1 ? "" : "s"}`;
    if (!taskTypesCache.length) {
      ttMessageRow("No task types yet.");
      return;
    }

    ttListBody.textContent = "";
    taskTypesCache.forEach((row, index) => {
      const tr = document.createElement("tr");

      const num = cell(tr, String(index + 1));
      num.style.cssText = "font-weight:600;color:#495057;";

      const colorInput = document.createElement("input");
      colorInput.type = "color";
      colorInput.value = /^#[0-9a-fA-F]{6}$/.test(row.default_color || "")
        ? row.default_color
        : "#cccccc";
      colorInput.title = "Change default colour";
      colorInput.addEventListener("change", () =>
        updateTaskType(row.key, { default_color: colorInput.value }, "Default colour updated."),
      );
      cell(tr, colorInput);

      cell(tr, row.label || "");

      const shortCode = document.createElement("code");
      shortCode.textContent = row.short_name || "";
      cell(tr, shortCode);

      cell(tr, Array.isArray(row.portal_ids) ? row.portal_ids.join(", ") : "");
      cell(tr, Array.isArray(row.sgp_ids) ? row.sgp_ids.join(", ") : "");

      const activeInput = document.createElement("input");
      activeInput.type = "checkbox";
      activeInput.checked = row.active !== false;
      activeInput.title = "Show this category to users";
      activeInput.addEventListener("change", () =>
        updateTaskType(
          row.key,
          { active: activeInput.checked },
          activeInput.checked ? "Shown to users." : "Hidden from users.",
        ),
      );
      cell(tr, activeInput);

      const btn = document.createElement("button");
      btn.className = "delete-btn";
      btn.textContent = "🗑️ Remove";
      btn.addEventListener("click", () => removeTaskType(row.key, row.label));
      cell(tr, btn);

      ttListBody.appendChild(tr);
    });
  }

  async function updateTaskType(key, patch, okMsg) {
    try {
      await api(`task_types?key=eq.${encodeURIComponent(key)}`, {
        method: "PATCH",
        body: patch,
        prefer: "return=minimal",
      });
      showTtAction(`✅ ${okMsg || "Saved."} Users update within about 5 minutes.`, "#28a745");
      syncTaskTypesDevice();
    } catch (err) {
      if (err.code === "42501") {
        showTtAction("❌ The database refused the change: this account is not an admin.", "#dc3545", true);
      } else {
        handleApiError(err, "Could not update the task type");
      }
    }
    await loadTaskTypes();
  }

  async function removeTaskType(key, label) {
    if (
      !confirm(
        `Remove this task type?\n\n${label || key}\n\nUsers will stop seeing it in their colour picker.`,
      )
    ) {
      return;
    }
    try {
      const deleted = await api(`task_types?key=eq.${encodeURIComponent(key)}`, {
        method: "DELETE",
        prefer: "return=representation",
      });
      if (!Array.isArray(deleted) || deleted.length === 0) {
        showTtAction("❌ Nothing was removed: it was already gone, or this account is not an admin.", "#dc3545", true);
      } else {
        showTtAction("🗑️ Task type removed. Users update within about 5 minutes.", "#28a745");
        syncTaskTypesDevice();
      }
      await loadTaskTypes();
    } catch (err) {
      handleApiError(err, "Could not remove the task type");
    }
  }

  async function addTaskType() {
    const label = ttLabel.value.trim();
    const short = ttShort.value.trim();
    const color = ttColor.value;
    const portalIds = parseIdList(ttPortalIds.value);
    const sgpIds = parseIdList(ttSgpIds.value);
    const icon = ttIcon.value.trim() || "fa-tag";

    if (!label) {
      showTtAction("❌ Please enter a task name.", "#dc3545");
      return;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
      showTtAction("❌ Please pick a valid colour.", "#dc3545");
      return;
    }

    const taken = new Set(taskTypesCache.map((x) => x.key));
    const key = slugify(label, taken);
    const sortOrder =
      taskTypesCache.reduce((max, x) => Math.max(max, x.sort_order || 0), 0) + 1;

    ttAddBtn.disabled = true;
    try {
      await api("task_types", {
        method: "POST",
        body: {
          key,
          label,
          short_name: short || label.slice(0, 24),
          icon,
          default_color: color,
          portal_ids: portalIds,
          sgp_ids: sgpIds,
          sort_order: sortOrder,
        },
        prefer: "return=minimal",
      });
      ttLabel.value = "";
      ttShort.value = "";
      ttPortalIds.value = "";
      ttSgpIds.value = "";
      ttIcon.value = "";
      ttColor.value = "#cccccc";
      const idNote =
        portalIds.length || sgpIds.length ? "" : " Add portal IDs later so it paints tiles.";
      showTtAction(`✅ Task type added.${idNote} Users update within about 5 minutes.`, "#28a745");
      syncTaskTypesDevice();
      await loadTaskTypes();
    } catch (err) {
      if (err.code === "23505") {
        showTtAction("⚠️ A task type with that name already exists.", "#ff8800");
      } else if (err.code === "42501") {
        showTtAction("❌ The database refused the change: this account is not an admin.", "#dc3545", true);
      } else if (err.code === "23514") {
        showTtAction("❌ The database rejected a value (check the name and colour).", "#dc3545", true);
      } else {
        handleApiError(err, "Could not add the task type");
      }
    } finally {
      ttAddBtn.disabled = false;
    }
  }

  if (ttAddBtn) ttAddBtn.addEventListener("click", addTaskType);
  if (ttRefreshBtn) ttRefreshBtn.addEventListener("click", loadTaskTypes);
  [ttLabel, ttShort, ttPortalIds, ttSgpIds, ttIcon].forEach((input) => {
    if (!input) return;
    input.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        ttAddBtn.click();
      }
    });
  });

});
