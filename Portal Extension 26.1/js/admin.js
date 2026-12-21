// ============================================================================
// ADMIN PANEL LOGIC
// Admins sign in with their Supabase account (see supabase/setup.sql). The
// database checks they are listed in public.admins before accepting any change,
// so nothing in this file can grant access on its own. Every extension
// downloads the fingerprint allowlist and the task-type catalogue
// (background.js), so changes reach all users without editing code.
// ============================================================================

const AUTH_URL = `${SUPABASE_URL}/auth/v1`;
const REST_URL = `${SUPABASE_URL}/rest/v1`;
const SESSION_KEY = "adminSession";

// Accounts from the old password-hash login are no longer used.
chrome.storage.local.remove(["adminAccounts", "adminAccountsVersion"]);

// ============================================================================
// Supabase Auth (with "Remember me")
// A remembered session is kept in localStorage (survives closing the browser);
// otherwise it lives in sessionStorage and is cleared when the browser closes.
// ============================================================================
function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
}

function saveSession(data, remember) {
  const prev = loadSession();
  const rememberFlag = remember === undefined ? prev?.remember ?? false : !!remember;
  const session = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
    userId: data.user?.id,
    email: data.user?.email,
    remember: rememberFlag,
  };
  clearSession();
  (rememberFlag ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

async function authRequest(grantType, body, remember) {
  const response = await fetch(`${AUTH_URL}/token?grant_type=${grantType}`, {
    method: "POST",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error_description || data.msg || data.message || `Sign-in failed (HTTP ${response.status})`);
  }
  return saveSession(data, remember);
}

function signIn(email, password, remember) {
  return authRequest("password", { email, password }, remember);
}

// Create a new Supabase Auth user through the public sign-up endpoint. This does
// NOT change the current admin session (we keep our own session in storage).
async function signUpUser(email, password) {
  const response = await fetch(`${AUTH_URL}/signup`, {
    method: "POST",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error_description || data.msg || data.message || `Could not create the account (HTTP ${response.status})`);
  }
  const id = data.id || data.user?.id;
  const confirmed = !!(
    data.access_token ||
    data.email_confirmed_at ||
    data.confirmed_at ||
    data.user?.email_confirmed_at ||
    data.user?.confirmed_at
  );
  return { id, confirmed };
}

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

// Send a password-reset email via Supabase Auth. The public endpoint responds
// 200 even for an unknown address (so it can't be used to probe which emails
// exist). The emailed link sends the user to html/reset.html, where they
// choose a new password; that page must be listed under Authentication > URL
// Configuration > Redirect URLs, or Supabase falls back to its Site URL. As a
// fallback the panel also takes a pasted link (or code) (redeemResetCode).
async function sendPasswordRecovery(email) {
  const redirectTo = chrome.runtime.getURL("html/reset.html");
  const response = await fetch(`${AUTH_URL}/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const why = data.error_description || data.msg || data.message || "";
    if (/only request this after/i.test(why)) {
      throw new Error(`${why.replace(/\.$/, "")}. A reset email was just sent; check your inbox first.`);
    }
    if (response.status === 429 || /rate limit/i.test(why)) {
      throw new Error(
        "Too many reset emails were sent recently. Supabase's built-in email sender only allows a few per hour, so wait a while (up to an hour) and try again. If a reset email already arrived, you can still use its link.",
      );
    }
    throw new Error(why || `Could not send the reset email (HTTP ${response.status}).`);
  }
}

// Reads a pasted reset link. Accepts:
//  - the emailed link: .../auth/v1/verify?token=<hash>&type=recovery&...
//  - the page it lands on after being opened: ...#access_token=...&type=recovery
//  - an error landing page: ...#error=...&error_description=...
function parseResetLink(text) {
  const raw = String(text || "").trim();
  if (!raw) throw new Error("Paste the reset link.");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("That doesn't look like a link. Copy the whole link and try again.");
  }
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  if (hash.get("error") || hash.get("error_description")) {
    const why = (hash.get("error_description") || hash.get("error")).replace(/\+/g, " ");
    throw new Error(`${why}. Send a new reset link and try again.`);
  }
  if (hash.get("access_token")) {
    if (hash.get("type") && hash.get("type") !== "recovery") {
      throw new Error("That isn't a password reset link.");
    }
    return { accessToken: hash.get("access_token") };
  }
  const token = url.searchParams.get("token");
  if (token) {
    const type = url.searchParams.get("type");
    if (type && type !== "recovery") throw new Error("That isn't a password reset link.");
    return { tokenHash: token };
  }
  throw new Error("That link has no reset code in it. Copy the whole link from the email.");
}

// Turns the email's code (needs {{ .Token }} in the Reset Password email
// template) or a pasted reset link into a short-lived session.
async function redeemResetCode(text, email) {
  const raw = String(text || "").trim();
  const code = raw.replace(/\s+/g, "");
  let body;
  if (/^\d{6,10}$/.test(code)) {
    if (!email) throw new Error("Enter your email.");
    body = { type: "recovery", email, token: code };
  } else if (/^\d+$/.test(code)) {
    throw new Error("The code is 6 or more digits. Check the email and try again.");
  } else {
    const parsed = parseResetLink(raw);
    if (parsed.accessToken) return parsed.accessToken;
    body = { type: "recovery", token_hash: parsed.tokenHash };
  }
  const response = await fetch(`${AUTH_URL}/verify`, {
    method: "POST",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    const why = data.error_description || data.msg || data.message || `HTTP ${response.status}`;
    throw new Error(
      /expired|invalid/i.test(why)
        ? (body.token
          ? "That code is wrong, expired or already used. Check it, or send a new one."
          : "This reset link has expired or was already used. Send a new one and try again.")
        : `Couldn't use the reset code: ${why}`,
    );
  }
  return data.access_token;
}

// Sets a new password with the session from a reset link, then ends that
// session; the user signs in normally afterwards. Returns the account email.
async function resetPasswordWithCode(codeText, email, newPassword) {
  const token = await redeemResetCode(codeText, email);
  const response = await fetch(`${AUTH_URL}/user`, {
    method: "PUT",
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password: newPassword }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error_description || data.msg || data.message || `Couldn't set the new password (HTTP ${response.status}).`);
  }
  try {
    await fetch(`${AUTH_URL}/logout?scope=local`, {
      method: "POST",
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
    });
  } catch {
    // The short-lived session expires on its own.
  }
  return data.email || data.user?.email || "";
}

// Change the signed-in user's password. Needs a valid session; Supabase keeps
// the current session valid and revokes the user's other sessions.
async function changePassword(newPassword) {
  const token = await getAccessToken();
  const response = await fetch(`${AUTH_URL}/user`, {
    method: "PUT",
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password: newPassword }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error_description || data.msg || data.message || `Could not change the password (HTTP ${response.status}).`);
  }
  return data;
}

// ============================================================================
// Database (PostgREST) requests as the signed-in admin
// ============================================================================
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

// Returns the signed-in user's admin role ("superadmin" | "admin") or null if
// they are not an admin at all. The admins table's "see your own row" policy
// lets a signed-in user read their own role.
async function getAdminRole(userId) {
  const rows = await api(`admins?select=role&user_id=eq.${encodeURIComponent(userId)}`);
  return Array.isArray(rows) && rows.length ? (rows[0].role || "admin") : null;
}

// Fingerprints and license keys are checked on the server (check_device);
// asking this browser's extension to check now shows a change here at once.
function syncFingerprintsDevice() {
  chrome.runtime.sendMessage({ action: "checkLicense" }, () => void chrome.runtime.lastError);
}
function syncTaskTypesDevice() {
  chrome.runtime.sendMessage({ action: "syncTaskTypes" }, () => void chrome.runtime.lastError);
}
function syncCodeGroupsDevice() {
  chrome.runtime.sendMessage({ action: "syncCodeGroups" }, () => void chrome.runtime.lastError);
}
function syncNoteTemplatesDevice() {
  chrome.runtime.sendMessage({ action: "syncNoteTemplates" }, () => void chrome.runtime.lastError);
}
function syncDefaultSettingsDevice() {
  chrome.runtime.sendMessage({ action: "syncDefaultSettings" }, () => void chrome.runtime.lastError);
}
function syncLicenseKeysDevice() {
  chrome.runtime.sendMessage({ action: "checkLicense" }, () => void chrome.runtime.lastError);
}

// SHA-256 hex of a string. Used to hash a license key before storing it, so the
// plaintext never leaves the browser. Must match js/setup.js, which hashes the
// key after trim().toUpperCase().
async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ============================================================================
// Small DOM helpers
// ============================================================================
function cell(tr, content, className) {
  const td = document.createElement("td");
  if (className) td.className = className;
  if (content instanceof Node) td.appendChild(content);
  else td.textContent = content;
  tr.appendChild(td);
  return td;
}

function makeActionMsg(el) {
  let timer = null;
  return function show(text, type = "success", keep = false) {
    const colors = { success: "#16a34a", error: "#dc2626", warn: "#d97706", info: "#6b7280" };
    clearTimeout(timer);
    el.style.color = colors[type] || colors.info;
    el.textContent = text;
    if (!keep) timer = setTimeout(() => (el.textContent = ""), 6000);
  };
}

function emptyRow(tbody, text, cols) {
  tbody.textContent = "";
  const tr = document.createElement("tr");
  tr.className = "empty-row";
  const td = cell(tr, text);
  td.colSpan = cols;
  tbody.appendChild(tr);
}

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

// Vulnerability IDs are alphanumeric (e.g. "10512" or "D90001"), so keep them
// as trimmed strings. Split on commas / whitespace / new lines, drop blanks,
// and remove duplicates while keeping the original order.
function parseCodeList(text) {
  const seen = new Set();
  const out = [];
  (text || "").split(/[\s,]+/).forEach((tok) => {
    const t = tok.trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  });
  return out;
}

