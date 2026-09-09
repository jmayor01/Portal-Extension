// ============================================================
// GENERATE PREPARATION / HANDOVER / MONITOR COMPLETION / QA
// NOTES BUTTON
// Adds four "Generate ... Notes" buttons on an Agent Detail
// page. Each button builds a note from the current scan's
// data (pulled from the page itself plus a few related pages
// fetched in parallel), copies it to the clipboard, then
// re-runs agentCheckbox() to regenerate for the next stage.
// ============================================================

function agentCheckbox() {
  chrome.storage.local.get(
    ["username", "shift", "location", "agentCheckboxEnabled"],
    async (data) => {
      try {
        if (!data.agentCheckboxEnabled) return;

        const username = data.username || "";
        const shift = data.shift || "";
        const location = data.location || "";
        const currentUrl = window.location.href;
        const urlPattern =
          /^https:\/\/admin\..*\.fortify\.com\/Agent\/Detail\/.*/;

        if (!urlPattern.test(currentUrl)) return;

        const scanItem = document.getElementsByClassName("scanItem")[0];
        if (!scanItem) {
          console.warn("scanItem container not found.");
          return;
        }

        if (
          document.getElementById("prepnote") ||
          document.getElementById("handnote") ||
          document.getElementById("completenote") ||
          document.getElementById("qanote")
        ) {
          return;
        }

        createOrUpdateCountdown(scanItem, "(Generating notes please wait.)");

        const metricType = await waitForElementTextWithRetry(
          "metricType",
          scanItem,
          3, // number of attempts
          15000, // wait time per attempt
          500, // check interval
          1500, // pause between attempts
        );

        if (!metricType) {
          createOrUpdateCountdown(
            scanItem,
            "(Unable to generate notes: metricType not available after extended waiting.)",
          );
          return;
        }

        removeElementById("countdown");
        async function waitForElementTextWithRetry(
          id,
          parent,
          maxAttempts = 3,
          timeoutPerAttempt = 15000,
          interval = 500,
          retryDelay = 1500,
        ) {
          for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            createOrUpdateCountdown(
              parent,
              `(Generating notes please wait... checking ${id} (${attempt}/${maxAttempts}))`,
            );

            const text = await waitForElementText(
              id,
              timeoutPerAttempt,
              interval,
            );

            if (text) {
              return text;
            }

            if (attempt < maxAttempts) {
              createOrUpdateCountdown(
                parent,
                `(Still waiting for ${id}... retrying ${attempt + 1}/${maxAttempts})`,
              );
              await delay(retryDelay);
            }
          }

          return null;
        }

        createButton("prepnote", "Generate Prep Notes", scanItem);
        createButton("handnote", "Generate Handover Notes", scanItem);
        createButton("completenote", "Generate Complete Notes", scanItem);
        createButton("qanote", "Generate QA1 Notes", scanItem);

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

        bindNoteButton("prepnote", async () => {
          const note = buildNote("prep", noteData);
          await copyToClipboard(note);
          console.log(note);
          showAgentToast("Preparation notes copied to clipboard.", "success");
          removeAllNoteButtons();
          agentCheckbox();
        });

        bindNoteButton("handnote", async () => {
          const note = buildNote("handover", noteData);
          await copyToClipboard(note);
          console.log(note);
          showAgentToast("Handover notes copied to clipboard.", "success");
          removeAllNoteButtons();
          agentCheckbox();
        });

        bindNoteButton("completenote", async () => {
          const note = buildNote("complete", noteData);
          await copyToClipboard(note);
          console.log(note);
          showAgentToast("Complete notes copied to clipboard.", "success");
          removeAllNoteButtons();
          agentCheckbox();
        });

        bindNoteButton("qanote", async () => {
          const note = buildNote("qa1", noteData);
          await copyToClipboard(note);
          console.log(note);
          showAgentToast("QA1 notes copied to clipboard.", "success");
          removeAllNoteButtons();
          agentCheckbox();
        });

        bindDropdownChange();
        console.log(username, shift, location);
      } catch (error) {
        console.error("agentCheckbox error:", error);
      }
    },
  );
}

