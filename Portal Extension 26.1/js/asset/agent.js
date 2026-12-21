// ============================================================
// GENERATE PREPARATION / HANDOVER / MONITOR COMPLETION / QA
// NOTES BUTTON
// Adds four "Generate ... Notes" buttons on an Agent Detail
// page. Each button builds a note from the current scan's
// data (pulled from the page itself plus a few related pages
// fetched in parallel) and copies it to the clipboard, then
// refreshes the data in the background for the next note.
// ============================================================

const NOTE_BUTTONS = [
  { id: "prepnote", key: "prep", label: "Preparation", icon: "fa-cog", what: "Preparation notes" },
  { id: "handnote", key: "handover", label: "Handover", icon: "fa-exchange", what: "Handover notes" },
  { id: "completenote", key: "complete", label: "Monitor complete", icon: "fa-check-circle", what: "Monitor completion notes" },
  { id: "qanote", key: "qa1", label: "QA1", icon: "fa-star", what: "QA1 notes" },
];

// Bumped on every (re)load, so a slow load for an earlier scan is dropped.
let agentNotesRun = 0;

function agentCheckbox() {
  chrome.storage.local.get(
    ["username", "shift", "location", "agentCheckboxEnabled"],
    async (data) => {
      try {
        if (!data.agentCheckboxEnabled) return;
        if (!/^https:\/\/[^/]+\/Agent\/Detail\//.test(window.location.href)) return;

        const scanItem = document.getElementsByClassName("scanItem")[0];
        if (!scanItem) {
          console.warn("scanItem container not found.");
          return;
        }
        if (document.getElementById("pe-notes")) return;

        const panel = createNotesPanel(scanItem, {
          username: data.username || "",
          shift: data.shift || "",
          location: data.location || "",
        });
        bindDropdownChange(panel);
        await loadNotes(panel);
      } catch (error) {
        console.error("agentCheckbox error:", error);
      }
    },
  );
}

/* =========================
   NOTES PANEL
   A "Copy notes" box under the scan URL with one labelled button per
   note. Buttons stay disabled until the scan's details have loaded;
   after a copy, the data is refreshed in the background so the next
   note uses the latest numbers.
========================= */

function createNotesPanel(parent, settings) {
  ensureAgentNotesStyles();
  removeElementById("countdown");

  const panel = document.createElement("div");
  panel.id = "pe-notes";
  panel.className = "pe-notes";
  panel._settings = settings;

  const head = document.createElement("div");
  head.className = "pe-notes-head";
  const title = document.createElement("span");
  title.className = "pe-notes-title";
  title.textContent = "Copy notes";
  const status = document.createElement("span");
  status.className = "pe-notes-status";
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.className = "pe-notes-refresh";
  refresh.title = "Read the scan's details again";
  refresh.textContent = "↻ Refresh";
  refresh.addEventListener("click", () => loadNotes(panel));
  head.append(title, status, refresh);

  const row = document.createElement("div");
  row.className = "pe-notes-row";
  NOTE_BUTTONS.forEach((def) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = def.id;
    btn.className = "pe-note-btn";
    btn.title = `Copy ${def.what} to the clipboard`;
    const icon = document.createElement("i");
    icon.className = `fa ${def.icon}`;
    const label = document.createElement("span");
    label.textContent = def.label;
    btn.append(icon, label);
    btn.addEventListener("click", () => copyNote(panel, def, btn));
    row.append(btn);
  });

  panel.append(head, row);
  parent.appendChild(panel);
  return panel;
}

function setNotesState(panel, state, text) {
  panel.dataset.state = state;
  const status = panel.querySelector(".pe-notes-status");
  status.replaceChildren();
  if (state === "loading") {
    const spin = document.createElement("i");
    spin.className = "pe-notes-spin";
    status.append(spin);
  }
  status.append(text);
  panel.querySelectorAll(".pe-note-btn").forEach((b) => {
    b.disabled = state !== "ready";
  });
}