// ============================================================================
// Page
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  // --- Login elements ---
  const loginSection = document.getElementById("login-section");
  const appSection = document.getElementById("app-section");
  const loginForm = document.getElementById("admin-login-form");
  const emailInput = document.getElementById("admin-email");
  const passInput = document.getElementById("admin-pass");
  const rememberInput = document.getElementById("remember-me");
  const loginBtn = document.getElementById("login-btn");
  const loginError = document.getElementById("login-error");
  const logoutBtn = document.getElementById("logout-btn");
  const emailLabel = document.getElementById("admin-email-label");

  // Forgot-password (recovery) + change-password elements
  const forgotLink = document.getElementById("forgot-link");
  const recoverForm = document.getElementById("recover-form");
  const recoverEmail = document.getElementById("recover-email");
  const recoverBtn = document.getElementById("recover-btn");
  const recoverBack = document.getElementById("recover-back");
  const recoverMsg = document.getElementById("recover-msg");
  const haveLink = document.getElementById("have-link");
  const resetForm = document.getElementById("reset-form");
  const resetSent = document.getElementById("reset-sent");
  const resetLink = document.getElementById("reset-link");
  const resetEmail = document.getElementById("reset-email");
  const resetPass = document.getElementById("reset-pass");
  const resetPass2 = document.getElementById("reset-pass2");
  const resetBtn = document.getElementById("reset-btn");
  const resetBack = document.getElementById("reset-back");
  const resetMsg = document.getElementById("reset-msg");
  const changePwBtn = document.getElementById("change-pw-btn");
  const cpwModal = document.getElementById("change-pw-modal");
  const cpwCurrent = document.getElementById("cpw-current");
  const cpwNew = document.getElementById("cpw-new");
  const cpwConfirm = document.getElementById("cpw-confirm");
  const cpwMsg = document.getElementById("cpw-msg");
  const cpwSave = document.getElementById("cpw-save");
  const cpwCancel = document.getElementById("cpw-cancel");

  // Role of the signed-in user: "superadmin" or "admin". Superadmin-only
  // controls are hidden with the .is-superadmin class on #app-section (CSS) and
  // guarded again server-side by RLS, so hiding them is convenience, not the
  // security boundary.
  let currentRole = "admin";
  const isSuperadmin = () => currentRole === "superadmin";

  function applyRoleUi() {
    appSection.classList.toggle("is-superadmin", isSuperadmin());
    const superOpt = adminNewRole
      ? [...adminNewRole.options].find((o) => o.value === "superadmin")
      : null;
    if (superOpt) {
      superOpt.hidden = !isSuperadmin();
      superOpt.disabled = !isSuperadmin();
      if (!isSuperadmin()) adminNewRole.value = "admin";
    }
    if (licRoleNote) {
      licRoleNote.textContent = isSuperadmin()
        ? ""
        : "You can view the list; only a superadmin can add, edit or remove keys.";
    }
  }

  function showLogin(message = "") {
    appSection.classList.add("hidden");
    loginSection.classList.remove("hidden");
    if (recoverForm) recoverForm.classList.add("hidden");
    if (resetForm) resetForm.classList.add("hidden");
    if (loginForm) loginForm.classList.remove("hidden");
    loginError.classList.remove("ok");
    loginError.textContent = message;
  }

  function handleApiError(err, prefix, show) {
    if (err.status === 401 || /not signed in|refresh token/i.test(err.message)) {
      clearSession();
      showLogin("Your session ended. Please sign in again.");
      return;
    }
    (show || (() => {}))(`${prefix}: ${err.message}`, "error", true);
  }

  async function showDashboard() {
    const session = loadSession();
    emailLabel.textContent = session?.email || "";
    loginSection.classList.add("hidden");
    appSection.classList.remove("hidden");
    try {
      currentRole = (session && (await getAdminRole(session.userId))) || "admin";
    } catch {
      currentRole = "admin";
    }
    applyRoleUi();
    await loadFingerprints();
    await loadTaskTypes();
    await loadCodeGroups();
    adminsLoaded = false;   // these load lazily when their tab is opened
    licensesLoaded = false;
    notesLoaded = false;
    defaultsLoaded = false;
    sitesLoaded = false;
  }


  // --- Login / Logout ---
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.classList.remove("ok");
    const email = emailInput.value.trim();
    const password = passInput.value;
    if (!email || !password) {
      loginError.textContent = "Please enter your email and password.";
      return;
    }
    loginBtn.disabled = true;
    loginError.textContent = "";
    try {
      const session = await signIn(email, password, rememberInput.checked);
      const role = await getAdminRole(session.userId);
      if (!role) {
        await signOut();
        loginError.textContent = "This account is not an admin.";
        return;
      }
      currentRole = role;
      passInput.value = "";
      await showDashboard();
    } catch (err) {
      clearSession();
      loginError.textContent = err.message;
      passInput.value = "";
      passInput.focus();
    } finally {
      loginBtn.disabled = false;
    }
  });

  logoutBtn.addEventListener("click", async () => {
    await signOut();
    showLogin();
  });

  // --- Forgot password (send recovery email) ---
  function showRecoverForm(show) {
    loginForm.classList.toggle("hidden", show);
    recoverForm.classList.toggle("hidden", !show);
    if (resetForm) resetForm.classList.add("hidden");
    recoverMsg.textContent = "";
    recoverMsg.classList.remove("ok");
    if (show) { recoverEmail.value = emailInput.value.trim(); recoverEmail.focus(); }
  }
  if (forgotLink) forgotLink.addEventListener("click", () => showRecoverForm(true));
  if (recoverBack) recoverBack.addEventListener("click", () => showRecoverForm(false));
  if (recoverForm) {
    recoverForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = recoverEmail.value.trim();
      recoverMsg.classList.remove("ok");
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        recoverMsg.textContent = "Please enter a valid email.";
        return;
      }
      recoverBtn.disabled = true;
      try {
        await sendPasswordRecovery(email);
        showResetForm(`If an account exists for ${email}, a reset email is on its way.`, email);
      } catch (err) {
        recoverMsg.textContent = err.message;
      } finally {
        recoverBtn.disabled = false;
      }
    });
  }

  // --- Set a new password from a pasted reset link ---
  function showResetForm(sentNote, email) {
    if (!resetForm) return;
    resetEmail.value = email || recoverEmail.value.trim() || emailInput.value.trim();
    loginForm.classList.add("hidden");
    recoverForm.classList.add("hidden");
    resetForm.classList.remove("hidden");
    resetSent.textContent = sentNote || "";
    resetSent.classList.toggle("hidden", !sentNote);
    resetMsg.textContent = "";
    resetMsg.classList.remove("ok");
    (resetEmail.value ? resetLink : resetEmail).focus();
  }
  if (haveLink) haveLink.addEventListener("click", () => showResetForm(""));
  if (resetBack) resetBack.addEventListener("click", () => {
    resetForm.classList.add("hidden");
    showRecoverForm(false);
  });
  if (resetForm) {
    resetForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      resetMsg.classList.remove("ok");
      const np = resetPass.value;
      if (np.length < 8) { resetMsg.textContent = "New password must be at least 8 characters."; return; }
      if (np !== resetPass2.value) { resetMsg.textContent = "The two passwords don't match."; return; }
      resetBtn.disabled = true;
      resetMsg.textContent = "Setting your new password…";
      try {
        const email = (await resetPasswordWithCode(resetLink.value, resetEmail.value.trim(), np)) || resetEmail.value.trim();
        resetForm.reset();
        resetForm.classList.add("hidden");
        showRecoverForm(false);
        if (email) emailInput.value = email;
        loginError.textContent = "Password changed. Sign in with your new password.";
        loginError.classList.add("ok");
        document.getElementById("admin-pass").focus();
      } catch (err) {
        resetMsg.textContent = err.message;
      } finally {
        resetBtn.disabled = false;
      }
    });
  }

  // --- Change password (while signed in) ---
  function openChangePw(open) {
    if (!cpwModal) return;
    cpwModal.classList.toggle("hidden", !open);
    cpwMsg.textContent = "";
    cpwMsg.classList.remove("ok");
    if (open) {
      if (window.PasswordToggle) PasswordToggle.hideAll(cpwModal);
      cpwCurrent.value = ""; cpwNew.value = ""; cpwConfirm.value = ""; cpwCurrent.focus();
    }
  }
  async function submitChangePw() {
    const session = loadSession();
    const email = session && session.email;
    const cur = cpwCurrent.value, np = cpwNew.value, np2 = cpwConfirm.value;
    cpwMsg.classList.remove("ok");
    if (!email) { cpwMsg.textContent = "Your session ended. Please sign in again."; return; }
    if (!cur) { cpwMsg.textContent = "Enter your current password."; return; }
    if (np.length < 8) { cpwMsg.textContent = "New password must be at least 8 characters."; return; }
    if (np !== np2) { cpwMsg.textContent = "The two new passwords do not match."; return; }
    if (np === cur) { cpwMsg.textContent = "The new password must be different from the current one."; return; }
    cpwSave.disabled = true;
    try {
      await signIn(email, cur);        // re-authenticate: confirms the current password
      await changePassword(np);
      cpwMsg.textContent = "Password updated.";
      cpwMsg.classList.add("ok");
      cpwCurrent.value = ""; cpwNew.value = ""; cpwConfirm.value = "";
      setTimeout(() => openChangePw(false), 1200);
    } catch (err) {
      if (/invalid login credentials|invalid grant/i.test(err.message)) {
        cpwMsg.textContent = "Current password is incorrect.";
      } else {
        cpwMsg.textContent = err.message;
      }
    } finally {
      cpwSave.disabled = false;
    }
  }
  if (changePwBtn) changePwBtn.addEventListener("click", () => openChangePw(true));
  if (cpwCancel) cpwCancel.addEventListener("click", () => openChangePw(false));
  if (cpwModal) cpwModal.addEventListener("click", (e) => { if (e.target === cpwModal) openChangePw(false); });
  if (cpwSave) cpwSave.addEventListener("click", submitChangePw);
  [cpwCurrent, cpwNew, cpwConfirm].forEach((el) =>
    el && el.addEventListener("keypress", (e) => { if (e.key === "Enter") { e.preventDefault(); submitChangePw(); } }),
  );

  // --- Tabs ---
  const tabs = Array.from(document.querySelectorAll(".tab"));
  const panels = Array.from(document.querySelectorAll(".panel"));
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const name = tab.dataset.tab;
      tabs.forEach((t) => t.classList.toggle("is-active", t === tab));
      panels.forEach((p) => p.classList.toggle("is-active", p.id === `panel-${name}`));
      if (name === "admins" && !adminsLoaded) loadAdmins();
      if (name === "licenses" && !licensesLoaded) loadLicenses();
      if (name === "notes" && !notesLoaded) loadNoteTemplates();
      if (name === "defaults" && !defaultsLoaded) loadDefaultSettings();
      if (name === "sites" && !sitesLoaded) loadSites();
    });
  });

  // ==========================================================================
  // FINGERPRINTS
  // ==========================================================================
  const newFpInput = document.getElementById("new-fingerprint");
  const newLabelInput = document.getElementById("new-label");
  const addFpBtn = document.getElementById("add-btn");
  const fpListBody = document.getElementById("fingerprint-list");
  const fpListCount = document.getElementById("list-count");
  const fpRefreshBtn = document.getElementById("refresh-btn");
  const showFpAction = makeActionMsg(document.getElementById("action-msg"));

  const fpSelectAll = document.getElementById("fp-select-all");
  const fpBulk = document.getElementById("fp-bulk");
  const fpSelCount = document.getElementById("fp-sel-count");
  const fpBulkEnable = document.getElementById("fp-bulk-enable");
  const fpBulkDisable = document.getElementById("fp-bulk-disable");
  const fpBulkRemove = document.getElementById("fp-bulk-remove");
  const fpBulkClear = document.getElementById("fp-bulk-clear");

  let fpCache = [];
  let editingFp = null;
  const fpSelected = new Set();   // fingerprints ticked for a bulk action
  let fpLastClicked = null;       // index of the last ticked row, for Shift-click ranges
  const FP_COLS = 7;

  const fpIsEnabled = (row) => row.enabled !== false;
  const fpShort = (fp) => `${fp.substring(0, 12)}\u2026`;
  const fpName = (row) => row.label || fpShort(row.fingerprint);

  async function loadFingerprints() {
    emptyRow(fpListBody, "Loading\u2026", FP_COLS);
    let rows;
    try {
      rows = await api("allowed_fingerprints?select=fingerprint,label,added_at,enabled&order=added_at.desc");
    } catch (err) {
      // A database without the "enabled" column yet (setup.sql not re-run).
      if (err.code === "42703") {
        try {
          rows = await api("allowed_fingerprints?select=fingerprint,label,added_at&order=added_at.desc");
          showFpAction("Enable / Disable needs the latest supabase/setup.sql: run it once in the Supabase SQL Editor, then click Refresh.", "warn", true);
        } catch (err2) {
          err = err2;
        }
      }
      if (!rows) {
        emptyRow(fpListBody, "Could not load the list.", FP_COLS);
        handleApiError(err, "Could not load the list", showFpAction);
        return;
      }
    }
    fpCache = Array.isArray(rows) ? rows : [];
    const present = new Set(fpCache.map((r) => r.fingerprint));
    [...fpSelected].forEach((fp) => { if (!present.has(fp)) fpSelected.delete(fp); });
    renderFpRows();
  }

  function renderFpRows() {
    const on = fpCache.filter(fpIsEnabled).length;
    const off = fpCache.length - on;
    fpListCount.textContent =
      `${fpCache.length} fingerprint${fpCache.length === 1 ? "" : "s"}` +
      (fpCache.length ? ` \u00b7 ${on} enabled${off ? ` \u00b7 ${off} disabled` : ""}` : "");
    if (!fpCache.length) { emptyRow(fpListBody, "No fingerprints registered yet.", FP_COLS); updateFpBulk(); return; }
    fpListBody.textContent = "";
    fpCache.forEach((row, index) => fpRow(row, index));
    updateFpBulk();
  }

  function updateFpBulk() {
    const n = fpSelected.size;
    fpBulk.classList.toggle("hidden", n === 0);
    const chosen = fpCache.filter((r) => fpSelected.has(r.fingerprint));
    const on = chosen.filter(fpIsEnabled).length;
    fpSelCount.textContent = `${n} selected` + (n ? ` (${on} enabled, ${n - on} disabled)` : "");
    fpBulkEnable.disabled = on === n;        // nothing to enable
    fpBulkDisable.disabled = on === 0;       // nothing to disable
    fpSelectAll.checked = n > 0 && n === fpCache.length;
    fpSelectAll.indeterminate = n > 0 && n < fpCache.length;
    fpSelectAll.disabled = fpCache.length === 0;
  }

  function setFpSelected(fp, on) {
    if (on) fpSelected.add(fp); else fpSelected.delete(fp);
    const tr = fpListBody.querySelector(`tr[data-fp="${fp}"]`);
    if (tr) {
      tr.classList.toggle("is-selected", on);
      const box = tr.querySelector(".select-cell input");
      if (box) box.checked = on;
    }
  }

  function fpRow(row, index) {
    const tr = document.createElement("tr");
    tr.dataset.fp = row.fingerprint;
    tr.classList.toggle("is-selected", fpSelected.has(row.fingerprint));
    tr.classList.toggle("is-disabled", !fpIsEnabled(row));

    // Selection checkbox (Shift-click selects / clears the range in between)
    const sel = document.createElement("td"); sel.className = "select-cell";
    const box = document.createElement("input"); box.type = "checkbox";
    box.checked = fpSelected.has(row.fingerprint);
    box.setAttribute("aria-label", `Select ${fpName(row)}`);
    box.addEventListener("click", (e) => {
      if (e.shiftKey && fpLastClicked !== null && fpLastClicked !== index) {
        const [a, b] = [Math.min(fpLastClicked, index), Math.max(fpLastClicked, index)];
        for (let k = a; k <= b; k++) setFpSelected(fpCache[k].fingerprint, box.checked);
      } else {
        setFpSelected(row.fingerprint, box.checked);
      }
      fpLastClicked = index;
      updateFpBulk();
    });
    sel.appendChild(box); tr.appendChild(sel);

    cell(tr, String(index + 1), "num");
    // Shortened so the row stays on one line; the full value is in the tooltip
    // and is copied with a click.
    const code = document.createElement("code");
    code.className = "fp-code";
    code.textContent = `${row.fingerprint.slice(0, 16)}\u2026${row.fingerprint.slice(-8)}`;
    code.title = `${row.fingerprint}\n(click to copy)`;
    code.tabIndex = 0;
    code.setAttribute("role", "button");
    code.setAttribute("aria-label", `Copy fingerprint ${row.fingerprint}`);
    const copyFp = async () => {
      try {
        await navigator.clipboard.writeText(row.fingerprint);
        showFpAction("Fingerprint copied.", "success");
      } catch {
        showFpAction(row.fingerprint, "info", true);
      }
    };
    code.addEventListener("click", copyFp);
    code.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); copyFp(); } });
    cell(tr, code);

    const editing = editingFp === row.fingerprint;
    let input = null;
    if (editing) {
      input = document.createElement("input");
      input.type = "text"; input.className = "inline-input"; input.value = row.label || ""; input.maxLength = 200;
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); saveFingerprintLabel(row.fingerprint, input.value.trim()); }
        if (e.key === "Escape") { editingFp = null; renderFpRows(); }
      });
      cell(tr, input);
    } else {
      cell(tr, row.label || "");
    }
    cell(tr, row.added_at ? new Date(row.added_at).toLocaleDateString() : "");

    // Enabled switch
    const st = document.createElement("td"); st.className = "status-cell";
    const lab = document.createElement("label"); lab.className = "status-toggle";
    const sw = document.createElement("input"); sw.type = "checkbox"; sw.checked = fpIsEnabled(row);
    sw.setAttribute("aria-label", `${fpName(row)} enabled`);
    const track = document.createElement("span"); track.className = "track";
    const state = document.createElement("span"); state.className = "state";
    state.textContent = sw.checked ? "Enabled" : "Disabled";
    sw.addEventListener("change", async () => {
      const turnOn = sw.checked;
      if (!turnOn && !confirm(`Disable ${fpName(row)}?\n\nThat machine loses access within about 5 minutes. You can enable it again at any time.`)) {
        sw.checked = true; return;
      }
      sw.disabled = true;
      await setFingerprintsEnabled([row.fingerprint], turnOn);
    });
    lab.appendChild(sw); lab.appendChild(track); lab.appendChild(state);
    st.appendChild(lab); tr.appendChild(st);

    const actions = document.createElement("td"); actions.className = "actions";
    if (editing) {
      const save = document.createElement("button"); save.className = "btn-link"; save.textContent = "Save";
      save.addEventListener("click", () => saveFingerprintLabel(row.fingerprint, input.value.trim()));
      const cancel = document.createElement("button"); cancel.className = "btn-link"; cancel.textContent = "Cancel";
      cancel.addEventListener("click", () => { editingFp = null; renderFpRows(); });
      actions.appendChild(save); actions.appendChild(cancel);
    } else {
      const edit = document.createElement("button"); edit.className = "btn-link"; edit.textContent = "Edit";
      edit.addEventListener("click", () => { editingFp = row.fingerprint; renderFpRows(); });
      const del = document.createElement("button"); del.className = "btn-link danger"; del.textContent = "Remove";
      del.addEventListener("click", () => removeFingerprint(row.fingerprint));
      actions.appendChild(edit); actions.appendChild(del);
    }
    tr.appendChild(actions);
    fpListBody.appendChild(tr);
    if (input) input.focus();
  }

  // Fingerprints are 64 lowercase hex characters, so they are safe in an in.() list.
  const fpInFilter = (fps) => `fingerprint=in.(${fps.filter((f) => /^[0-9a-f]{64}$/.test(f)).join(",")})`;

  async function setFingerprintsEnabled(fps, enabled) {
    if (!fps.length) return;
    try {
      const changed = await api(`allowed_fingerprints?${fpInFilter(fps)}`, {
        method: "PATCH", body: { enabled }, prefer: "return=representation",
      });
      const n = Array.isArray(changed) ? changed.length : 0;
      if (!n) showFpAction("Nothing was changed: this account is not an admin.", "error", true);
      else {
        const what = n === 1 ? "Fingerprint" : `${n} fingerprints`;
        showFpAction(enabled
          ? `${what} enabled. ${n === 1 ? "That machine gets" : "Those machines get"} access back within about 5 minutes.`
          : `${what} disabled. ${n === 1 ? "That machine loses" : "Those machines lose"} access within about 5 minutes.`, "success");
        syncFingerprintsDevice();
      }
    } catch (err) {
      if (err.code === "42703" || err.code === "PGRST204") showFpAction("Enable / Disable needs the latest supabase/setup.sql: run it once in the Supabase SQL Editor.", "error", true);
      else if (err.code === "42501") showFpAction("The database refused the change: this account is not an admin.", "error", true);
      else handleApiError(err, "Could not change the fingerprint", showFpAction);
    }
    await loadFingerprints();
  }

  fpSelectAll.addEventListener("change", () => {
    fpCache.forEach((r) => setFpSelected(r.fingerprint, fpSelectAll.checked));
    fpLastClicked = null;
    updateFpBulk();
  });
  fpBulkClear.addEventListener("click", () => {
    [...fpSelected].forEach((fp) => setFpSelected(fp, false));
    fpLastClicked = null;
    updateFpBulk();
  });
  fpBulkEnable.addEventListener("click", () => {
    const fps = fpCache.filter((r) => fpSelected.has(r.fingerprint) && !fpIsEnabled(r)).map((r) => r.fingerprint);
    setFingerprintsEnabled(fps, true);
  });
  fpBulkDisable.addEventListener("click", () => {
    const rows = fpCache.filter((r) => fpSelected.has(r.fingerprint) && fpIsEnabled(r));
    if (!rows.length) return;
    const names = rows.slice(0, 8).map(fpName).join("\n") + (rows.length > 8 ? `\n\u2026and ${rows.length - 8} more` : "");
    if (!confirm(`Disable ${rows.length} fingerprint${rows.length === 1 ? "" : "s"}?\n\n${names}\n\nThose machines lose access within about 5 minutes. You can enable them again at any time.`)) return;
    setFingerprintsEnabled(rows.map((r) => r.fingerprint), false);
  });
  fpBulkRemove.addEventListener("click", async () => {
    const rows = fpCache.filter((r) => fpSelected.has(r.fingerprint));
    if (!rows.length) return;
    const names = rows.slice(0, 8).map(fpName).join("\n") + (rows.length > 8 ? `\n\u2026and ${rows.length - 8} more` : "");
    if (!confirm(`Permanently remove ${rows.length} fingerprint${rows.length === 1 ? "" : "s"}?\n\n${names}\n\nThose machines lose access within about 5 minutes and must be added again to get it back. (To block them for now, use Disable instead.)`)) return;
    fpBulkRemove.disabled = true;
    try {
      const deleted = await api(`allowed_fingerprints?${fpInFilter(rows.map((r) => r.fingerprint))}`, { method: "DELETE", prefer: "return=representation" });
      const n = Array.isArray(deleted) ? deleted.length : 0;
      if (!n) showFpAction("Nothing was removed: already gone, or this account is not an admin.", "error", true);
      else {
        deleted.forEach((r) => fpSelected.delete(r.fingerprint));
        showFpAction(`${n} fingerprint${n === 1 ? "" : "s"} removed.`, "success");
        syncFingerprintsDevice();
      }
    } catch (err) {
      handleApiError(err, "Could not remove the fingerprints", showFpAction);
    } finally {
      fpBulkRemove.disabled = false;
    }
    await loadFingerprints();
  });

  async function saveFingerprintLabel(fp, label) {
    try {
      await api(`allowed_fingerprints?fingerprint=eq.${encodeURIComponent(fp)}`, {
        method: "PATCH",
        body: { label: label || null },
        prefer: "return=minimal",
      });
      editingFp = null;
      showFpAction("Name updated.", "success");
      syncFingerprintsDevice();
      await loadFingerprints();
    } catch (err) {
      if (err.code === "42501") showFpAction("The database refused the change: this account is not an admin.", "error", true);
      else handleApiError(err, "Could not update the name", showFpAction);
    }
  }

  addFpBtn.addEventListener("click", async () => {
    const newFp = newFpInput.value.trim().toLowerCase();
    const label = newLabelInput.value.trim();
    if (!newFp) { showFpAction("Please enter a fingerprint.", "error"); return; }
    if (!/^[a-f0-9]{64}$/.test(newFp)) { showFpAction("Invalid format. Must be a 64-character SHA-256 hash (lowercase hex).", "error"); return; }
    addFpBtn.disabled = true;
    try {
      await api("allowed_fingerprints", { method: "POST", body: { fingerprint: newFp, label: label || null }, prefer: "return=minimal" });
      newFpInput.value = ""; newLabelInput.value = "";
      showFpAction("Fingerprint added. Users pick it up within about 5 minutes.", "success");
      syncFingerprintsDevice();
      await loadFingerprints();
    } catch (err) {
      if (err.code === "23505") showFpAction("This fingerprint already exists in the list.", "warn");
      else if (err.code === "42501") showFpAction("The database refused the change: this account is not an admin.", "error", true);
      else handleApiError(err, "Could not add the fingerprint", showFpAction);
    } finally {
      addFpBtn.disabled = false;
    }
  });

  [newFpInput, newLabelInput].forEach((input) =>
    input.addEventListener("keypress", (e) => { if (e.key === "Enter") { e.preventDefault(); addFpBtn.click(); } }),
  );
  fpRefreshBtn.addEventListener("click", () => { editingFp = null; loadFingerprints(); });

  async function removeFingerprint(fp) {
    if (!confirm(`Remove this fingerprint?\n\n${fp.substring(0, 16)}…\n\nThat machine loses access within about 5 minutes.`)) return;
    try {
      const deleted = await api(`allowed_fingerprints?fingerprint=eq.${encodeURIComponent(fp)}`, { method: "DELETE", prefer: "return=representation" });
      if (!Array.isArray(deleted) || deleted.length === 0) showFpAction("Nothing was removed: it was already gone, or this account is not an admin.", "error", true);
      else { fpSelected.delete(fp); showFpAction("Fingerprint removed.", "success"); syncFingerprintsDevice(); }
      await loadFingerprints();
    } catch (err) {
      handleApiError(err, "Could not remove the fingerprint", showFpAction);
    }
  }

  // ==========================================================================
  // TASK TYPES
  // ==========================================================================
  const ttLabel = document.getElementById("tt-label");
  const ttShort = document.getElementById("tt-short");
  const ttColor = document.getElementById("tt-color");
  const ttPortalIds = document.getElementById("tt-portal-ids");
  const ttSgpIds = document.getElementById("tt-sgp-ids");
  const ttIcon = document.getElementById("tt-icon");
  const ttAddBtn = document.getElementById("tt-add-btn");
  const ttListBody = document.getElementById("tasktype-list");
  const ttListCount = document.getElementById("tt-list-count");
  const ttRefreshBtn = document.getElementById("tt-refresh-btn");
  const showTtAction = makeActionMsg(document.getElementById("tt-action-msg"));

  let ttCache = [];
  let editingTt = null;

  function slugify(label, taken) {
    let base = (label || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
    if (!base) base = "task";
    let key = base, n = 2;
    while (taken.has(key)) key = `${base}_${n++}`.slice(0, 40);
    return key;
  }

  async function loadTaskTypes() {
    emptyRow(ttListBody, "Loading…", 8);
    let rows;
    try {
      rows = await api("task_types?select=key,label,short_name,icon,default_color,portal_ids,sgp_ids,sort_order,active&order=sort_order.asc");
    } catch (err) {
      emptyRow(ttListBody, "Could not load task types.", 8);
      handleApiError(err, "Could not load task types", showTtAction);
      return;
    }
    ttCache = Array.isArray(rows) ? rows : [];
    renderTaskTypes();
  }

  function renderTaskTypes() {
    ttListCount.textContent = `${ttCache.length} task type${ttCache.length === 1 ? "" : "s"}`;
    if (!ttCache.length) { emptyRow(ttListBody, "No task types yet.", 8); return; }
    ttListBody.textContent = "";
    ttCache.forEach((row, index) => ttListBody.appendChild(editingTt === row.key ? ttEditRow(row, index) : ttViewRow(row, index)));
  }

  function ttViewRow(row, index) {
    const tr = document.createElement("tr");
    cell(tr, String(index + 1), "num");
    const color = document.createElement("input");
    color.type = "color"; color.className = "row-color-input";
    color.value = /^#[0-9a-fA-F]{6}$/.test(row.default_color || "") ? row.default_color : "#cccccc";
    color.title = "Change default color";
    color.addEventListener("change", () => updateTaskType(row.key, { default_color: color.value }, "Default color updated."));
    cell(tr, color);
    cell(tr, row.label || "");
    const code = document.createElement("code"); code.textContent = row.short_name || "";
    cell(tr, code);
    cell(tr, Array.isArray(row.portal_ids) ? row.portal_ids.join(", ") : "");
    cell(tr, Array.isArray(row.sgp_ids) ? row.sgp_ids.join(", ") : "");
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    active.title = "Show this category to users";
    active.addEventListener("change", () => updateTaskType(row.key, { active: active.checked }, active.checked ? "Shown to users." : "Hidden from users."));
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    const edit = document.createElement("button"); edit.className = "btn-link"; edit.textContent = "Edit";
    edit.addEventListener("click", () => { editingTt = row.key; renderTaskTypes(); });
    const del = document.createElement("button"); del.className = "btn-link danger"; del.textContent = "Remove";
    del.addEventListener("click", () => removeTaskType(row.key, row.label));
    actions.appendChild(edit); actions.appendChild(del); tr.appendChild(actions);
    return tr;
  }

  function ttEditRow(row, index) {
    const tr = document.createElement("tr");
    cell(tr, String(index + 1), "num");
    const color = document.createElement("input"); color.type = "color"; color.className = "row-color-input";
    color.value = /^#[0-9a-fA-F]{6}$/.test(row.default_color || "") ? row.default_color : "#cccccc";
    cell(tr, color);
    const label = document.createElement("input"); label.type = "text"; label.className = "inline-input"; label.value = row.label || ""; label.maxLength = 80;
    cell(tr, label);
    const short = document.createElement("input"); short.type = "text"; short.className = "inline-input sm"; short.value = row.short_name || ""; short.maxLength = 24;
    cell(tr, short);
    const portal = document.createElement("input"); portal.type = "text"; portal.className = "inline-input sm"; portal.value = Array.isArray(row.portal_ids) ? row.portal_ids.join(", ") : "";
    cell(tr, portal);
    const sgp = document.createElement("input"); sgp.type = "text"; sgp.className = "inline-input sm"; sgp.value = Array.isArray(row.sgp_ids) ? row.sgp_ids.join(", ") : "";
    cell(tr, sgp);
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    const save = document.createElement("button"); save.className = "btn-link"; save.textContent = "Save";
    save.addEventListener("click", () => {
      const patch = {
        label: label.value.trim() || row.key,
        short_name: short.value.trim(),
        default_color: color.value,
        portal_ids: parseIdList(portal.value),
        sgp_ids: parseIdList(sgp.value),
        active: active.checked,
      };
      editingTt = null;
      updateTaskType(row.key, patch, "Task type updated.");
    });
    const cancel = document.createElement("button"); cancel.className = "btn-link"; cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => { editingTt = null; renderTaskTypes(); });
    actions.appendChild(save); actions.appendChild(cancel); tr.appendChild(actions);
    return tr;
  }

  async function updateTaskType(key, patch, okMsg) {
    try {
      await api(`task_types?key=eq.${encodeURIComponent(key)}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
      showTtAction(`${okMsg || "Saved."} Users update within about 5 minutes.`, "success");
      syncTaskTypesDevice();
    } catch (err) {
      if (err.code === "42501") showTtAction("The database refused the change: this account is not an admin.", "error", true);
      else if (err.code === "23514") showTtAction("The database rejected a value (check the name and color).", "error", true);
      else handleApiError(err, "Could not update the task type", showTtAction);
    }
    await loadTaskTypes();
  }

  async function removeTaskType(key, label) {
    if (!confirm(`Remove this task type?\n\n${label || key}\n\nUsers will stop seeing it in their color picker.`)) return;
    try {
      const deleted = await api(`task_types?key=eq.${encodeURIComponent(key)}`, { method: "DELETE", prefer: "return=representation" });
      if (!Array.isArray(deleted) || deleted.length === 0) showTtAction("Nothing was removed: it was already gone, or this account is not an admin.", "error", true);
      else { showTtAction("Task type removed. Users update within about 5 minutes.", "success"); syncTaskTypesDevice(); }
      await loadTaskTypes();
    } catch (err) {
      handleApiError(err, "Could not remove the task type", showTtAction);
    }
  }

  ttAddBtn.addEventListener("click", async () => {
    const label = ttLabel.value.trim();
    const short = ttShort.value.trim();
    const color = ttColor.value;
    const portalIds = parseIdList(ttPortalIds.value);
    const sgpIds = parseIdList(ttSgpIds.value);
    const icon = ttIcon.value.trim() || "fa-tag";
    if (!label) { showTtAction("Please enter a task name.", "error"); return; }
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) { showTtAction("Please pick a valid color.", "error"); return; }
    const taken = new Set(ttCache.map((x) => x.key));
    const key = slugify(label, taken);
    const sortOrder = ttCache.reduce((max, x) => Math.max(max, x.sort_order || 0), 0) + 1;
    ttAddBtn.disabled = true;
    try {
      await api("task_types", {
        method: "POST",
        body: { key, label, short_name: short || label.slice(0, 24), icon, default_color: color, portal_ids: portalIds, sgp_ids: sgpIds, sort_order: sortOrder },
        prefer: "return=minimal",
      });
      ttLabel.value = ""; ttShort.value = ""; ttPortalIds.value = ""; ttSgpIds.value = ""; ttIcon.value = ""; ttColor.value = "#cccccc";
      const idNote = portalIds.length || sgpIds.length ? "" : " Add portal IDs later so it paints tiles.";
      showTtAction(`Task type added.${idNote} Users update within about 5 minutes.`, "success");
      syncTaskTypesDevice();
      await loadTaskTypes();
    } catch (err) {
      if (err.code === "23505") showTtAction("A task type with that name already exists.", "warn");
      else if (err.code === "42501") showTtAction("The database refused the change: this account is not an admin.", "error", true);
      else if (err.code === "23514") showTtAction("The database rejected a value (check the name and color).", "error", true);
      else handleApiError(err, "Could not add the task type", showTtAction);
    } finally {
      ttAddBtn.disabled = false;
    }
  });

  [ttLabel, ttShort, ttPortalIds, ttSgpIds, ttIcon].forEach((input) =>
    input.addEventListener("keypress", (e) => { if (e.key === "Enter") { e.preventDefault(); ttAddBtn.click(); } }),
  );
  ttRefreshBtn.addEventListener("click", () => { editingTt = null; loadTaskTypes(); });

  // ==========================================================================
  // VULNERABILITY GROUPS (Issues-tab "Highlight" dropdown)
  // ==========================================================================
  const cgLabel = document.getElementById("cg-label");
  const cgCodes = document.getElementById("cg-codes");
  const cgAddBtn = document.getElementById("cg-add-btn");
  const cgListBody = document.getElementById("codegroup-list");
  const cgListCount = document.getElementById("cg-list-count");
  const cgRefreshBtn = document.getElementById("cg-refresh-btn");
  const showCgAction = makeActionMsg(document.getElementById("cg-action-msg"));

  let cgCache = [];
  let editingCg = null;

  async function loadCodeGroups() {
    emptyRow(cgListBody, "Loading\u2026", 5);
    let rows;
    try {
      rows = await api("code_groups?select=key,label,codes,sort_order,active&order=sort_order.asc");
    } catch (err) {
      emptyRow(cgListBody, "Could not load vulnerability groups.", 5);
      handleApiError(err, "Could not load vulnerability groups", showCgAction);
      return;
    }
    cgCache = Array.isArray(rows) ? rows : [];
    renderCodeGroups();
  }

  function renderCodeGroups() {
    cgListCount.textContent = `${cgCache.length} group${cgCache.length === 1 ? "" : "s"}`;
    if (!cgCache.length) { emptyRow(cgListBody, "No vulnerability groups yet.", 5); return; }
    cgListBody.textContent = "";
    cgCache.forEach((row, index) => cgListBody.appendChild(editingCg === row.key ? cgEditRow(row, index) : cgViewRow(row, index)));
  }

  function codesCell(tr, codes) {
    const arr = Array.isArray(codes) ? codes : [];
    const td = document.createElement("td");
    const wrap = document.createElement("div");
    wrap.className = "codes-cell";
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = `${arr.length} ID${arr.length === 1 ? "" : "s"}`;
    const preview = document.createElement("span");
    preview.className = "codes-preview";
    preview.textContent = arr.join(", ");
    preview.title = arr.join(", ");
    wrap.appendChild(badge);
    wrap.appendChild(preview);

    // A "Show all" toggle reveals every ID as wrapped chips, so admins can read
    // the whole list without the single-line preview cutting it off.
    const full = document.createElement("div");
    full.className = "codes-full";
    full.hidden = true;
    arr.forEach((c) => {
      const chip = document.createElement("span");
      chip.className = "code-chip";
      chip.textContent = c;
      full.appendChild(chip);
    });
    if (arr.length) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "btn-link codes-toggle";
      toggle.textContent = "Show all";
      let open = false;
      toggle.addEventListener("click", () => {
        open = !open;
        full.hidden = !open;
        preview.style.display = open ? "none" : "";
        toggle.textContent = open ? "Hide" : "Show all";
      });
      wrap.appendChild(toggle);
    }
    td.appendChild(wrap);
    td.appendChild(full);
    tr.appendChild(td);
  }

  function cgViewRow(row, index) {
    const tr = document.createElement("tr");
    cell(tr, String(index + 1), "num");
    cell(tr, row.label || "");
    codesCell(tr, row.codes);
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    active.title = "Show this group in the Highlight dropdown";
    active.addEventListener("change", () => updateCodeGroup(row.key, { active: active.checked }, active.checked ? "Shown in the dropdown." : "Hidden from the dropdown."));
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    const edit = document.createElement("button"); edit.className = "btn-link"; edit.textContent = "Edit";
    edit.addEventListener("click", () => { editingCg = row.key; renderCodeGroups(); });
    const del = document.createElement("button"); del.className = "btn-link danger"; del.textContent = "Remove";
    del.addEventListener("click", () => removeCodeGroup(row.key, row.label));
    actions.appendChild(edit); actions.appendChild(del); tr.appendChild(actions);
    return tr;
  }

  function cgEditRow(row, index) {
    const tr = document.createElement("tr");
    cell(tr, String(index + 1), "num");
    const label = document.createElement("input"); label.type = "text"; label.className = "inline-input"; label.value = row.label || ""; label.maxLength = 80;
    cell(tr, label);
    const codes = document.createElement("textarea"); codes.className = "inline-input codes-edit"; codes.rows = 3;
    codes.value = (Array.isArray(row.codes) ? row.codes : []).join(", ");
    cell(tr, codes);
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    const save = document.createElement("button"); save.className = "btn-link"; save.textContent = "Save";
    save.addEventListener("click", () => {
      const patch = {
        label: label.value.trim() || row.key,
        codes: parseCodeList(codes.value),
        active: active.checked,
      };
      editingCg = null;
      updateCodeGroup(row.key, patch, "Group updated.");
    });
    const cancel = document.createElement("button"); cancel.className = "btn-link"; cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => { editingCg = null; renderCodeGroups(); });
    actions.appendChild(save); actions.appendChild(cancel); tr.appendChild(actions);
    return tr;
  }

  async function updateCodeGroup(key, patch, okMsg) {
    try {
      await api(`code_groups?key=eq.${encodeURIComponent(key)}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
      showCgAction(`${okMsg || "Saved."} Users update within about 5 minutes.`, "success");
      syncCodeGroupsDevice();
    } catch (err) {
      if (err.code === "42501") showCgAction("The database refused the change: this account is not an admin.", "error", true);
      else if (err.code === "23514") showCgAction("The database rejected a value (check the name).", "error", true);
      else handleApiError(err, "Could not update the group", showCgAction);
    }
    await loadCodeGroups();
  }

  async function removeCodeGroup(key, label) {
    if (!confirm(`Remove this vulnerability group?\n\n${label || key}\n\nIt will disappear from the Issues-tab Highlight dropdown.`)) return;
    try {
      const deleted = await api(`code_groups?key=eq.${encodeURIComponent(key)}`, { method: "DELETE", prefer: "return=representation" });
      if (!Array.isArray(deleted) || deleted.length === 0) showCgAction("Nothing was removed: it was already gone, or this account is not an admin.", "error", true);
      else { showCgAction("Group removed. Users update within about 5 minutes.", "success"); syncCodeGroupsDevice(); }
      await loadCodeGroups();
    } catch (err) {
      handleApiError(err, "Could not remove the group", showCgAction);
    }
  }

  cgAddBtn.addEventListener("click", async () => {
    const label = cgLabel.value.trim();
    const codes = parseCodeList(cgCodes.value);
    if (!label) { showCgAction("Please enter a module name.", "error"); return; }
    if (!codes.length) { showCgAction("Please enter at least one vulnerability ID.", "error"); return; }
    const taken = new Set(cgCache.map((x) => x.key));
    const key = slugify(label, taken);
    const sortOrder = cgCache.reduce((max, x) => Math.max(max, x.sort_order || 0), 0) + 1;
    cgAddBtn.disabled = true;
    try {
      await api("code_groups", {
        method: "POST",
        body: { key, label, codes, sort_order: sortOrder },
        prefer: "return=minimal",
      });
      cgLabel.value = ""; cgCodes.value = "";
      showCgAction(`Group added with ${codes.length} ID${codes.length === 1 ? "" : "s"}. Users update within about 5 minutes.`, "success");
      syncCodeGroupsDevice();
      await loadCodeGroups();
    } catch (err) {
      if (err.code === "23505") showCgAction("A group with that name already exists.", "warn");
      else if (err.code === "42501") showCgAction("The database refused the change: this account is not an admin.", "error", true);
      else if (err.code === "23514") showCgAction("The database rejected a value (check the name).", "error", true);
      else handleApiError(err, "Could not add the group", showCgAction);
    } finally {
      cgAddBtn.disabled = false;
    }
  });

  [cgLabel, cgCodes].forEach((input) =>
    input.addEventListener("keypress", (e) => { if (e.key === "Enter") { e.preventDefault(); cgAddBtn.click(); } }),
  );
  cgRefreshBtn.addEventListener("click", () => { editingCg = null; loadCodeGroups(); });

  // ==========================================================================
  // NOTE TEMPLATES
  // The text of the Agent-page "Generate ... Notes" buttons (table
  // note_templates). Admins and superadmins can edit; the bundled
  // DEFAULT_NOTE_TEMPLATES (js/note-templates.js) supplies "Restore default"
  // and fills in any note the server does not have yet.
  // ==========================================================================
  const ntList = document.getElementById("nt-list");
  const ntName = document.getElementById("nt-name");
  const ntMeta = document.getElementById("nt-meta");
  const ntDirty = document.getElementById("nt-dirty");
  const ntBody = document.getElementById("nt-body");
  const ntPhList = document.getElementById("nt-ph-list");
  const ntSave = document.getElementById("nt-save");
  const ntDiscard = document.getElementById("nt-discard");
  const ntDefault = document.getElementById("nt-default");
  const ntRefresh = document.getElementById("nt-refresh");
  const ntPreview = document.getElementById("nt-preview");
  const ntUnknown = document.getElementById("nt-unknown");
  const showNtAction = makeActionMsg(document.getElementById("nt-action-msg"));

  const NT_DEFAULTS = (typeof DEFAULT_NOTE_TEMPLATES !== "undefined" && DEFAULT_NOTE_TEMPLATES) || [];
  const NT_PLACEHOLDERS = (typeof NOTE_PLACEHOLDERS !== "undefined" && NOTE_PLACEHOLDERS) || [];
  const NT_KNOWN = new Set(NT_PLACEHOLDERS.map((p) => p.key));
  // Made-up values so the preview reads like a real note.
  const NT_SAMPLE = {
    username: "Juan Dela Cruz", shift: "Night", location: "\\\\fileserver\\scans\\12345",
    currentDate: new Date().toLocaleDateString("en-US"),
    stat: "Running", vmname: "Scan Id (123456) - Example App - Release 1",
    vm: "SCAN-VM07", policy: "Standard", SLA: "1d 4h 12m", duration: "06:42:10",
    scanid: "3f2a9c1e-7b44-4c0e-9a51-2d8e6f1b0c3a",
    restrictToDirectory: "Y", allowFormSubmissions: "Y", generateunique: "N", loginmacro: "Y",
    crawlc: "Crawl: Complete", auditc: "Audit: 64%", smartc: "Smart Audit: Pending",
    attacksent: "48,213", totalrequest: "61,904", failedreq: "112", logout: "3", macro: "5",
    critical: "0", high: "2", medium: "5", low: "11", info: "4", bestpractice: "7",
  };

  let notesLoaded = false;
  let ntRows = [];          // [{ key, name, body, sort_order, updated_at, onServer }]
  let ntCurrent = null;     // key of the note in the editor
  const ntDrafts = {};      // unsaved editor text per key

  function ntRow(key) { return ntRows.find((r) => r.key === key); }
  function ntIsDirty(key) { return Object.prototype.hasOwnProperty.call(ntDrafts, key) && ntDrafts[key] !== ntRow(key)?.body; }
  function ntAnyDirty() { return ntRows.some((r) => ntIsDirty(r.key)); }
  function ntDefaultBody(key) { return NT_DEFAULTS.find((d) => d.key === key)?.body ?? ""; }

  function ntFormatWhen(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  }

  async function loadNoteTemplates() {
    ntName.textContent = "Loading\u2026";
    let rows = [];
    let missingTable = false;
    try {
      rows = await api("note_templates?select=key,name,body,sort_order,updated_at&order=sort_order.asc");
    } catch (err) {
      if (err.status === 404) missingTable = true;
      else { handleApiError(err, "Could not load note templates", showNtAction); }
      rows = [];
    }
    notesLoaded = true;
    const byKey = new Map((Array.isArray(rows) ? rows : []).map((r) => [r.key, r]));
    // Every bundled note, in its usual order, plus any extra rows from the server.
    ntRows = NT_DEFAULTS.map((d) => {
      const r = byKey.get(d.key);
      byKey.delete(d.key);
      return r
        ? { key: d.key, name: r.name || d.name, body: r.body, sort_order: r.sort_order, updated_at: r.updated_at, onServer: true }
        : { key: d.key, name: d.name, body: d.body, sort_order: d.sort_order, updated_at: null, onServer: false };
    });
    byKey.forEach((r) => ntRows.push({ ...r, onServer: true }));
    if (missingTable) {
      showNtAction("The note_templates table is not in the database yet. Run the latest supabase/setup.sql in the Supabase SQL Editor, then click Refresh. Until then everyone gets the default text.", "warn", true);
    }
    if (!ntCurrent || !ntRow(ntCurrent)) ntCurrent = ntRows[0]?.key || null;
    renderNtList();
    showNote(ntCurrent);
  }

  function renderNtList() {
    ntList.textContent = "";
    ntRows.forEach((r) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "nt-item";
      b.setAttribute("role", "tab");
      b.dataset.key = r.key;
      b.classList.toggle("is-active", r.key === ntCurrent);
      b.classList.toggle("is-dirty", ntIsDirty(r.key));
      b.setAttribute("aria-selected", String(r.key === ntCurrent));
      const name = document.createElement("span"); name.className = "nt-item-name"; name.textContent = r.name;
      const sub = document.createElement("span"); sub.className = "nt-item-sub";
      const edited = r.body !== ntDefaultBody(r.key);
      sub.textContent = edited ? "Customised" : "Default text";
      sub.classList.toggle("is-edited", edited);
      b.appendChild(name); b.appendChild(sub);
      b.addEventListener("click", () => { if (r.key !== ntCurrent) showNote(r.key); });
      ntList.appendChild(b);
    });
  }

  function showNote(key) {
    // Drafts are kept by ntUpdateState() on every edit.
    ntCurrent = key;
    const r = ntRow(key);
    if (!r) { ntName.textContent = "No notes"; return; }
    ntName.textContent = r.name;
    ntMeta.textContent = r.updated_at ? `Last saved ${ntFormatWhen(r.updated_at)}` : (r.onServer ? "" : "Not saved to the database yet (using the default text)");
    ntBody.value = Object.prototype.hasOwnProperty.call(ntDrafts, key) ? ntDrafts[key] : r.body;
    renderNtList();
    ntUpdateState();
  }

  function ntUpdateState() {
    const r = ntRow(ntCurrent);
    if (!r) return;
    ntDrafts[ntCurrent] = ntBody.value;
    const dirty = ntIsDirty(ntCurrent);
    ntDirty.classList.toggle("hidden", !dirty);
    ntSave.disabled = !dirty && r.onServer;
    ntDiscard.disabled = !dirty;
    ntDefault.disabled = ntBody.value === ntDefaultBody(ntCurrent);
    const item = ntList.querySelector(`.nt-item[data-key="${CSS.escape(ntCurrent)}"]`);
    if (item) item.classList.toggle("is-dirty", dirty);
    // Preview + unknown placeholder warning
    ntPreview.textContent = renderNoteTemplate(ntBody.value, NT_SAMPLE);
    const unknown = [...new Set((ntBody.value.match(/\{[A-Za-z][A-Za-z0-9_]*\}/g) || []).filter((t) => !NT_KNOWN.has(t.slice(1, -1))))];
    ntUnknown.textContent = unknown.length ? `Not a known value (copied as typed): ${unknown.join(", ")}` : "";
  }

  function ntInsert(text) {
    const start = ntBody.selectionStart ?? ntBody.value.length;
    const end = ntBody.selectionEnd ?? start;
    ntBody.setRangeText(text, start, end, "end");
    ntBody.focus();
    ntUpdateState();
  }

  NT_PLACEHOLDERS.forEach((p) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "nt-chip";
    chip.textContent = `{${p.key}}`;
    chip.title = `${p.label} \u2014 e.g. ${NT_SAMPLE[p.key] ?? ""}`;
    chip.addEventListener("mousedown", (e) => e.preventDefault()); // keep the caret in the editor
    chip.addEventListener("click", () => ntInsert(`{${p.key}}`));
    ntPhList.appendChild(chip);
  });

  ntBody.addEventListener("input", ntUpdateState);

  ntSave.addEventListener("click", async () => {
    const r = ntRow(ntCurrent);
    if (!r) return;
    const body = ntBody.value.replace(/\r\n?/g, "\n");
    if (!body.trim()) { showNtAction("The template is empty. Type the note, or click Restore default.", "error"); return; }
    ntSave.disabled = true;
    try {
      let saved;
      if (r.onServer) {
        saved = await api(`note_templates?key=eq.${encodeURIComponent(r.key)}`, {
          method: "PATCH", body: { body }, prefer: "return=representation",
        });
      } else {
        saved = await api("note_templates", {
          method: "POST",
          body: { key: r.key, name: r.name, body, sort_order: r.sort_order || 0 },
          prefer: "return=representation",
        });
      }
      if (!Array.isArray(saved) || !saved.length) {
        showNtAction("Nothing was saved: this account is not an admin.", "error", true);
      } else {
        Object.assign(r, { body: saved[0].body, updated_at: saved[0].updated_at, onServer: true });
        delete ntDrafts[r.key];
        showNtAction(`${r.name} saved. Users get it within about 5 minutes (this browser right away).`, "success");
        syncNoteTemplatesDevice();
        showNote(r.key);
      }
    } catch (err) {
      if (err.status === 404) showNtAction("The note_templates table is not in the database yet. Run the latest supabase/setup.sql first.", "error", true);
      else if (err.code === "42501") showNtAction("The database refused the change: this account is not an admin.", "error", true);
      else if (err.code === "23514") showNtAction("The database rejected the text (empty, or over 10,000 characters).", "error", true);
      else handleApiError(err, "Could not save the note", showNtAction);
    } finally {
      ntUpdateState();
    }
  });

  ntDiscard.addEventListener("click", () => {
    const r = ntRow(ntCurrent);
    if (!r) return;
    ntBody.value = r.body;
    ntUpdateState();
    showNtAction("Changes discarded.", "success");
  });

  ntDefault.addEventListener("click", () => {
    if (!ntCurrent) return;
    ntBody.value = ntDefaultBody(ntCurrent);
    ntUpdateState();
    showNtAction("Default text restored in the editor. Click Save to use it.", "warn");
  });

  ntRefresh.addEventListener("click", () => {
    if (ntAnyDirty() && !confirm("Discard your unsaved note changes and reload from the database?")) return;
    Object.keys(ntDrafts).forEach((k) => delete ntDrafts[k]);
    ntCurrent = ntCurrent || null;
    loadNoteTemplates();
  });

  window.addEventListener("beforeunload", (e) => {
    if (notesLoaded && ntAnyDirty()) { e.preventDefault(); e.returnValue = ""; }
  });

  // ==========================================================================
  // DEFAULT SCAN SETTINGS
  // What "Highlight all not default settings" checks on a Dynamic Overview
  // page (table default_settings). Admins and superadmins can add, edit,
  // turn off and remove rows.
  // ==========================================================================
  const dsLabel = document.getElementById("ds-label");
  const dsExpected = document.getElementById("ds-expected");
  const dsAddBtn = document.getElementById("ds-add-btn");
  const dsListBody = document.getElementById("defaults-list");
  const dsListCount = document.getElementById("ds-list-count");
  const dsRefreshBtn = document.getElementById("ds-refresh-btn");
  const showDsAction = makeActionMsg(document.getElementById("ds-action-msg"));

  let defaultsLoaded = false;
  let dsCache = [];
  let editingDs = null;

  async function loadDefaultSettings() {
    emptyRow(dsListBody, "Loading\u2026", 5);
    let rows;
    try {
      rows = await api("default_settings?select=key,label,expected,sort_order,active&order=sort_order.asc");
    } catch (err) {
      emptyRow(dsListBody, "Could not load default settings.", 5);
      if (err.status === 404) showDsAction("The default_settings table is not in the database yet. Run the latest supabase/setup.sql in the Supabase SQL Editor, then click Refresh. Until then everyone uses the built-in list.", "warn", true);
      else handleApiError(err, "Could not load default settings", showDsAction);
      return;
    }
    defaultsLoaded = true;
    dsCache = Array.isArray(rows) ? rows : [];
    renderDefaultSettings();
  }

  function renderDefaultSettings() {
    const on = dsCache.filter((r) => r.active !== false).length;
    dsListCount.textContent = `${dsCache.length} setting${dsCache.length === 1 ? "" : "s"} \u00b7 ${on} checked`;
    if (!dsCache.length) { emptyRow(dsListBody, "No settings yet. Nothing will be highlighted.", 5); return; }
    dsListBody.textContent = "";
    dsCache.forEach((row, index) => dsListBody.appendChild(editingDs === row.key ? dsEditRow(row, index) : dsViewRow(row, index)));
  }

  function dsValueCell(tr, value) {
    const td = document.createElement("td");
    const span = document.createElement("span");
    if (value) { span.className = "ds-value"; span.textContent = value; }
    else { span.className = "ds-empty"; span.textContent = "(empty)"; }
    td.appendChild(span);
    tr.appendChild(td);
  }

  function dsViewRow(row, index) {
    const tr = document.createElement("tr");
    tr.classList.toggle("is-off", row.active === false);
    cell(tr, String(index + 1), "num");
    cell(tr, row.label || "");
    dsValueCell(tr, row.expected || "");
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    active.title = "Check this setting on the Overview page";
    active.addEventListener("change", () => updateDefaultSetting(row.key, { active: active.checked }, active.checked ? "Setting will be checked." : "Setting will be skipped."));
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    const edit = document.createElement("button"); edit.className = "btn-link"; edit.textContent = "Edit";
    edit.addEventListener("click", () => { editingDs = row.key; renderDefaultSettings(); });
    const del = document.createElement("button"); del.className = "btn-link danger"; del.textContent = "Remove";
    del.addEventListener("click", () => removeDefaultSetting(row.key, row.label));
    actions.appendChild(edit); actions.appendChild(del); tr.appendChild(actions);
    return tr;
  }

  function dsEditRow(row, index) {
    const tr = document.createElement("tr");
    cell(tr, String(index + 1), "num");
    const label = document.createElement("input"); label.type = "text"; label.className = "inline-input"; label.value = row.label || ""; label.maxLength = 120;
    cell(tr, label);
    const expected = document.createElement("input"); expected.type = "text"; expected.className = "inline-input"; expected.value = row.expected || ""; expected.maxLength = 500;
    expected.placeholder = "(empty)";
    cell(tr, expected);
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    const save = document.createElement("button"); save.className = "btn-link"; save.textContent = "Save";
    const doSave = () => {
      const name = label.value.trim();
      if (!name) { showDsAction("The setting name cannot be empty.", "error"); return; }
      editingDs = null;
      updateDefaultSetting(row.key, { label: name, expected: expected.value.trim(), active: active.checked }, "Setting updated.");
    };
    save.addEventListener("click", doSave);
    [label, expected].forEach((el) => el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); doSave(); }
      if (e.key === "Escape") { editingDs = null; renderDefaultSettings(); }
    }));
    const cancel = document.createElement("button"); cancel.className = "btn-link"; cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => { editingDs = null; renderDefaultSettings(); });
    actions.appendChild(save); actions.appendChild(cancel); tr.appendChild(actions);
    setTimeout(() => label.focus(), 0);
    return tr;
  }

  function dsErrorMessage(err, fallback) {
    if (err.code === "23505") showDsAction("A setting with that name already exists.", "warn");
    else if (err.code === "42501") showDsAction("The database refused the change: this account is not an admin.", "error", true);
    else if (err.code === "23514") showDsAction("The database rejected a value (name 1\u2013120 characters, default up to 500).", "error", true);
    else if (err.status === 404) showDsAction("The default_settings table is not in the database yet. Run the latest supabase/setup.sql first.", "error", true);
    else handleApiError(err, fallback, showDsAction);
  }

  async function updateDefaultSetting(key, patch, okMsg) {
    try {
      const saved = await api(`default_settings?key=eq.${encodeURIComponent(key)}`, { method: "PATCH", body: patch, prefer: "return=representation" });
      if (!Array.isArray(saved) || !saved.length) showDsAction("Nothing was changed: it was removed, or this account is not an admin.", "error", true);
      else { showDsAction(`${okMsg || "Saved."} Users update within about 5 minutes.`, "success"); syncDefaultSettingsDevice(); }
    } catch (err) {
      dsErrorMessage(err, "Could not update the setting");
    }
    await loadDefaultSettings();
  }

  async function removeDefaultSetting(key, label) {
    if (!confirm(`Remove this setting from the check?\n\n${label || key}\n\nIt will no longer be highlighted on Overview pages. (To skip it for now, untick Checked instead.)`)) return;
    try {
      const deleted = await api(`default_settings?key=eq.${encodeURIComponent(key)}`, { method: "DELETE", prefer: "return=representation" });
      if (!Array.isArray(deleted) || deleted.length === 0) showDsAction("Nothing was removed: it was already gone, or this account is not an admin.", "error", true);
      else { showDsAction("Setting removed. Users update within about 5 minutes.", "success"); syncDefaultSettingsDevice(); }
      await loadDefaultSettings();
    } catch (err) {
      dsErrorMessage(err, "Could not remove the setting");
    }
  }

  dsAddBtn.addEventListener("click", async () => {
    const label = dsLabel.value.trim();
    const expected = dsExpected.value.trim();
    if (!label) { showDsAction("Please enter the setting name as the Overview page shows it.", "error"); return; }
    if (dsCache.some((r) => (r.label || "").trim().toLowerCase() === label.toLowerCase())) {
      showDsAction("A setting with that name already exists. Edit it instead.", "warn"); return;
    }
    const key = slugify(label, new Set(dsCache.map((x) => x.key)));
    const sortOrder = dsCache.reduce((max, x) => Math.max(max, x.sort_order || 0), 0) + 1;
    dsAddBtn.disabled = true;
    try {
      await api("default_settings", { method: "POST", body: { key, label, expected, sort_order: sortOrder }, prefer: "return=minimal" });
      dsLabel.value = ""; dsExpected.value = "";
      showDsAction(`Added \u201c${label}\u201d (default: ${expected || "empty"}). Users update within about 5 minutes.`, "success");
      syncDefaultSettingsDevice();
      await loadDefaultSettings();
    } catch (err) {
      dsErrorMessage(err, "Could not add the setting");
    } finally {
      dsAddBtn.disabled = false;
    }
  });

  [dsLabel, dsExpected].forEach((input) =>
    input.addEventListener("keypress", (e) => { if (e.key === "Enter") { e.preventDefault(); dsAddBtn.click(); } }),
  );
  dsRefreshBtn.addEventListener("click", () => { editingDs = null; loadDefaultSettings(); });

  // ==========================================================================
  // PORTAL SITES AND SETTINGS
  // The portal addresses (table portal_sites) and the texts kept on the
  // server (table app_settings), so none of them is in the source code.
  // Activated machines receive the active sites from check_device().
  // ==========================================================================
  const siteKey = document.getElementById("site-key");
  const siteLabel = document.getElementById("site-label");
  const siteOrigin = document.getElementById("site-origin");
  const siteAddBtn = document.getElementById("site-add-btn");
  const siteListBody = document.getElementById("sites-list");
  const siteListCount = document.getElementById("site-list-count");
  const siteRefreshBtn = document.getElementById("site-refresh-btn");
  const showSiteAction = makeActionMsg(document.getElementById("site-action-msg"));
  const setSupportEmail = document.getElementById("set-support-email");
  const setReportHeader = document.getElementById("set-report-header");
  const setLatestVersion = document.getElementById("set-latest-version");
  const setLatestNotes = document.getElementById("set-latest-notes");
  const setLatestMine = document.getElementById("set-latest-mine");
  const setSaveBtn = document.getElementById("set-save-btn");
  const showSetAction = makeActionMsg(document.getElementById("set-action-msg"));

  const SITE_KEY_RE = /^[a-z0-9][a-z0-9-]{0,19}$/;
  const SITE_ORIGIN_RE = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/;
  const SETTINGS_MISSING = "The portal_sites / app_settings tables are not in the database yet. Run the latest supabase/setup.sql in the Supabase SQL Editor, then click Refresh.";

  let sitesLoaded = false;
  let siteCache = [];
  let editingSite = null;

  // "https://Portal.Example.com/some/page" -> "https://portal.example.com"
  function normalizeOrigin(value) {
    let text = String(value || "").trim();
    if (!text) return "";
    if (!/^[a-z]+:\/\//i.test(text)) text = `https://${text}`;
    try {
      const url = new URL(text);
      if (url.protocol !== "https:" || url.port) return "";
      return `https://${url.hostname.toLowerCase()}`;
    } catch {
      return "";
    }
  }

  async function loadSites() {
    emptyRow(siteListBody, "Loading\u2026", 6);
    let rows;
    try {
      rows = await api("portal_sites?select=key,label,origin,sort_order,active&order=sort_order.asc,key.asc");
    } catch (err) {
      emptyRow(siteListBody, "Could not load portal sites.", 6);
      if (err.status === 404) showSiteAction(SETTINGS_MISSING, "warn", true);
      else handleApiError(err, "Could not load portal sites", showSiteAction);
      return;
    }
    sitesLoaded = true;
    siteCache = Array.isArray(rows) ? rows : [];
    renderSites();
    loadSettings();
  }

  function renderSites() {
    const on = siteCache.filter((r) => r.active !== false).length;
    siteListCount.textContent = `${siteCache.length} site${siteCache.length === 1 ? "" : "s"} \u00b7 ${on} active`;
    if (!siteCache.length) { emptyRow(siteListBody, "No portal sites yet. The extension does nothing until you add one.", 6); return; }
    siteListBody.textContent = "";
    siteCache.forEach((row, index) => siteListBody.appendChild(editingSite === row.key ? siteEditRow(row, index) : siteViewRow(row, index)));
  }

  function siteViewRow(row, index) {
    const tr = document.createElement("tr");
    tr.classList.toggle("is-off", row.active === false);
    cell(tr, String(index + 1), "num");
    cell(tr, row.key);
    cell(tr, row.label || "");
    cell(tr, row.origin || "", "site-origin");
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    active.title = "Send this site to activated machines";
    active.addEventListener("change", () => updateSite(row.key, { active: active.checked }, active.checked ? "Site turned on." : "Site turned off."));
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    const up = document.createElement("button"); up.className = "btn-link"; up.textContent = "\u2191"; up.title = "Move up";
    up.disabled = index === 0;
    up.addEventListener("click", () => moveSite(index, -1));
    const down = document.createElement("button"); down.className = "btn-link"; down.textContent = "\u2193"; down.title = "Move down";
    down.disabled = index === siteCache.length - 1;
    down.addEventListener("click", () => moveSite(index, 1));
    const edit = document.createElement("button"); edit.className = "btn-link"; edit.textContent = "Edit";
    edit.addEventListener("click", () => { editingSite = row.key; renderSites(); });
    const del = document.createElement("button"); del.className = "btn-link danger"; del.textContent = "Remove";
    del.addEventListener("click", () => removeSite(row.key, row.label));
    [up, down, edit, del].forEach((b) => actions.appendChild(b));
    tr.appendChild(actions);
    return tr;
  }

  function siteEditRow(row, index) {
    const tr = document.createElement("tr");
    cell(tr, String(index + 1), "num");
    cell(tr, row.key);
    const label = document.createElement("input"); label.type = "text"; label.className = "inline-input"; label.value = row.label || ""; label.maxLength = 40;
    cell(tr, label);
    const origin = document.createElement("input"); origin.type = "url"; origin.className = "inline-input"; origin.value = row.origin || ""; origin.maxLength = 200;
    cell(tr, origin);
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    const save = document.createElement("button"); save.className = "btn-link"; save.textContent = "Save";
    const doSave = () => {
      const name = label.value.trim();
      const address = normalizeOrigin(origin.value);
      if (!name) { showSiteAction("The tab name cannot be empty.", "error"); return; }
      if (!address || !SITE_ORIGIN_RE.test(address)) { showSiteAction("Enter the address as https://host.example.com (no port).", "error"); return; }
      editingSite = null;
      updateSite(row.key, { label: name, origin: address, active: active.checked }, "Site updated.");
    };
    save.addEventListener("click", doSave);
    [label, origin].forEach((el) => el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); doSave(); }
      if (e.key === "Escape") { editingSite = null; renderSites(); }
    }));
    const cancel = document.createElement("button"); cancel.className = "btn-link"; cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => { editingSite = null; renderSites(); });
    actions.appendChild(save); actions.appendChild(cancel); tr.appendChild(actions);
    setTimeout(() => label.focus(), 0);
    return tr;
  }

  function siteErrorMessage(err, fallback) {
    if (err.code === "23505") showSiteAction("A site with that key or address already exists.", "warn");
    else if (err.code === "42501") showSiteAction("The database refused the change: this account is not an admin.", "error", true);
    else if (err.code === "23514") showSiteAction("The database rejected a value (key: lowercase letters, digits and -, up to 20; name up to 40; address https://host).", "error", true);
    else if (err.status === 404) showSiteAction(SETTINGS_MISSING, "error", true);
    else handleApiError(err, fallback, showSiteAction);
  }

  // Ask this browser's extension to check with the server now, so the
  // change shows up here at once (other users within about 5 minutes).
  function recheckDevice() {
    chrome.runtime.sendMessage({ action: "checkLicense" }, () => void chrome.runtime.lastError);
  }

  async function updateSite(key, patch, okMsg, reload = true) {
    try {
      const saved = await api(`portal_sites?key=eq.${encodeURIComponent(key)}`, { method: "PATCH", body: patch, prefer: "return=representation" });
      if (!Array.isArray(saved) || !saved.length) showSiteAction("Nothing was changed: it was removed, or this account is not an admin.", "error", true);
      else if (okMsg) { showSiteAction(`${okMsg} Users update within about 5 minutes.`, "success"); recheckDevice(); }
    } catch (err) {
      siteErrorMessage(err, "Could not update the site");
    }
    if (reload) await loadSites();
  }

  async function moveSite(index, delta) {
    const other = index + delta;
    if (other < 0 || other >= siteCache.length) return;
    const order = siteCache.map((r) => r.key);
    [order[index], order[other]] = [order[other], order[index]];
    for (let i = 0; i < order.length; i++) {
      const row = siteCache.find((r) => r.key === order[i]);
      if (row && row.sort_order !== i + 1) await updateSite(row.key, { sort_order: i + 1 }, null, false);
    }
    showSiteAction("Order saved. Users update within about 5 minutes.", "success");
    recheckDevice();
    await loadSites();
  }

  async function removeSite(key, label) {
    if (!confirm(`Remove this portal site?\n\n${label || key}\n\nThe extension stops working there for everyone. (To pause it, untick Active instead.)`)) return;
    try {
      const deleted = await api(`portal_sites?key=eq.${encodeURIComponent(key)}`, { method: "DELETE", prefer: "return=representation" });
      if (!Array.isArray(deleted) || deleted.length === 0) showSiteAction("Nothing was removed: it was already gone, or this account is not an admin.", "error", true);
      else { showSiteAction("Site removed. Users update within about 5 minutes.", "success"); recheckDevice(); }
      await loadSites();
    } catch (err) {
      siteErrorMessage(err, "Could not remove the site");
    }
  }

  siteAddBtn.addEventListener("click", async () => {
    const key = siteKey.value.trim().toLowerCase();
    const label = siteLabel.value.trim() || key.toUpperCase();
    const origin = normalizeOrigin(siteOrigin.value);
    if (!SITE_KEY_RE.test(key)) { showSiteAction("Enter a key: lowercase letters, digits and -, up to 20 (e.g. ams).", "error"); return; }
    if (!origin || !SITE_ORIGIN_RE.test(origin)) { showSiteAction("Enter the address as https://host.example.com (no port).", "error"); return; }
    if (siteCache.some((r) => r.key === key)) { showSiteAction("A site with that key already exists. Edit it instead.", "warn"); return; }
    if (siteCache.some((r) => r.origin === origin)) { showSiteAction("That address is already in the list.", "warn"); return; }
    const sortOrder = siteCache.reduce((max, x) => Math.max(max, x.sort_order || 0), 0) + 1;
    siteAddBtn.disabled = true;
    try {
      await api("portal_sites", { method: "POST", body: { key, label, origin, sort_order: sortOrder }, prefer: "return=minimal" });
      siteKey.value = ""; siteLabel.value = ""; siteOrigin.value = "";
      showSiteAction(`Added \u201c${label}\u201d (${origin}). Users update within about 5 minutes and are asked to allow it once.`, "success");
      recheckDevice();
      await loadSites();
    } catch (err) {
      siteErrorMessage(err, "Could not add the site");
    } finally {
      siteAddBtn.disabled = false;
    }
  });

  [siteKey, siteLabel, siteOrigin].forEach((input) =>
    input.addEventListener("keypress", (e) => { if (e.key === "Enter") { e.preventDefault(); siteAddBtn.click(); } }),
  );
  siteRefreshBtn.addEventListener("click", () => { editingSite = null; loadSites(); });

  async function loadSettings() {
    try {
      const rows = await api("app_settings?select=key,value");
      const map = Object.fromEntries((Array.isArray(rows) ? rows : []).map((r) => [r.key, r.value || ""]));
      setSupportEmail.value = map.support_email || "";
      setReportHeader.value = map.report_header || "";
      setLatestVersion.value = map.latest_version || "";
      setLatestNotes.value = map.latest_notes || "";
    } catch (err) {
      if (err.status === 404) showSetAction(SETTINGS_MISSING, "warn", true);
      else handleApiError(err, "Could not load settings", showSetAction);
    }
  }

  setLatestMine.addEventListener("click", () => {
    setLatestVersion.value = chrome.runtime.getManifest().version;
    setLatestVersion.focus();
  });

  setSaveBtn.addEventListener("click", async () => {
    const email = setSupportEmail.value.trim();
    if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) {
      showSetAction("Enter a valid email address, or leave it empty.", "error");
      return;
    }
    const header = setReportHeader.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join("\n");
    const latestVersion = setLatestVersion.value.trim();
    if (latestVersion && !/^\d{1,4}(\.\d{1,4}){0,3}$/.test(latestVersion)) {
      showSetAction("Enter the latest version as numbers with dots (e.g. 26.12.21), or leave it empty.", "error");
      return;
    }
    const latestNotes = setLatestNotes.value.trim();
    setSaveBtn.disabled = true;
    try {
      await api("app_settings?on_conflict=key", {
        method: "POST",
        body: [
          { key: "support_email", value: email },
          { key: "report_header", value: header },
          { key: "latest_version", value: latestVersion },
          { key: "latest_notes", value: latestNotes },
        ],
        prefer: "resolution=merge-duplicates,return=minimal",
      });
      setReportHeader.value = header;
      setLatestNotes.value = latestNotes;
      showSetAction("Settings saved. Users update within about 5 minutes (new-version notices within 30).", "success");
      recheckDevice();
      chrome.runtime.sendMessage({ action: "checkLatestRelease" }, () => void chrome.runtime.lastError);
    } catch (err) {
      if (err.code === "42501") showSetAction("The database refused the change: this account is not an admin.", "error", true);
      else if (err.status === 404) showSetAction(SETTINGS_MISSING, "error", true);
      else handleApiError(err, "Could not save the settings", showSetAction);
    } finally {
      setSaveBtn.disabled = false;
    }
  });

  // ==========================================================================
  // ADMINS
  // ==========================================================================
  const adminNewEmail = document.getElementById("admin-new-email");
  const adminNewPass = document.getElementById("admin-new-pass");
  const adminNewPass2 = document.getElementById("admin-new-pass2");
  const adminNewRole = document.getElementById("admin-new-role");
  const adminCreateBtn = document.getElementById("admin-create-btn");
  const adminListBody = document.getElementById("admins-list");
  const adminListCount = document.getElementById("admin-list-count");
  const adminRefreshBtn = document.getElementById("admin-refresh-btn");
  const showAdminAction = makeActionMsg(document.getElementById("admin-action-msg"));

  let adminsLoaded = false;

  async function loadAdmins() {
    emptyRow(adminListBody, "Loading\u2026", 5);
    let rows;
    try {
      rows = await api("rpc/list_admins", { method: "POST", body: {} });
    } catch (err) {
      emptyRow(adminListBody, "Could not load users.", 5);
      handleApiError(err, "Could not load users", showAdminAction);
      return;
    }
    adminsLoaded = true;
    rows = Array.isArray(rows) ? rows : [];
    const me = loadSession()?.userId;
    adminListCount.textContent = `${rows.length} user${rows.length === 1 ? "" : "s"}`;
    if (!rows.length) { emptyRow(adminListBody, "No users found.", 5); return; }
    adminListBody.textContent = "";
    rows.forEach((row, index) => {
      const tr = document.createElement("tr");
      cell(tr, String(index + 1), "num");
      const emailTd = cell(tr, "");
      emailTd.textContent = row.email || "(unknown)";
      if (row.user_id === me) {
        const you = document.createElement("span"); you.className = "badge you"; you.textContent = "you";
        emailTd.appendChild(document.createTextNode(" ")); emailTd.appendChild(you);
      }
      const roleTd = document.createElement("td");
      const sup = row.role === "superadmin";
      const rb = document.createElement("span");
      rb.className = "badge " + (sup ? "role-super" : "role-admin");
      rb.textContent = sup ? "Superadmin" : "Admin";
      roleTd.appendChild(rb); tr.appendChild(roleTd);
      cell(tr, row.added_at ? new Date(row.added_at).toLocaleDateString() : "");
      const actions = document.createElement("td"); actions.className = "actions";
      if (isSuperadmin()) {
        const toggle = document.createElement("button");
        toggle.className = "btn-link";
        toggle.textContent = sup ? "Make admin" : "Make superadmin";
        toggle.addEventListener("click", () => setRole(row.user_id, sup ? "admin" : "superadmin", row.email));
        actions.appendChild(toggle);
      }
      const del = document.createElement("button"); del.className = "btn-link danger"; del.textContent = "Remove";
      del.addEventListener("click", () => removeAdmin(row.user_id, row.email, row.user_id === me));
      actions.appendChild(del); tr.appendChild(actions);
      adminListBody.appendChild(tr);
    });
  }

  async function setRole(userId, newRole, email) {
    const verb = newRole === "superadmin" ? "Promote to superadmin" : "Demote to admin";
    if (!confirm(`${verb}?\n\n${email || userId}`)) return;
    try {
      await api("rpc/set_admin_role", { method: "POST", body: { target: userId, new_role: newRole }, prefer: "return=minimal" });
      showAdminAction("Role updated.", "success");
      await loadAdmins();
    } catch (err) {
      if (/last superadmin/i.test(err.message)) showAdminAction("You can't demote the last superadmin.", "warn", true);
      else if (err.code === "42501") showAdminAction("Only a superadmin can change roles.", "error", true);
      else handleApiError(err, "Could not change the role", showAdminAction);
    }
  }

  async function removeAdmin(userId, email, isSelf) {
    const warn = isSelf ? "\n\nThis is YOUR account \u2014 you will lose access." : "";
    if (!confirm(`Remove this user?\n\n${email || userId}${warn}`)) return;
    try {
      await api("rpc/remove_admin", { method: "POST", body: { target: userId }, prefer: "return=minimal" });
      showAdminAction("User removed.", "success");
      if (isSelf) { await signOut(); showLogin("You removed your own access."); return; }
      await loadAdmins();
    } catch (err) {
      if (/last superadmin/i.test(err.message)) showAdminAction("You can't remove the last superadmin.", "warn", true);
      else if (/superadmin can remove a superadmin/i.test(err.message)) showAdminAction("Only a superadmin can remove a superadmin.", "error", true);
      else if (err.code === "42501") showAdminAction("Only an admin can do that.", "error", true);
      else handleApiError(err, "Could not remove the user", showAdminAction);
    }
  }

  adminCreateBtn.addEventListener("click", async () => {
    const email = adminNewEmail.value.trim();
    const pass = adminNewPass.value;
    const pass2 = adminNewPass2.value;
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { showAdminAction("Please enter a valid email.", "error"); return; }
    if (pass.length < 8) { showAdminAction("Password must be at least 8 characters.", "error"); return; }
    if (pass !== pass2) { showAdminAction("The two passwords do not match.", "error"); return; }
    const role = adminNewRole && isSuperadmin() ? adminNewRole.value : "admin";
    adminCreateBtn.disabled = true;
    try {
      const { id, confirmed } = await signUpUser(email, pass);
      if (!id) {
        showAdminAction("The account was created, but its id wasn't returned, so it couldn't be made an admin automatically. Add it from the Supabase dashboard.", "warn", true);
        return;
      }
      await api("rpc/add_admin", { method: "POST", body: { target: id, new_role: role }, prefer: "return=minimal" });
      adminNewEmail.value = ""; adminNewPass.value = ""; adminNewPass2.value = "";
      if (window.PasswordToggle) PasswordToggle.hideAll(document.getElementById("panel-admins"));
      if (adminNewRole) adminNewRole.value = "admin";
      const roleLabel = role === "superadmin" ? "Superadmin" : "Admin";
      const note = confirmed ? "" : " If your project requires email confirmation, they must confirm via the emailed link before signing in.";
      showAdminAction(`${roleLabel} account created.${note}`, "success", true);
      if (adminsLoaded) await loadAdmins();
    } catch (err) {
      if (/already registered|already been registered|user already exists/i.test(err.message)) {
        showAdminAction("That email already has an account. If they should be an admin, add them from the Supabase dashboard.", "warn", true);
      } else if (/signups? not allowed|signup is disabled/i.test(err.message)) {
        showAdminAction("Email sign-ups are disabled for this Supabase project. Enable them in Authentication → Providers → Email.", "error", true);
      } else if (err.code === "42501") {
        showAdminAction("The database refused: this account is not an admin.", "error", true);
      } else {
        showAdminAction(`Could not create the admin: ${err.message}`, "error", true);
      }
    } finally {
      adminCreateBtn.disabled = false;
    }
  });

  [adminNewEmail, adminNewPass, adminNewPass2].forEach((input) =>
    input.addEventListener("keypress", (e) => { if (e.key === "Enter") { e.preventDefault(); adminCreateBtn.click(); } }),
  );
  adminRefreshBtn.addEventListener("click", loadAdmins);

  // ==========================================================================
  // LICENSE KEYS (superadmin manages; admin views)
  // ==========================================================================
  const licLabel = document.getElementById("lic-label");
  const licKey = document.getElementById("lic-key");
  const licAddBtn = document.getElementById("lic-add-btn");
  const licListBody = document.getElementById("license-list");
  const licListCount = document.getElementById("lic-list-count");
  const licRefreshBtn = document.getElementById("lic-refresh-btn");
  const licRoleNote = document.getElementById("lic-role-note");
  const showLicAction = makeActionMsg(document.getElementById("lic-action-msg"));

  let licCache = [];
  let editingLic = null;
  let licensesLoaded = false;

  async function loadLicenses() {
    emptyRow(licListBody, "Loading\u2026", 5);
    let rows;
    try {
      rows = await api("license_keys?select=id,label,key_hash,active,sort_order&order=sort_order.asc,created_at.asc");
    } catch (err) {
      emptyRow(licListBody, "Could not load license keys.", 5);
      handleApiError(err, "Could not load license keys", showLicAction);
      return;
    }
    licensesLoaded = true;
    licCache = Array.isArray(rows) ? rows : [];
    renderLicenses();
  }

  function renderLicenses() {
    const n = licCache.length;
    licListCount.textContent = `${n} key${n === 1 ? "" : "s"}`;
    if (!n) { emptyRow(licListBody, "No license keys yet.", 5); return; }
    licListBody.textContent = "";
    licCache.forEach((row, index) =>
      licListBody.appendChild(editingLic === row.id ? licEditRow(row, index) : licViewRow(row, index)),
    );
  }

  function hashPreview(hash) {
    const h = typeof hash === "string" ? hash : "";
    return h ? `${h.slice(0, 10)}\u2026${h.slice(-6)}` : "";
  }

  function licViewRow(row, index) {
    const tr = document.createElement("tr");
    cell(tr, String(index + 1), "num");
    cell(tr, row.label || "\u2014");
    const code = document.createElement("code"); code.className = "hash-preview"; code.textContent = hashPreview(row.key_hash); code.title = row.key_hash || "";
    cell(tr, code);
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    active.disabled = !isSuperadmin();
    active.title = isSuperadmin() ? "Accept this key for activation" : "Only a superadmin can change this";
    if (isSuperadmin()) active.addEventListener("change", () => updateLicense(row.id, { active: active.checked }, active.checked ? "Key enabled." : "Key disabled."));
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    if (isSuperadmin()) {
      const edit = document.createElement("button"); edit.className = "btn-link"; edit.textContent = "Edit";
      edit.addEventListener("click", () => { editingLic = row.id; renderLicenses(); });
      const del = document.createElement("button"); del.className = "btn-link danger"; del.textContent = "Remove";
      del.addEventListener("click", () => removeLicense(row.id, row.label));
      actions.appendChild(edit); actions.appendChild(del);
    } else {
      const note = document.createElement("span"); note.className = "view-only-note"; note.textContent = "view only";
      actions.appendChild(note);
    }
    tr.appendChild(actions);
    return tr;
  }

  function licEditRow(row, index) {
    const tr = document.createElement("tr");
    cell(tr, String(index + 1), "num");
    const label = document.createElement("input"); label.type = "text"; label.className = "inline-input"; label.value = row.label || ""; label.maxLength = 80;
    cell(tr, label);
    const key = document.createElement("input"); key.type = "text"; key.className = "inline-input"; key.placeholder = "New key to replace (leave blank to keep)";
    cell(tr, key);
    const sw = document.createElement("td"); sw.className = "switch-cell";
    const active = document.createElement("input"); active.type = "checkbox"; active.checked = row.active !== false;
    sw.appendChild(active); tr.appendChild(sw);
    const actions = document.createElement("td"); actions.className = "actions";
    const save = document.createElement("button"); save.className = "btn-link"; save.textContent = "Save";
    save.addEventListener("click", async () => {
      const patch = { label: label.value.trim(), active: active.checked };
      const newKey = key.value.trim();
      if (newKey) patch.key_hash = await sha256Hex(newKey.toUpperCase());
      editingLic = null;
      updateLicense(row.id, patch, "License key updated.");
    });
    const cancel = document.createElement("button"); cancel.className = "btn-link"; cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => { editingLic = null; renderLicenses(); });
    actions.appendChild(save); actions.appendChild(cancel); tr.appendChild(actions);
    return tr;
  }

  async function updateLicense(id, patch, okMsg) {
    try {
      await api(`license_keys?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
      showLicAction(`${okMsg || "Saved."} Users update within about 5 minutes.`, "success");
      syncLicenseKeysDevice();
    } catch (err) {
      if (err.code === "42501") showLicAction("Only a superadmin can change license keys.", "error", true);
      else if (err.code === "23505") showLicAction("That key already exists.", "warn", true);
      else if (err.code === "23514") showLicAction("The database rejected the key (bad format).", "error", true);
      else handleApiError(err, "Could not update the key", showLicAction);
    }
    await loadLicenses();
  }

  async function removeLicense(id, label) {
    if (!confirm(`Remove this license key?\n\n${label || "(no label)"}\n\nMachines activating with it will be rejected after the next sync.`)) return;
    try {
      const deleted = await api(`license_keys?id=eq.${encodeURIComponent(id)}`, { method: "DELETE", prefer: "return=representation" });
      if (!Array.isArray(deleted) || deleted.length === 0) showLicAction("Nothing was removed: it was already gone, or you are not a superadmin.", "error", true);
      else { showLicAction("License key removed. Users update within about 5 minutes.", "success"); syncLicenseKeysDevice(); }
      await loadLicenses();
    } catch (err) {
      handleApiError(err, "Could not remove the key", showLicAction);
    }
  }

  licAddBtn.addEventListener("click", async () => {
    if (!isSuperadmin()) { showLicAction("Only a superadmin can add license keys.", "error"); return; }
    const label = licLabel.value.trim();
    const plain = licKey.value.trim();
    if (!plain) { showLicAction("Please enter a license key.", "error"); return; }
    const key_hash = await sha256Hex(plain.toUpperCase());
    const sortOrder = licCache.reduce((max, x) => Math.max(max, x.sort_order || 0), 0) + 1;
    licAddBtn.disabled = true;
    try {
      await api("license_keys", { method: "POST", body: { label, key_hash, sort_order: sortOrder }, prefer: "return=minimal" });
      licLabel.value = ""; licKey.value = "";
      showLicAction("License key added. Users update within about 5 minutes.", "success");
      syncLicenseKeysDevice();
      await loadLicenses();
    } catch (err) {
      if (err.code === "23505") showLicAction("That key already exists.", "warn");
      else if (err.code === "42501") showLicAction("Only a superadmin can add license keys.", "error", true);
      else if (err.code === "23514") showLicAction("The database rejected the key (bad format).", "error", true);
      else handleApiError(err, "Could not add the key", showLicAction);
    } finally {
      licAddBtn.disabled = false;
    }
  });

  [licLabel, licKey].forEach((input) =>
    input.addEventListener("keypress", (e) => { if (e.key === "Enter") { e.preventDefault(); licAddBtn.click(); } }),
  );
  licRefreshBtn.addEventListener("click", () => { editingLic = null; loadLicenses(); });

  // Everything above is defined; now restore a remembered session if there is
  // one. (Kept last so showDashboard -> loadFingerprints/loadTaskTypes only
  // runs once all the element references above exist.)
  if (loadSession()) showDashboard();
});