/* =========================
   NOTE TEMPLATES
========================= */

const COMMON_SCAN_FIELDS = [
  ({ username, shift, currentDate }) =>
    `[${username} | ${shift} Shift | ${currentDate}]`,
  ({ stat }) => `Status (Running/Paused/Complete): ${stat}`,
  ({ vmname }) => vmname,
  ({ vm }) => `Machine: ${vm}`,
  ({ policy }) => `Scan Policy used (Standard/Passive): ${policy} Policy`,
  ({ SLA }) => `FOD Elapsed Time: ${SLA}`,
  ({ duration }) => `WI Duration: ${duration}`,
];

const COMMON_ERROR_FIELDS = [
  () => `Scan effecting Scan Log Errors: `,
  ({ crawlc }) => crawlc,
  ({ auditc }) => auditc,
  ({ smartc }) => smartc,
];

const COMMON_TRAFFIC_FIELDS = [
  ({ attacksent }) => `Attacks Sent: ${attacksent}`,
  ({ totalrequest }) => `Total Requests: ${totalrequest}`,
  ({ failedreq }) => `Failed Requests: ${failedreq}`,
  ({ logout }) => `Logouts: ${logout}`,
  ({ macro }) => `Macro Playbacks: ${macro}`,
];

const NOTE_TEMPLATES = {
  prep: {
    title: "Preparation and Setup",
    fields: [
      ...COMMON_SCAN_FIELDS,
      () => `Scan ID:`,
      ({ restrictToDirectory }) =>
        `Tree Restricted to Directory (Y/N): ${restrictToDirectory}`,
      ({ allowFormSubmissions }) =>
        `Allow form submission during crawl (Y/N): ${allowFormSubmissions}`,
      ({ generateunique }) =>
        `Generate unique authentication (Y/N): ${generateunique}`,
      () => `Added custom 404's or 500's: N/A`,
      () => `Added Exclusion/Sampling Regex: N/A`,
      () => `Network Authentication:, Proxy or VPN (Y/N): N`,
      () => `Credential used: `,
      ({ loginmacro }) => `Login Macro(Y/N): ${loginmacro}`,
      () => `Does the application allow concurrent sessions (Y/N): `,
      ...COMMON_ERROR_FIELDS,
      ...COMMON_TRAFFIC_FIELDS,
      () => `Others:`,
    ],
  },

  handover: {
    title: "HANDOVER",
    fields: [
      ...COMMON_SCAN_FIELDS,
      ({ scanid }) => `Scan ID: ${scanid}`,
      ({ restrictToDirectory }) =>
        `Tree Restricted to Directory (Y/N): ${restrictToDirectory}`,
      ({ allowFormSubmissions }) =>
        `Allow form submission during crawl (Y/N): ${allowFormSubmissions}`,
      ({ generateunique }) =>
        `Generate unique authentication (Y/N): ${generateunique}`,
      () => `Added custom 404's or 500's: N/A`,
      () => `Added Exclusion/Sampling Regex: N/A`,
      () => `Account locked out (Traffic Monitor)(Y/N): N`,
      () => `Protected Pages in tree (Y/N): `,
      ...COMMON_ERROR_FIELDS,
      ...COMMON_TRAFFIC_FIELDS,
    ],
  },

  complete: {
    title: "COMPLETED",
    fields: [
      ...COMMON_SCAN_FIELDS,
      ({ scanid }) => `Scan ID:${scanid}`,
      ({ restrictToDirectory }) =>
        `Tree Restricted to Directory (Y/N): ${restrictToDirectory}`,
      ({ allowFormSubmissions }) =>
        `Allow form submission during crawl (Y/N): ${allowFormSubmissions}`,
      ({ generateunique }) =>
        `Generate unique authentication (Y/N): ${generateunique}`,
      () => `Added custom 404's or 500's: N/A`,
      () => `Added Exclusion/Sampling Regex: N/A`,
      () => `Credentials:`,
      () => `Account locked out (Traffic Monitor)(Y/N): N`,
      () => `Protected Pages in tree (Y/N): `,
      ...COMMON_ERROR_FIELDS,
      ...COMMON_TRAFFIC_FIELDS,
      // FLAGGED: these two fields render as two separate lines
      // ("Backup Scan file Location: " followed by the value on
      // its own line below) because buildNote() puts one line
      // per field. Every other label+value pair in these
      // templates is built as a single field, e.g.
      // `Scan ID: ${scanid}` above — and the first field here
      // destructures `location` but never uses it, which is a
      // strong sign this was meant to be one field:
      // ({ location }) => `Backup Scan file Location: ${location}`,
      // Left exactly as originally written since merging it
      // changes the generated note text — flagging rather than
      // changing.
      ({ location }) => `Backup Scan file Location: `,
      ({ location }) => location,
      () => `Reminders:`,
      () => `-completed`,
    ],
  },

  qa1: {
    title: "QA1",
    fields: [
      // Identical to COMMON_SCAN_FIELDS[0] — reused instead of
      // duplicating the same arrow function body.
      COMMON_SCAN_FIELDS[0],
      () => `WI Scan Owner : `,
      () => `Wi Scan Owner Shift : `,
      () => `Status: QA 1 COMPLETED`,
      ({ SLA }) => `SLA Timer Elapsed: ${SLA}`,
      () => `Vuln Count:`,
      ({ critical }) => `Critical - ${critical}`,
      ({ high }) => `High - ${high}`,
      ({ medium }) => `Medium - ${medium}`,
      ({ low }) => `Low - ${low}`,
      ({ info }) => `Info - ${info}`,
      ({ bestpractice }) => `BP - ${bestpractice}`,
      () => `FP - 0`,
    ],
  },
};