async function loadNotes(panel) {
  const run = ++agentNotesRun;
  const current = () => run === agentNotesRun && panel.isConnected;
  setNotesState(panel, "loading", "Reading scan details…");

  const metricType = await waitForElementTextWithRetry(
    "metricType",
    3, // attempts
    15000, // wait per attempt
    500, // check interval
    1500, // pause between attempts
    (msg) => current() && setNotesState(panel, "loading", msg),
  );
  if (!current()) return;
  if (!metricType) {
    setNotesState(panel, "error", "Scan details didn't load. Click Refresh to try again.");
    return;
  }

  const noteData = await gatherNoteData(panel._settings);
  if (!current()) return;
  panel._noteData = noteData;
  setNotesState(panel, "ready", notesReadyText(noteData));
}

function notesReadyText(noteData) {
  const at = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `${noteData.rem ? `Scan ${noteData.rem} · ` : ""}updated ${at}`;
}

async function copyNote(panel, def, btn) {
  if (!panel._noteData || panel.dataset.state !== "ready") return;
  try {
    const note = await buildNote(def.key, panel._noteData);
    await copyToClipboard(note);
    showAgentToast(`${def.what} copied to clipboard.`, "success");
    btn.style.minWidth = `${btn.offsetWidth}px`;
    btn.classList.add("copied");
    btn.lastChild.textContent = "Copied";
    setTimeout(() => {
      btn.classList.remove("copied");
      btn.lastChild.textContent = def.label;
    }, 1800);

    // Refresh the numbers for the next note without blocking the buttons.
    const run = agentNotesRun;
    const fresh = await gatherNoteData(panel._settings);
    if (run === agentNotesRun && panel.isConnected) {
      panel._noteData = fresh;
      setNotesState(panel, "ready", notesReadyText(fresh));
    }
  } catch (error) {
    console.error(`${def.id} failed:`, error);
    showAgentToast("Couldn't copy the note. Please try again.", "error");
  }
}

async function waitForElementTextWithRetry(
  id,
  maxAttempts = 3,
  timeoutPerAttempt = 15000,
  interval = 500,
  retryDelay = 1500,
  onProgress = () => {},
) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) onProgress(`Still waiting for the scan details… (try ${attempt} of ${maxAttempts})`);
    const text = await waitForElementText(id, timeoutPerAttempt, interval);
    if (text) return text;
    if (attempt < maxAttempts) await delay(retryDelay);
  }
  return null;
}

// Reads the scan's numbers from this page and three related pages.
async function gatherNoteData({ username, shift, location }) {
  const scanOptionText = getSelectedScanText();
  const rem = extractScanNumber(scanOptionText);

  const stat = getText("metricStatus");
  const vmname = getTextFromClass("section", 0);

  // Updated: format WI duration
  const rawDuration = getText("metricDuration");
  const duration = formatWIDuration(rawDuration);

  const crawlc = getText("crawlStatusText");
  const auditc = getText("auditStatusText");
  const smartc = getText("smartAuditStatusText");
  const attacksent = getText("metricAttacksSent");
  const totalrequest = getText("metricTotalRequests");
  const failedreq = getText("metricFailedRequests");
  const policy = getText("metricPolicy");
  const logout = getText("metricLogouts");
  const macro = getText("metricMacroPlaybacks");
  const loginmacro = logout > 1 || macro > 1 ? "Y" : "N";
  const critical = getText("critical");
  const high = getText("high");
  const medium = getText("medium");
  const low = getText("low");
  const info = getText("info");
  const bestpractice = getText("bestpractice");

  const currentPath = window.location.pathname;
  const pathArray = currentPath.split("/");
  const lastDirectory = pathArray[pathArray.length - 2] || "";
  const currentDate = formatCurrentDate();

  const url1 = rem
    ? `${window.location.origin}/Dynamic/Overview/${rem}`.replace(
        /[()]/g,
        "",
      )
    : "";
  const url2 = `${window.location.origin}/Dynamic/ScannerFarm?srch=${lastDirectory}`;
  const url3 = rem
    ? `${window.location.origin}/Dynamic/EventLog/${rem}`.replace(
        /[()]/g,
        "",
      )
    : "";

  let SLA = "";
  let restrictToDirectory = "";
  let allowFormSubmissions = "";
  let generateunique = "";
  let vm = "";
  let scanid = "";

  try {
    const requests = [];
    requests.push(
      url1
        ? fetch(url1, { credentials: "include" }).then((r) => r.text())
        : Promise.resolve(""),
    );
    requests.push(
      fetch(url2, { credentials: "include" }).then((r) => r.text()),
    );
    requests.push(
      url3
        ? fetch(url3, { credentials: "include" }).then((r) => r.text())
        : Promise.resolve(""),
    );

    const [overviewHtml, scannerHtml, eventLogHtml] =
      await Promise.all(requests);

    SLA = extractSLAFromOverview(overviewHtml);
    const settings = extractScanSettings(overviewHtml);
    restrictToDirectory = settings.restrictToDirectory || "";
    allowFormSubmissions = settings.allowFormSubmissions || "";
    generateunique = settings.generateunique || "";
    vm = extractVmFromScanner(scannerHtml);
    scanid = extractGuidFromEventLog(eventLogHtml);
  } catch (error) {
    console.error("Failed to retrieve scan details:", error);
  }

  const noteData = {
    username,
    shift,
    location,
    currentDate,
    stat,
    vmname,
    vm,
    policy,
    SLA,
    restrictToDirectory,
    allowFormSubmissions,
    generateunique,
    duration,
    rem,
    scanid,
    crawlc,
    auditc,
    smartc,
    attacksent,
    totalrequest,
    failedreq,
    logout,
    macro,
    loginmacro,
    critical,
    high,
    medium,
    low,
    info,
    bestpractice,
  };

  return noteData;
}

