// ============================================================
// OUT OF SCOPE AND OUTDATED VULNERABILITY CHECKER
// On a Dynamic / DAST Automated Issues page, shows three cards
// above the vulnerability list:
//   - Requested URL: the scan's Dynamic Site URL (from the scan's
//     Overview page),
//   - Domain: whether the open vulnerability's request Host matches
//     the scan's domain (a different host may be out of scope),
//   - Response date: whether the response's Date header is from
//     before the scan started (an outdated / cached response).
//
// The result is only shown once the vulnerability's HTTP request
// has loaded and stopped changing, so it never reports the
// previous vulnerability's values or a guess. Until then the cards
// say "Checking...". Picking another vulnerability (click or
// keyboard) re-checks automatically; "Re-check" forces it.
// ============================================================

// START Out of Scope and Outdated vulnerability Checker.
const OOS_PANEL_ID = "pe-oos-panel";
const OOS_QUIET_MS = 800;        // the HTTP view must be unchanged this long
const OOS_SAME_GRACE_MS = 4000;  // after a click, wait this long for new content
const OOS_GIVE_UP_MS = 15000;    // then show "not found" instead of waiting forever

function oosCheckbox() {
  chrome.storage.local.get(["oosCheckboxEnabled"], (data) => {
    if (!data.oosCheckboxEnabled) return;
    const urlPattern =
      /^https:\/\/[^/]+\/(Dynamic|DastAutomated)\/Issues.*/;
    if (!urlPattern.test(window.location.href)) return;
    if (document.getElementById(OOS_PANEL_ID)) return;
    startOosChecker().catch((err) =>
      console.error("Out of Scope checker failed:", err),
    );
  });
}