function buildNote(templateName, data) {
  const template = NOTE_TEMPLATES[templateName];
  if (!template) {
    throw new Error(`Template "${templateName}" not found.`);
  }

  const lines = [template.title];

  for (const field of template.fields) {
    const value = field(data);
    lines.push(value == null ? "" : String(value));
  }

  return lines.join("\n");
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

function createOrUpdateCountdown(parent, message) {
  let progressbar = document.getElementById("countdown");
  if (!progressbar) {
    progressbar = document.createElement("div");
    progressbar.id = "countdown";
    parent.appendChild(progressbar);
  }
  progressbar.innerHTML = message;
}

function createButton(id, title, parent) {
  if (document.getElementById(id)) return;

  const btn = document.createElement("a");
  btn.href = "#";
  btn.id = id;
  btn.title = title;
  btn.innerHTML = '&nbsp;&nbsp;<i class="fa fa-copy"></i>';
  parent.appendChild(btn);
}

function bindNoteButton(id, handler) {
  const btn = document.getElementById(id);
  if (!btn) return;

  btn.onclick = async (event) => {
    event.preventDefault();
    try {
      await handler();
    } catch (error) {
      console.error(`${id} click handler failed:`, error);
      showAgentToast("Failed to copy note. Please try again.", "error");
    }
  };
}

function removeElementById(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

function removeAllNoteButtons() {
  ["prepnote", "handnote", "completenote", "qanote"].forEach(removeElementById);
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

function bindDropdownChange() {
  const dropdown = document.getElementById("scansDropdown");
  if (!dropdown || dropdown.dataset.agentCheckboxBound === "true") return;

  dropdown.dataset.agentCheckboxBound = "true";

  dropdown.addEventListener("change", async () => {
    try {
      removeAllNoteButtons();
      await delay(1000);
      agentCheckbox();
    } catch (error) {
      console.error("Dropdown change handler failed:", error);
    }
  });
}
// END Add Generate Preparation/Handover/Monitor Completion/QA notes Button