function ensureAgentNotesStyles() {
  if (document.getElementById("pe-notes-style")) return;
  const style = document.createElement("style");
  style.id = "pe-notes-style";
  style.textContent = `
.pe-notes{display:inline-flex;flex-direction:column;gap:8px;margin:8px 0 12px;padding:10px 12px;background:#fff;border:1px solid #d6e0ec;border-radius:10px;box-shadow:0 1px 2px rgba(15,23,42,.06);font-size:12.5px;line-height:1.3;max-width:100%}
.pe-notes-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.pe-notes-title{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#475569}
.pe-notes-status{display:inline-flex;align-items:center;gap:6px;color:#64748b}
.pe-notes[data-state="error"] .pe-notes-status{color:#b91c1c}
.pe-notes-refresh{margin-left:auto;border:0;background:none;padding:2px 4px;color:#0b6bcb;font-size:12px;cursor:pointer}
.pe-notes-refresh:hover{text-decoration:underline}
.pe-notes[data-state="loading"] .pe-notes-refresh{visibility:hidden}
.pe-notes-row{display:flex;flex-wrap:wrap;gap:6px}
.pe-note-btn{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:7px;border:1px solid #bfd3ee;background:#f3f8ff;color:#0b4f9c;font:inherit;font-weight:600;cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.pe-note-btn:hover:not(:disabled){background:#0b6bcb;border-color:#0b6bcb;color:#fff}
.pe-note-btn:focus-visible{outline:2px solid #0b6bcb;outline-offset:2px}
.pe-note-btn:disabled{opacity:.5;cursor:progress}
.pe-note-btn.copied,.pe-note-btn.copied:hover{background:#16a34a;border-color:#16a34a;color:#fff}
.pe-notes-spin{width:11px;height:11px;border:2px solid #cbd5e1;border-top-color:#0b6bcb;border-radius:50%;animation:pe-notes-spin .8s linear infinite}
@keyframes pe-notes-spin{to{transform:rotate(360deg)}}
`;
  document.head.appendChild(style);
}

/* =========================
   NOTE TEMPLATES
   The text of each note is editable by admins and superadmins in the
   Admin Panel ("Note Templates" tab). background.js keeps the latest
   copy in chrome.storage.local (noteTemplatesList); the bundled
   DEFAULT_NOTE_TEMPLATES (js/note-templates.js) is the fallback.
========================= */

