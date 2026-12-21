// ============================================================================
// SET A NEW PASSWORD (html/reset.html)
// The Admin Panel's "Forgot password?" asks Supabase Auth to send people here
// after they click the emailed link. Supabase adds a one-time session to the
// URL fragment (#access_token=...&type=recovery); this page uses it to set the
// new password, then ends that session.
// ============================================================================

(function () {
  // Web-accessible page: never run inside another site's frame.
  if (window.top !== window) {
    document.documentElement.textContent = "";
    return;
  }

  const AUTH_URL = `${SUPABASE_URL}/auth/v1`;
  const form = document.getElementById("newpw-form");
  const pass = document.getElementById("newpw-pass");
  const pass2 = document.getElementById("newpw-pass2");
  const btn = document.getElementById("newpw-btn");
  const msg = document.getElementById("newpw-msg");
  const done = document.getElementById("newpw-done");
  const status = document.getElementById("newpw-status");

  const params = new URLSearchParams(location.hash.replace(/^#/, ""));
  // Keep the one-time session out of the address bar and history.
  history.replaceState(null, "", location.pathname);
  const token = params.get("access_token");

  function finish(text, ok) {
    form.classList.add("hidden");
    done.classList.remove("hidden");
    status.textContent = text;
    status.classList.toggle("ok", !!ok);
  }

  const error = params.get("error_description") || params.get("error");
  if (error) {
    finish(`${error.replace(/\+/g, " ")}. Ask for a new reset email from the Admin Panel (Forgot password?).`);
    return;
  }
  if (!token || (params.get("type") && params.get("type") !== "recovery")) {
    finish("Open this page from the link in a password-reset email. To get one, use Forgot password? in the Admin Panel.");
    return;
  }

  form.classList.remove("hidden");
  pass.focus();

  // Show which account this is for.
  fetch(`${AUTH_URL}/user`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((u) => {
      if (u?.email) document.getElementById("newpw-email").textContent = u.email;
    })
    .catch(() => {});

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.classList.remove("ok");
    if (pass.value.length < 8) { msg.textContent = "New password must be at least 8 characters."; return; }
    if (pass.value !== pass2.value) { msg.textContent = "The two passwords don't match."; return; }
    btn.disabled = true;
    msg.textContent = "Setting your new password…";
    try {
      const r = await fetch(`${AUTH_URL}/user`, {
        method: "PUT",
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: pass.value }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const why = data.error_description || data.msg || data.message || `HTTP ${r.status}`;
        throw new Error(
          /expired|invalid|jwt/i.test(why)
            ? "This reset link has expired. Ask for a new one from the Admin Panel (Forgot password?)."
            : why,
        );
      }
      fetch(`${AUTH_URL}/logout?scope=local`, {
        method: "POST",
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
      }).catch(() => {});
      form.reset();
      finish("Password changed. Sign in to the Admin Panel with your new password.", true);
    } catch (err) {
      msg.textContent = err.message;
      btn.disabled = false;
    }
  });
})();