function oosWaitFor(find, timeout = 15000) {
  return new Promise((resolve) => {
    const found = find();
    if (found) return resolve(found);
    const obs = new MutationObserver(() => {
      const el = find();
      if (el) { obs.disconnect(); clearTimeout(t); resolve(el); }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    const t = setTimeout(() => { obs.disconnect(); resolve(null); }, timeout);
  });
}

function oosEnsureStyles() {
  if (document.getElementById("pe-oos-styles")) return;
  const style = document.createElement("style");
  style.id = "pe-oos-styles";
  style.textContent = `
    #${OOS_PANEL_ID} { margin: 10px 15px 12px; font-size: 13px; line-height: 1.4; color: #1f2937; }
    #${OOS_PANEL_ID} .pe-oos-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
    #${OOS_PANEL_ID} .pe-oos-title { font-weight: 700; font-size: 13px; letter-spacing: .02em; color: #374151; }
    #${OOS_PANEL_ID} .pe-oos-summary { font-size: 12px; color: #6b7280; flex: 1; min-width: 0; }
    #${OOS_PANEL_ID} .pe-oos-btn {
      appearance: none; border: 1px solid #d1d5db; background: #fff; color: #1f2937; border-radius: 6px;
      padding: 4px 10px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    #${OOS_PANEL_ID} .pe-oos-btn:hover { background: #f3f4f6; }
    #${OOS_PANEL_ID} .pe-oos-btn:disabled { opacity: .55; cursor: default; }
    #${OOS_PANEL_ID} .pe-oos-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
    #${OOS_PANEL_ID} .pe-oos-card {
      position: relative; display: flex; gap: 12px; align-items: flex-start; min-width: 0;
      background: #fff; border: 1px solid #e5e7eb; border-left: 4px solid #9ca3af; border-radius: 8px;
      padding: 10px 12px; box-shadow: 0 1px 2px rgba(16,24,40,.06); transition: border-color .2s, background .2s;
    }
    #${OOS_PANEL_ID} .pe-oos-ico {
      flex: none; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      background: #f3f4f6; color: #6b7280;
    }
    #${OOS_PANEL_ID} .pe-oos-ico svg { width: 16px; height: 16px; }
    #${OOS_PANEL_ID} .pe-oos-body { min-width: 0; flex: 1; }
    #${OOS_PANEL_ID} .pe-oos-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #6b7280; }
    #${OOS_PANEL_ID} .pe-oos-value { font-size: 14px; font-weight: 700; margin-top: 2px; overflow-wrap: anywhere; }
    #${OOS_PANEL_ID} .pe-oos-meta { font-size: 12px; color: #6b7280; margin-top: 3px; overflow-wrap: anywhere; }
    #${OOS_PANEL_ID} .pe-oos-meta b { color: #374151; font-weight: 600; }
    #${OOS_PANEL_ID} .pe-oos-copy { position: absolute; top: 8px; right: 8px; padding: 2px 8px; font-size: 11px; }
    #${OOS_PANEL_ID} .pe-oos-card.has-copy .pe-oos-body { padding-right: 46px; }
    #${OOS_PANEL_ID} .pe-oos-card.is-ok { border-left-color: #16a34a; background: #f0fdf4; }
    #${OOS_PANEL_ID} .pe-oos-card.is-ok .pe-oos-ico { background: #dcfce7; color: #15803d; }
    #${OOS_PANEL_ID} .pe-oos-card.is-ok .pe-oos-value { color: #15803d; }
    #${OOS_PANEL_ID} .pe-oos-card.is-bad { border-left-color: #dc2626; background: #fef2f2; }
    #${OOS_PANEL_ID} .pe-oos-card.is-bad .pe-oos-ico { background: #fee2e2; color: #b91c1c; }
    #${OOS_PANEL_ID} .pe-oos-card.is-bad .pe-oos-value { color: #b91c1c; }
    #${OOS_PANEL_ID} .pe-oos-card.is-info { border-left-color: #0ea5e9; }
    #${OOS_PANEL_ID} .pe-oos-card.is-info .pe-oos-ico { background: #e0f2fe; color: #0369a1; }
    #${OOS_PANEL_ID} .pe-oos-card.is-muted .pe-oos-value { color: #6b7280; font-weight: 600; }
    #${OOS_PANEL_ID} .pe-oos-card.is-loading .pe-oos-value { color: #6b7280; font-weight: 600; }
    #${OOS_PANEL_ID} .pe-oos-spin {
      width: 14px; height: 14px; border-radius: 50%; border: 2px solid #d1d5db; border-top-color: #0ea5e9;
      animation: pe-oos-spin .8s linear infinite;
    }
    #${OOS_PANEL_ID} .pe-oos-card.is-loading .pe-oos-meta::after {
      content: ""; display: block; height: 6px; margin-top: 6px; border-radius: 3px; width: 70%;
      background: linear-gradient(90deg, #f3f4f6 25%, #e5e7eb 50%, #f3f4f6 75%); background-size: 200% 100%;
      animation: pe-oos-shimmer 1.2s ease-in-out infinite;
    }
    @keyframes pe-oos-spin { to { transform: rotate(360deg); } }
    @keyframes pe-oos-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
    .pe-oos-mark { background: #fde68a !important; border-radius: 2px; }
    @media (prefers-color-scheme: dark) {
      html[color-scheme="light dark"] #${OOS_PANEL_ID} { color: #e5e7eb; }
      html[color-scheme="light dark"] #${OOS_PANEL_ID} .pe-oos-title { color: #e5e7eb; }
      html[color-scheme="light dark"] #${OOS_PANEL_ID} .pe-oos-card { background: #1f2937; border-color: #374151; }
      html[color-scheme="light dark"] #${OOS_PANEL_ID} .pe-oos-card.is-ok { background: #052e16; }
      html[color-scheme="light dark"] #${OOS_PANEL_ID} .pe-oos-card.is-bad { background: #450a0a; }
      html[color-scheme="light dark"] #${OOS_PANEL_ID} .pe-oos-card.is-ok .pe-oos-value { color: #4ade80; }
      html[color-scheme="light dark"] #${OOS_PANEL_ID} .pe-oos-card.is-bad .pe-oos-value { color: #f87171; }
      html[color-scheme="light dark"] #${OOS_PANEL_ID} .pe-oos-meta b { color: #e5e7eb; }
      html[color-scheme="light dark"] #${OOS_PANEL_ID} .pe-oos-btn { background: #111827; color: #e5e7eb; border-color: #374151; }
      html[color-scheme="light dark"] .pe-oos-mark { background: #854d0e !important; }
    }
    @media (prefers-reduced-motion: reduce) {
      #${OOS_PANEL_ID} .pe-oos-spin, #${OOS_PANEL_ID} .pe-oos-card.is-loading .pe-oos-meta::after { animation: none; }
    }
  `;
  document.head.appendChild(style);
}

const OOS_ICONS = {
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  bad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v5"/><path d="M12 17h.01"/><circle cx="12" cy="12" r="10" stroke-width="2"/></svg>',
};

function oosCard(icon, label) {
  const card = document.createElement("div");
  card.className = "pe-oos-card is-loading";
  card.setAttribute("role", "status");
  card.innerHTML =
    `<div class="pe-oos-ico"></div><div class="pe-oos-body">` +
    `<div class="pe-oos-label"></div><div class="pe-oos-value"></div><div class="pe-oos-meta"></div></div>`;
  card.querySelector(".pe-oos-label").textContent = label;
  card.dataset.icon = icon;
  return card;
}

// state: loading | ok | bad | info | muted. meta: array of [label, value] or a string.
function oosSet(card, state, value, meta) {
  card.className = `pe-oos-card is-${state}` + (card.querySelector(".pe-oos-copy") ? " has-copy" : "");
  const ico = card.querySelector(".pe-oos-ico");
  ico.innerHTML =
    state === "loading" ? '<span class="pe-oos-spin"></span>'
      : state === "ok" ? OOS_ICONS.ok
        : state === "bad" ? OOS_ICONS.bad
          : OOS_ICONS[card.dataset.icon] || "";
  card.querySelector(".pe-oos-value").textContent = value;
  const metaEl = card.querySelector(".pe-oos-meta");
  metaEl.textContent = "";
  if (typeof meta === "string") metaEl.textContent = meta;
  else (meta || []).forEach(([k, v], i) => {
    if (i) metaEl.appendChild(document.createTextNode(" \u00b7 "));
    metaEl.appendChild(document.createTextNode(`${k}: `));
    const b = document.createElement("b");
    b.textContent = v;
    metaEl.appendChild(b);
  });
}

// Reads the scan's Dynamic Site URL, start date and assessment type from its
// Overview page. isApi: the Assessment Type mentions "API" (an API scan has
// no site URL; its requests come from a collection file).
async function oosReadScan() {
  const overviewUrl = window.location.href.replace(/\/Issues\//, "/Overview/");
  const response = await fetch(overviewUrl, { credentials: "include" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const doc = new DOMParser().parseFromString(await response.text(), "text/html");
  let siteUrl = "";
  let startedOn = "";
  let assessmentType = "";
  for (const dt of doc.getElementsByTagName("dt")) {
    const name = dt.textContent.replace(/\s+/g, " ").trim();
    const value = (dt.nextElementSibling?.textContent || "").replace(/\s+/g, " ").trim();
    if (name === "Dynamic Site URL") siteUrl = value;
    else if (name === "Started On (Local)") startedOn = value;
    else if (name === "Assessment Type") assessmentType = value;
  }
  let domain = "";
  try { domain = new URL(siteUrl).hostname.toLowerCase(); } catch { /* not a URL */ }
  const isApi = /\bAPI\b/i.test(assessmentType);
  return { siteUrl, startedOn, domain, assessmentType, isApi };
}

// Finds a header's value in the vulnerability's HTTP view: a <span> with the
// header name followed by a <span> with its value. An exact "Host" / "Host:"
// name wins; for Host, a looser "contains" match is the fallback the old
// check used.
function oosFindHeader(name, skip, allowLoose = true) {
  const exact = new RegExp(`^${name}\\s*:?$`, "i");
  let loose = null;
  for (const span of document.querySelectorAll("span")) {
    if (skip.contains(span)) continue;
    const text = span.textContent.trim();
    if (!text || text.length > 40) continue;
    const next = span.nextElementSibling;
    if (!next || next.tagName !== "SPAN") continue;
    if (exact.test(text)) return { el: next, value: next.textContent.trim() };
    if (allowLoose && !loose && text.includes(name)) loose = { el: next, value: next.textContent.trim() };
  }
  return loose;
}

function oosReadHttp(panel) {
  const host = oosFindHeader("Host", panel);
  // Date: exact header name only, so a label such as "Introduced Date"
  // elsewhere on the page is never mistaken for the response's Date.
  const date = oosFindHeader("Date", panel, false);
  // What identifies "this" request: the text around the Host header (request
  // line, path, ...), so two vulnerabilities on the same host still differ.
  const box = host ? host.el.closest("pre, code, table, ol, ul") || host.el.parentElement?.parentElement : null;
  const signature = host
    ? `${(box?.textContent || "").replace(/\s+/g, " ").slice(0, 600)}|${date ? date.value : ""}`
    : "";
  return {
    hostEl: host?.el || null,
    host: host ? host.value.replace(/\s+/g, "") : "",
    dateEl: date?.el || null,
    date: date ? date.value : "",
    signature,
  };
}

function oosDayKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function oosFormatDay(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? String(value)
    : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

async function startOosChecker() {
  oosEnsureStyles();
  const anchor = await oosWaitFor(() => {
    const bars = document.getElementsByClassName("contextbar");
    return bars[1] || bars[0] || null;
  });

  const panel = document.createElement("div");
  panel.id = OOS_PANEL_ID;
  panel.setAttribute("aria-live", "polite");
  panel.innerHTML =
    `<div class="pe-oos-head"><span class="pe-oos-title">Scope &amp; response check</span>` +
    `<span class="pe-oos-summary"></span>` +
    `<button type="button" class="pe-oos-btn pe-oos-recheck" title="Check the open vulnerability again">Re-check</button></div>` +
    `<div class="pe-oos-grid"></div>`;
  const grid = panel.querySelector(".pe-oos-grid");
  const summary = panel.querySelector(".pe-oos-summary");
  const recheck = panel.querySelector(".pe-oos-recheck");
  const urlCard = oosCard("link", "Requested URL");
  const domainCard = oosCard("globe", "Domain");
  const dateCard = oosCard("clock", "Response date");
  grid.append(urlCard, domainCard, dateCard);

  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "pe-oos-btn pe-oos-copy";
  copy.textContent = "Copy";
  copy.hidden = true;
  urlCard.appendChild(copy);

  if (anchor) anchor.insertAdjacentElement("afterend", panel);
  else (document.getElementById("vue-container") || document.body).prepend(panel);

  oosSet(urlCard, "loading", "Reading the scan\u2026", "From the scan's Overview page");
  oosSet(domainCard, "loading", "Waiting for the request\u2026", "Compares the request Host with the scan's domain");
  oosSet(dateCard, "loading", "Waiting for the response\u2026", "Compares the response Date with the scan start");
  summary.textContent = "Checking\u2026";

  // 1. The scan's site URL and start date.
  let scan = { siteUrl: "", startedOn: "", domain: "", assessmentType: "", isApi: false };
  try {
    scan = await oosReadScan();
    if (scan.siteUrl) {
      oosSet(urlCard, "info", scan.siteUrl, [["Domain", scan.domain || "\u2014"]]);
      copy.hidden = false;
      copy.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(scan.siteUrl); copy.textContent = "Copied"; }
        catch { copy.textContent = "Failed"; }
        setTimeout(() => (copy.textContent = "Copy"), 1500);
      });
      oosSet(urlCard, "info", scan.siteUrl, [["Domain", scan.domain || "\u2014"]]);
    } else if (scan.isApi) {
      oosSet(
        urlCard,
        "info",
        "API scan",
        `This scan is an API request (Assessment Type: ${scan.assessmentType}), so the URL cannot be read from the collection file`,
      );
    } else {
      oosSet(urlCard, "muted", "Not found", "The Overview page has no Dynamic Site URL");
    }
  } catch (err) {
    oosSet(urlCard, "bad", "Could not read the scan", `Overview page: ${err.message}`);
  }

  // 2. The open vulnerability's request/response, once it has settled.
  let lastSignature = null;
  let pendingSince = Date.now();   // a check is waiting for (new) content
  let force = true;                // show the result even if nothing changed
  let timer = null;
  let marked = [];

  const showChecking = () => {
    oosSet(domainCard, "loading", "Checking\u2026", "Waiting for the request to finish loading");
    oosSet(dateCard, "loading", "Checking\u2026", "Waiting for the response to finish loading");
    summary.textContent = "Checking the open vulnerability\u2026";
    recheck.disabled = true;
  };

  const render = (http) => {
    marked.forEach((el) => el.classList.remove("pe-oos-mark"));
    marked = [http.hostEl, http.dateEl].filter(Boolean);
    marked.forEach((el) => el.classList.add("pe-oos-mark"));

    // Domain
    const requestHost = http.host.replace(/:\d+$/, "").toLowerCase();
    let domainOk = null;
    if (!scan.domain) {
      oosSet(domainCard, "muted", "Cannot compare", [["Request host", requestHost], ["Scan domain", scan.isApi ? "unknown (API scan)" : "unknown"]]);
    } else if (requestHost === scan.domain) {
      domainOk = true;
      oosSet(domainCard, "ok", "Matched", [["Request host", requestHost]]);
    } else {
      domainOk = false;
      oosSet(domainCard, "bad", "Unmatched \u2014 possibly out of scope", [["Request host", requestHost], ["Scan domain", scan.domain]]);
    }

    // Response date
    let dateOk = null;
    const responseDay = oosDayKey(http.date);
    const startDay = oosDayKey(scan.startedOn);
    if (!http.date || responseDay === null) {
      oosSet(dateCard, "muted", "No Date header", http.date ? `Unreadable date: ${http.date}` : "The response has no Date header to compare");
    } else if (startDay === null) {
      oosSet(dateCard, "muted", "Cannot compare", [["Response", oosFormatDay(http.date)], ["Scan start", "unknown"]]);
    } else if (responseDay < startDay) {
      dateOk = false;
      oosSet(dateCard, "bad", "Out of date", [["Response", oosFormatDay(http.date)], ["Scan started", oosFormatDay(scan.startedOn)]]);
    } else {
      dateOk = true;
      oosSet(dateCard, "ok", "Up to date", [["Response", oosFormatDay(http.date)], ["Scan started", oosFormatDay(scan.startedOn)]]);
    }

    const problems = [domainOk === false && "host does not match", dateOk === false && "response is outdated"].filter(Boolean);
    const time = new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    summary.textContent = problems.length
      ? `Check this vulnerability: ${problems.join(" and ")}. (checked ${time})`
      : domainOk && dateOk ? `Looks fine. (checked ${time})` : `Checked ${time}`;
    recheck.disabled = false;
  };

  const showNotFound = () => {
    oosSet(domainCard, "muted", "No request found", "Open a vulnerability's HTTP tab to check it");
    oosSet(dateCard, "muted", "No response found", "Open a vulnerability's HTTP tab to check it");
    summary.textContent = "Waiting for a vulnerability's HTTP request\u2026";
    recheck.disabled = false;
  };

  const evaluate = () => {
    timer = null;
    const http = oosReadHttp(panel);
    const waited = pendingSince ? Date.now() - pendingSince : 0;
    if (!http.host) {
      if (pendingSince && waited >= OOS_GIVE_UP_MS) { pendingSince = null; force = false; showNotFound(); }
      else if (pendingSince) schedule(1000);
      return;
    }
    // Just clicked and the old request is still shown: give the new one time.
    if (pendingSince && http.signature === lastSignature && waited < OOS_SAME_GRACE_MS && !force) {
      schedule(400);
      return;
    }
    if (http.signature === lastSignature && !pendingSince && !force) return;
    lastSignature = http.signature;
    pendingSince = null;
    force = false;
    render(http);
  };

  // Re-evaluate once the page has been quiet for OOS_QUIET_MS.
  const schedule = (delay = OOS_QUIET_MS) => {
    clearTimeout(timer);
    timer = setTimeout(evaluate, delay);
  };

  const observer = new MutationObserver((mutations) => {
    if (mutations.every((m) => panel.contains(m.target))) return;
    schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  const startCheck = (forceIt) => {
    pendingSince = Date.now();
    force = !!forceIt;
    showChecking();
    schedule();
  };

  document.addEventListener("click", (event) => {
    if (event.target.closest(".vuln-data")) startCheck(false);
  });
  recheck.addEventListener("click", () => startCheck(true));

  showChecking();
  schedule();
}
// END Out of Scope and Outdated vulnerability Checker.

// ============================================================
// HIGHLIGHT VULNERABILITY GROUP BY MANUAL MODULE TYPE
// Adds a dropdown next to the Issues filters that highlights
// group headers whose leading code matches one of the manual-
// module groups. The groups come from Supabase (table
// code_groups) via chrome.storage.local (codeGroupsList), with
// the bundled DEFAULT_CODE_GROUPS (js/code-groups.js) as an
// offline fallback. Admins edit the groups from the Admin Panel.
// ============================================================

// START Highlight Possible duplicate vulnerability
function vulnhighlight() {
  chrome.storage.local.get(["highlightvulnCheckboxEnabled"], (data) => {
    if (data.highlightvulnCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/[^/]+\/(Dynamic|DastAutomated)\/Issues.*/;

      if (urlPattern.test(currentUrl)) {
        // Delay function execution by 3 seconds
        setTimeout(() => {
          // =========================
          // Dropdown + Highlight Logic
          // =========================

          const target = document.querySelector(
            "#vue-container > div.col-sm-4.col-md-3 > div:nth-child(2) > label",
          );

          if (!target) return;

          // Create wrapper
          const wrapper = document.createElement("div");
          wrapper.style.margin = "0 0 10px 0";

          // Label
          const label = document.createElement("label");
          label.innerText = "Highlight";
          label.style.marginBottom = "4px";

          // Dropdown
          const select = document.createElement("select");
          select.className = "form-control";
          // The options are filled in from the code-group list once it
          // loads below (Supabase, with a bundled fallback).
          select.innerHTML = `<option value="">-- Select --</option>`;

          // Append elements
          wrapper.appendChild(label);
          wrapper.appendChild(select);

          // Insert dropdown after the target element
          target.insertAdjacentElement("afterend", wrapper);

          // =========================
          // Code Groups (manual-module vulnerability IDs)
          //
          // The live list lives in Supabase (table code_groups) and is kept in
          // chrome.storage.local (codeGroupsList) by background.js. Admins edit
          // it from the Admin Panel. Until the first sync — or offline — the
          // bundled DEFAULT_CODE_GROUPS (js/code-groups.js) is used, so the
          // dropdown always has something to highlight.
          // =========================
          let codeGroups = {};

          function buildCodeGroups(list) {
            const map = {};
            (Array.isArray(list) ? list : [])
              .filter((g) => g && g.key && g.active !== false)
              .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
              .forEach((g) => {
                map[g.key] = Array.isArray(g.codes)
                  ? g.codes.map((c) => String(c).trim()).filter(Boolean)
                  : [];
                const opt = document.createElement("option");
                opt.value = g.key;
                opt.textContent = g.label || g.key;
                select.appendChild(opt);
              });
            return map;
          }

          const fallbackCodeGroups =
            (typeof DEFAULT_CODE_GROUPS !== "undefined" && DEFAULT_CODE_GROUPS) ||
            (typeof globalThis !== "undefined" && globalThis.DEFAULT_CODE_GROUPS) ||
            [];

          chrome.storage.local.get(["codeGroupsList"], (data) => {
            const list =
              Array.isArray(data.codeGroupsList) && data.codeGroupsList.length
                ? data.codeGroupsList
                : fallbackCodeGroups;
            codeGroups = buildCodeGroups(list);
          });

          // =========================
          // Highlight Function
          // =========================
          function highlightCodes(codeList) {
            document.querySelectorAll(".group-head-text").forEach((span) => {
              const text = span.innerText.trim();
              const match = text.match(/^[A-Za-z0-9]+/); // extract first token (code)
              if (match && codeList.includes(match[0])) {
                span.style.color = "red";
                span.style.fontWeight = "bold";
              } else {
                span.style.color = "";
                span.style.fontWeight = "";
              }
            });
          }

          // =========================
          // Dropdown Change Event
          // =========================
          select.addEventListener("change", () => {
            const selected = select.value;
            highlightCodes(
              selected && codeGroups[selected] ? codeGroups[selected] : [],
            );
          });
        }, 3000); // 3-second delay
      }
    }
  });
}
// END Highlight Possible duplicate vulnerability

// ============================================================
// HIGHLIGHT POSSIBLE DUPLICATE VULNERABILITY
// Colors group badges red when their count isn't "1", and adds
// a Ctrl+Shift+Z shortcut to copy the current domain + page.
//
// FLAGGED: `badges[i].children[0]` is read with no check that
// the badge element actually has a child — if one doesn't,
// `.innerHTML` on undefined throws. Also worth noting:
// document.onkeydown is assigned directly rather than via
// addEventListener, which replaces (rather than adds to) any
// other keydown handler set elsewhere on the page — fine as
// long as nothing else does the same, but worth being aware of.
// Both left exactly as originally written.
// ============================================================

// START Highlight Possible duplicate vulnerability
function duplicateCheckbox() {
  chrome.storage.local.get(["duplicateCheckboxEnabled"], (data) => {
    if (data.duplicateCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/[^/]+\/(Dynamic|DastAutomated)\/Issues.*/;

      if (urlPattern.test(currentUrl)) {
        // Delay function execution by 3 seconds (3000 milliseconds)
        setTimeout(() => {
          // Handle keyboard shortcut for copying domain and page
          document.onkeydown = (evt) => {
            evt = evt || window.event;
            if (evt.ctrlKey && evt.shiftKey && evt.keyCode === 90) {
              const page =
                document.getElementsByClassName("cm-string-2")[0]?.textContent;
              const domain =
                document.getElementsByClassName("cm-string")[0]?.textContent;
              if (page && domain) {
                navigator.clipboard.writeText(domain + page);
              }
            }
          };

          // Apply background color to badges based on their content
          const badges = document.getElementsByClassName("group-head");
          for (let i = 0; i < badges.length; i++) {
            const badge = badges[i].children[0];
            if (badge.innerHTML !== "1") {
              badge.style.backgroundColor = "red";
            }
          }
        }, 3000); // 3000 milliseconds = 3 seconds
      }
    }
  });
}
// END Highlight Possible duplicate vulnerability

// ============================================================
// ADD SCROLLBAR ON VULNERABILITY LIST
//
// FLAGGED: unlike every other function in this file that's
// gated on the same /Issues URL pattern (oosCheckbox,
// vulnhighlight, duplicateCheckbox, issuevalidCheckbox — all of
// which wrap their DOM work in a 3-second setTimeout because
// the Issues page is a Vue app that renders asynchronously),
// this one queries `[data-role="list-panel"]` immediately with
// no delay. That means it can easily run before the element
// exists yet, hit the console.warn branch below, and silently
// do nothing — even though the element would exist a moment
// later. Left as originally written; flagging the
// inconsistency rather than adding the same delay pattern.
// ============================================================

//START Add Scrollbar on vulnerability list
function scrollbar() {
  chrome.storage.local.get(["scrollbarvEnabled"], (data) => {
    if (data.scrollbarvEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/[^/]+\/(Dynamic|DastAutomated)\/Issues.*/;

      if (urlPattern.test(currentUrl)) {
        const myDiv = document.querySelector('[data-role="list-panel"]');

        if (myDiv) {
          const sixtyPercent = window.innerHeight * 0.7;

          Object.assign(myDiv.style, {
            position: "sticky",
            top: "50px", // Sticky with 10px from top
            maxHeight: `${sixtyPercent}px`,
            overflowY: "auto",
            scrollBehavior: "smooth",
            width: "300px",
            background: "#fff",
            zIndex: "1000",
            padding: "10px",
            boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
            borderRadius: "6px",
          });
        } else {
          console.warn("Element not found: [data-role='list-panel']");
        }
      }
    }
  });
}
// END Add Scrollbar on vulnerability list

// ============================================================
// STICK ISSUES TAB NAVIGATIONS
// Pins the results panel to the bottom-right and widens the
// main column, retrying until the panel exists.
//
// FLAGGED: clearInterval(waitForElements) only happens inside
// the `if (myDiv)` branch. If myDiv never appears on a given
// page variant, this polls every 500ms indefinitely for the
// lifetime of the page — a real resource leak, not just a
// style nit. Left as-is; flagging only.
// ============================================================

// START Stick Issues Tab Navigations
function stickCheckbox2() {
  chrome.storage.local.get(["stickCheckbox2Enabled"], (data) => {
    if (data.stickCheckbox2Enabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/[^/]+\/(Dynamic|DastAutomated)\/Issues(\/.*|\?.*)?/;

      if (urlPattern.test(currentUrl)) {
        // Retry logic in case content is loaded late
        const waitForElements = setInterval(() => {
          const myDiv = document.querySelector(".results_dbox_inner");
          const targetColumn = document.querySelector(".col-sm-8.col-md-9");

          if (myDiv) {
            clearInterval(waitForElements); // Stop checking

            // Fix to bottom-right
            Object.assign(myDiv.style, {
              position: "fixed",
              bottom: "20px",
              right: "20px",
              maxHeight: "75vh",
              overflowY: "auto",
              scrollBehavior: "smooth",
              background: "#fff",
              zIndex: "1000",
              padding: "10px",
              borderRadius: "8px",
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.2)",
            });
          }

          // Change class to expand width
          if (targetColumn) {
            targetColumn.className = "col-sm-8 col-md-12";
          }
        }, 500); // Check every 0.5s
      }
    }
  });
}
// END Stick Issues Tab Navigations

// ============================================================
// ISSUE VALIDATION DETECTION
// Alerts and highlights the "ISSUEVALIDATION" filter red when
// it's present in the Issues tab's filter list.
// ============================================================

//START Issue Validation Detection
function issuevalidCheckbox() {
  chrome.storage.local.get(["issuevalidCheckboxEnabled"], (data) => {
    if (data.issuevalidCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/[^/]+\/(Dynamic|DastAutomated)\/Issues.*/;
      if (urlPattern.test(currentUrl)) {
        // Delay function execution by 3 seconds (3000 milliseconds)
        setTimeout(() => {
          // Get the container element
          const resultsDboxInner = document.querySelector(
            ".results_dbox_inner",
          );

          if (!resultsDboxInner) {
            console.error('Element with class "results_dbox_inner" not found.');
            return;
          }

          // Get all children of the first child of resultsDboxInner
          const children = resultsDboxInner.children[0]?.children;

          // Check if children exist
          if (!children) {
            console.error(
              'No children found under the first child of "results_dbox_inner".',
            );
            return;
          }

          // Convert HTMLCollection to Array for better iteration
          Array.from(children).forEach((child) => {
            // Get inner text of each child and normalize it
            const filterName = child.innerText.replace(/\s/g, "");

            if (filterName === "ISSUEVALIDATION") {
              // Apply styling and alert if issue validation is detected
              const firstChild = child.children[0];
              if (firstChild) {
                firstChild.style.color = "red";
                alert(
                  "ISSUE VALIDATION DETECTED \n\nKindly try to reimport scan file",
                );
              }
            }
          });
        }, 3000); // 3000 milliseconds = 3 seconds
      }
    }
  });
}
//END Issue Validation Detection