function getNoteTemplateBody(templateName) {
  const bundled = (typeof DEFAULT_NOTE_TEMPLATES !== "undefined" && DEFAULT_NOTE_TEMPLATES) || [];
  const fallback = bundled.find((t) => t.key === templateName);
  return new Promise((resolve) => {
    chrome.storage.local.get(["noteTemplatesList"], (data) => {
      const list = Array.isArray(data && data.noteTemplatesList) ? data.noteTemplatesList : [];
      const live = list.find((t) => t && t.key === templateName && typeof t.body === "string" && t.body.trim());
      resolve(live ? live.body : fallback ? fallback.body : null);
    });
  });
}

async function buildNote(templateName, data) {
  const body = await getNoteTemplateBody(templateName);
  if (body == null) {
    throw new Error(`Template "${templateName}" not found.`);
  }
  return renderNoteTemplate(body, data);
}

/* =========================
   TOAST (content-script context)
   Self-contained since popup.css / Font Awesome aren't loaded
   on the host page — injects its own minimal styles once.
========================= */

function ensureAgentToastStyles() {
  if (document.getElementById("agentToastStyles")) return;

  const style = document.createElement("style");
  style.id = "agentToastStyles";
  style.textContent = `
    #agentToastContainer {
      position: fixed;
      top: 16px;
      right: 16px;
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      gap: 10px;
      pointer-events: none;
    }
    .agent-toast {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 220px;
      max-width: 320px;
      padding: 12px 14px;
      border-radius: 8px;
      background: #ffffff;
      border-left: 4px solid #0073e7;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
      font-family: Arial, sans-serif;
      font-size: 13px;
      line-height: 1.4;
      color: #1f2937;
      opacity: 0;
      transform: translateX(24px);
      transition: opacity 0.2s ease, transform 0.2s ease;
      pointer-events: auto;
    }
    .agent-toast-show {
      opacity: 1;
      transform: translateX(0);
    }
    .agent-toast-success { border-left-color: #16a34a; }
    .agent-toast-error { border-left-color: #dc2626; }
    .agent-toast-icon {
      flex-shrink: 0;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-size: 12px;
      font-weight: bold;
    }
    .agent-toast-success .agent-toast-icon { background: #16a34a; }
    .agent-toast-error .agent-toast-icon { background: #dc2626; }
  `;
  document.head.appendChild(style);
}

function showAgentToast(message, type = "success", duration = 3000) {
  ensureAgentToastStyles();

  let container = document.getElementById("agentToastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "agentToastContainer";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `agent-toast agent-toast-${type}`;
  toast.innerHTML = `
    <span class="agent-toast-icon">${type === "error" ? "!" : "\u2713"}</span>
    <span>${message}</span>
  `;

  container.appendChild(toast);

  // Trigger the enter transition on the next frame
  requestAnimationFrame(() => toast.classList.add("agent-toast-show"));

  setTimeout(() => {
    toast.classList.remove("agent-toast-show");
    setTimeout(() => toast.remove(), 200);
  }, duration);
}

/* =========================
   HELPERS
========================= */

function getText(id) {
  const el = document.getElementById(id);
  return el ? el.innerText.trim() : "";
}

function getTextFromClass(className, index = 0) {
  const el = document.getElementsByClassName(className)[index];
  return el ? el.innerText.trim() : "";
}

function getSelectedScanText() {
  const select = document.getElementsByTagName("select")[0];
  if (!select || select.selectedIndex < 0) return "";
  const option = select.options[select.selectedIndex];
  return option ? option.innerHTML : "";
}

function extractScanNumber(text) {
  if (!text) return "";
  const result = text.match(/Scan\s*Id\s*\((\d+)\)/i);
  return result && result[1] ? result[1] : "";
}

function formatCurrentDate() {
  const date = new Date();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const year = date.getFullYear();
  return `${month}/${day}/${year}`;
}

// Added helper for WI duration formatting
function formatWIDuration(durationStr) {
  if (!durationStr) return "";

  let days = 0;
  let timePart = durationStr;

  if (durationStr.includes(".")) {
    const parts = durationStr.split(".");
    days = parseInt(parts[0], 10) || 0;
    timePart = parts[1];
  }

  const [hours = 0, minutes = 0, seconds = 0] = timePart
    .split(":")
    .map((v) => parseInt(v, 10) || 0);

  const result = [];

  if (days > 0) result.push(`${days}d`);
  if (hours > 0) result.push(`${hours}h`);
  if (minutes > 0) result.push(`${minutes}m`);
  if (seconds > 0) result.push(`${seconds}s`);

  return result.join(" ");
}

function removeElementById(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch (error) {
    console.warn("Navigator clipboard failed, using fallback.", error);
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

async function waitForElementText(id, timeout = 15000, interval = 500) {
  const start = Date.now();

  while (Date.now() - start < timeout) {
    const el = document.getElementById(id);
    if (el && el.innerText && el.innerText.trim() !== "") {
      return el.innerText.trim();
    }
    await delay(interval);
  }

  return null;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseHtml(html) {
  return new DOMParser().parseFromString(html, "text/html");
}

function extractSLAFromOverview(html) {
  if (!html) return "";
  const doc = parseHtml(html);
  const colMd6Elements = doc.getElementsByClassName("col-md-6");

  if (
    colMd6Elements.length > 0 &&
    colMd6Elements[0].children[0] &&
    colMd6Elements[0].children[0].children[7]
  ) {
    return colMd6Elements[0].children[0].children[7].innerText.trim();
  }

  return "";
}

function extractScanSettings(html) {
  if (!html) {
    return {
      restrictToDirectory: "N/A",
      allowFormSubmissions: "N/A",
      generateunique: "N/A",
    };
  }

  const doc = parseHtml(html);
  const dtElements = doc.getElementsByTagName("dt");

  // Default values (important!)
  let restrictToDirectory = "N/A";
  let allowFormSubmissions = "N/A";
  let generateunique = "N/A";

  for (let i = 0; i < dtElements.length; i++) {
    const dtText = dtElements[i].innerText.trim().toLowerCase();
    const dd = dtElements[i].nextElementSibling;

    if (!dd || dd.tagName.toLowerCase() !== "dd") continue;

    const value = dd.innerText.trim();

    if (dtText === "restrict to directory and subdirectories") {
      restrictToDirectory = value;
    }

    if (dtText === "allow form submissions during crawl") {
      allowFormSubmissions = value;
    }

    if (dtText === "generate unique authentication") {
      generateunique = value;
    }
  }

  return {
    restrictToDirectory,
    allowFormSubmissions,
    generateunique,
  };
}

function extractVmFromScanner(html) {
  if (!html) return "";
  const doc = parseHtml(html);
  const scannerDetails = doc.getElementsByClassName("scanner-details");

  if (scannerDetails.length > 0 && scannerDetails[0].children[1]) {
    return scannerDetails[0].children[1].innerText.replace(/\s+/g, "").trim();
  }

  return "";
}

function extractGuidFromEventLog(html) {
  if (!html) return "";
  const doc = parseHtml(html);
  const prettyGridElements = doc.getElementsByClassName("prettygrid wrap-text");

  if (prettyGridElements.length > 0) {
    const regex =
      /[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}/;
    const idText = prettyGridElements[0].textContent || "";
    const match = idText.match(regex);
    return match ? match[0] : "";
  }

  return "";
}

function bindDropdownChange(panel) {
  const dropdown = document.getElementById("scansDropdown");
  if (!dropdown || dropdown.dataset.agentCheckboxBound === "true") return;
  dropdown.dataset.agentCheckboxBound = "true";
  dropdown.addEventListener("change", async () => {
    try {
      const p = document.getElementById("pe-notes") || panel;
      setNotesState(p, "loading", "Reading scan details…");
      await delay(1000);
      await loadNotes(p);
    } catch (error) {
      console.error("Dropdown change handler failed:", error);
    }
  });
}
// END Add Generate Preparation/Handover/Monitor Completion/QA notes Button