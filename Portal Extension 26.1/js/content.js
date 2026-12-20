// ============================================================
// AUTO-REFRESH
// Reloads the page on an interval when enabled in Settings.
// ============================================================

function handleAutoRefresh() {
  chrome.storage.local.get(
    ["autoRefreshEnabled", "refreshInterval"],
    (data) => {
      if (data.autoRefreshEnabled) {
        setInterval(() => {
          location.reload();
        }, data.refreshInterval * 1000);
      }
    },
  );
}

// ============================================================
// FONT STYLE
// Applies the saved font family to the FoD admin pages.
//
// One <style> element does the work, so text that the portal loads
// later (lists, modals, grids) and text inside <span>s gets the font
// too. Web fonts are loaded from the extension's own /fonts folder
// (see js/font-catalog.js): the portal does not need internet access
// to Google Fonts and its Content-Security-Policy does not block them.
// Icon fonts are left alone, or their icons would turn into letters.
// ============================================================

const FONT_STYLE_ID = "pe-font-override";
const DEFAULT_FONT_KEY = "roboto,helveticaneue,helvetica,arial,sans-serif";
const FONT_ICON_EXCLUDES = [
  "i", "svg", "svg *",
  ".fa", ".fas", ".far", ".fab", ".fal", ".fad",
  '[class^="fa-"]', '[class*=" fa-"]',
  ".bi", '[class^="bi-"]', '[class*=" bi-"]',
  ".glyphicon", ".k-icon", ".k-svg-icon", '[class*="k-i-"]',
  ".material-icons", ".material-symbols-outlined",
  '[class*="icon"]',
  '[id^="__fod"]', '[id^="__fod"] *',
].join(", ");

function fontStackKey(stack) {
  return String(stack || "").toLowerCase().replace(/["'\s]/g, "");
}

function fontStackFamilies(stack) {
  return String(stack || "")
    .split(",")
    .map((f) => f.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
}

function buildFontCss(stack) {
  const faces = typeof PE_FONT_FACES === "object" ? PE_FONT_FACES : {};
  const rules = [];
  fontStackFamilies(stack).forEach((family) => {
    (faces[family] || []).forEach((face) => {
      rules.push(
        `@font-face { font-family: "${family}"; ` +
          `src: url("${chrome.runtime.getURL(face.file)}") format("woff2"); ` +
          `font-weight: ${face.weight}; font-style: normal; font-display: swap; }`,
      );
    });
  });
  // Stored values come only from the popup's list, but keep anything
  // that could close the rule out of the stylesheet all the same.
  const safeStack = String(stack).replace(/[;{}<>\\]/g, "");
  rules.push(
    `body, body *:not(:is(${FONT_ICON_EXCLUDES})) { font-family: ${safeStack} !important; }`,
  );
  return rules.join("\n");
}

function applyFont(stack) {
  let style = document.getElementById(FONT_STYLE_ID);
  // The default is the portal's own look: take nothing over.
  if (!stack || fontStackKey(stack) === DEFAULT_FONT_KEY) {
    if (style) style.remove();
    return;
  }
  if (!style) {
    style = document.createElement("style");
    style.id = FONT_STYLE_ID;
    (document.head || document.documentElement).appendChild(style);
  }
  const css = buildFontCss(stack);
  if (style.textContent !== css) style.textContent = css;
}

function changeFont() {
  if (!/^https:\/\/admin\..*\.fortify\.com/.test(window.location.href)) return;
  chrome.storage.local.get(["fonstylepage"], (data) => {
    try {
      applyFont(data.fonstylepage);
    } catch (error) {
      console.error("Error processing changeFont function:", error);
    }
  });
}

// A new choice in the popup shows at once, without waiting for a reload.
// Only once updatePage() has run, i.e. on a licensed machine.
let fontAppliedOnce = false;
if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.fonstylepage || !fontAppliedOnce) return;
    changeFont();
  });
}

// ============================================================
// AUTOLOGIN
// Fills and submits the portal login form using saved
// per-region credentials.
// ============================================================

// Writes a value into a form field the way a real keystroke would, so that
// framework-bound login forms (React / Vue / Knockout / Angular, which the
// Fortify portals use) actually register it. Assigning `.value` on its own
// does not fire the input/change events those frameworks listen for, so the
// page's model still thought the fields were empty and the submit did
// nothing even though the boxes looked filled.
function fillLoginField(field, value) {
  field.focus();
  const desc = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field),
    "value"
  );
  if (desc && typeof desc.set === "function") {
    desc.set.call(field, value);
  } else {
    field.value = value;
  }
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  field.dispatchEvent(new Event("blur", { bubbles: true }));
}

// Submits the login however the page is wired: click the button when it is
// enabled, otherwise ask the form to submit, and fall back to an Enter press.
function submitLoginForm(loginBtn, passField) {
  if (loginBtn && !loginBtn.disabled) {
    loginBtn.click();
    return;
  }
  const form = (passField && passField.form) || (loginBtn && loginBtn.form);
  if (form) {
    if (typeof form.requestSubmit === "function") {
      form.requestSubmit(loginBtn || undefined);
    } else {
      form.submit();
    }
    return;
  }
  if (passField) {
    ["keydown", "keypress", "keyup"].forEach((type) => {
      passField.dispatchEvent(
        new KeyboardEvent(type, {
          key: "Enter",
          code: "Enter",
          keyCode: 13,
          which: 13,
          bubbles: true,
        })
      );
    });
  }
}

async function autoLogin() {
  const originMap = {
    "admin.ams.fortify.com": ["amsemail", "amspass"],
    "admin.emea.fortify.com": ["emeaemail", "emeapass"],
    "admin.sgp.fortify.com": ["sgpemail", "sgppass"],
    "admin.apac.fortify.com": ["apacemail", "apacpass"],
    "admin.eu.fortify.com": ["euemail", "eupass"],
  };

  const hostname = window.location.hostname;
  const credentials = originMap[hostname];

  if (
    !credentials ||
    !/^https:\/\/admin\..*\.fortify\.com\/Login/.test(window.location.href)
  )
    return;

  const emailField = document.getElementById("loginEmail");
  const passField = document.getElementById("loginPassword");
  const loginBtn = document.getElementById("btnAdminLogin");

  if (!emailField || !passField || !loginBtn) {
    console.warn("Login form elements not found.");
    return;
  }

  // Passwords are stored encrypted; the background worker decrypts them.
  const getStoredData = (keys) =>
    new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ action: "getCredentials", keys }, (response) => {
        if (chrome.runtime.lastError || !response?.values) {
          reject(new Error(chrome.runtime.lastError?.message || response?.error || "No credentials"));
          return;
        }
        resolve(response.values);
      });
    });

  try {
    const storedData = await getStoredData(credentials);
    if (!storedData[credentials[0]] || !storedData[credentials[1]]) return;

    fillLoginField(emailField, storedData[credentials[0]] || "");
    fillLoginField(passField, storedData[credentials[1]] || "");

    // Let the page react to the input events (enable the button, clear
    // validation) before submitting.
    await new Promise((resolve) => setTimeout(resolve, 150));
    submitLoginForm(loginBtn, passField);
  } catch (err) {
    console.error("Auto-login failed:", err);
  }
}

// ============================================================
// STICK NAVIGATION BAR
// Pins the primary nav to the top of the page while scrolling.
// ============================================================

function stickCheckbox() {
  const currentUrl = window.location.href;

  // Define the URL pattern to match
  const urlPattern = /^https:\/\/admin\..*\.fortify\.com/;

  // Check if the current URL matches the pattern
  if (urlPattern.test(currentUrl)) {
    // Apply sticky positioning to the element with ID 'primary-nav'
    const navElement = document.getElementById("primary-nav");
    if (navElement) {
      navElement.setAttribute(
        "style",
        "position: sticky; position: -webkit-sticky; top: 0;",
      );
    }
  }
}

// ============================================================
// COPY SCAN NAME BUTTON
// Adds shortcut buttons to copy the scan ID / current URL.
// ============================================================

function scannameCheckbox() {
  chrome.storage.local.get(["scannameCheckboxEnabled"], (data) => {
    if (data.scannameCheckboxEnabled) {
      const currentUrl = window.location.href;

      const urlPattern =
        /^https:\/\/admin.*\.fortify\.com\/(Dynamic|DastAutomated)\/(Overview|Issues|EventLog|Task|Files|Notes|Tickets|Settings|DynamicScanJobLogs|Alerts).*/;

      if (urlPattern.test(currentUrl)) {
        // ============================
        // Copy Scan ID Button
        // ============================
        const scanBtn = document.createElement("a");
        scanBtn.href = "#";
        scanBtn.id = "namescan";
        scanBtn.title = "Copy Scan ID";
        scanBtn.innerHTML = '&nbsp;&nbsp;<i class="fa fa-copy"></i>';

        // ============================
        // Copy URL Button
        // ============================
        const urlBtn = document.createElement("a");
        urlBtn.href = "#";
        urlBtn.id = "copyurl";
        urlBtn.title = "Copy URL";
        urlBtn.innerHTML = '&nbsp;&nbsp;<i class="fa fa-link"></i>';

        // Insert buttons into the DOM
        const listItems = document.querySelectorAll("li");

        if (listItems.length > 7) {
          const targetElement = listItems[8].nextElementSibling;

          if (targetElement) {
            targetElement.appendChild(scanBtn);
            targetElement.appendChild(urlBtn);
          }
        }

        // ============================
        // Copy Scan ID
        // ============================
        scanBtn.addEventListener("click", (event) => {
          event.preventDefault();

          const breadcrumbElement = document.querySelector(".breadcrumb");

          if (breadcrumbElement) {
            const name = breadcrumbElement.innerText
              .replace(/\s+/g, " ")
              .trim();

            copyToClipboard(name);
            showAgentToast("Scan ID copied to clipboard.", "success");
          }
        });

        // ============================
        // Copy Current URL
        // ============================
        urlBtn.addEventListener("click", (event) => {
          event.preventDefault();

          copyToClipboard(window.location.href);
          showAgentToast("URL copied to clipboard.", "success");
        });
      }
    }
  });
}

// Utility function to copy text to clipboard
function copyToClipboard(text) {
  const input = document.createElement("input");

  document.body.appendChild(input);

  input.value = text;
  input.select();

  document.execCommand("copy");

  input.remove();
}

// ============================================================
// DYNAMIC SITE URL / DOMAIN + RESPONSE-DATE CHECK
// NOTE: this function isn't called anywhere in this file — its
// entry point (initial call with a hostname) presumably lives
// in another content script loaded alongside this one. Left
// untouched since removing it would be a functional change,
// not just cleanup.
// ============================================================

function checkurl(URLDomain) {
  let hostValue = "";
  let getdate2 = "";

  for (const span of document.querySelectorAll("span")) {
    const spanText = span.textContent.trim();

    if (!hostValue && spanText.includes("Host")) {
      const nextSpan = span.nextElementSibling;

      if (nextSpan && nextSpan.tagName.toLowerCase() === "span") {
        hostValue = nextSpan.textContent.trim().replace(/\s+/g, "");
        nextSpan.style.backgroundColor = "yellow";
      }
    }

    if (!getdate2 && spanText.includes("Date")) {
      const nextSpan = span.nextElementSibling;

      if (nextSpan && nextSpan.tagName.toLowerCase() === "span") {
        getdate2 = nextSpan.textContent.trim();
        nextSpan.style.backgroundColor = "yellow";
      }
    }

    if (hostValue && getdate2) break;
  }
  // checke to correctly capture the data host and date
  // console.log("Captured Host:", hostValue);
  // console.log("Captured Date:", getdate2);

  const getdate = document.getElementById("date1").innerText;
  const date1 = formatDateString(getdate);
  const date2 = formatDateString(getdate2);
  const date1g = new Date(date1);
  const date2g = new Date(date2);

  const results = date2g < date1g ? "out of date" : "up to date";
  const cc = date2g < date1g ? 1 : 0;

  const portPattern = /:\d+/;
  const requesthost = hostValue.replace(portPattern, "");
  const compdomain = document.getElementById("domainurlgen").innerText;
  const domainurl = document.getElementById("domainurldisplay");
  const datedisplay = document.getElementById("displayd");

  if (requesthost === compdomain) {
    domainurl.innerHTML = `Domain URL: ${URLDomain}<br>Matched`;
    domainurl.style.backgroundColor = "#28a745";
  } else {
    domainurl.innerHTML = `Domain URL: ${URLDomain}<br>Unmatched`;
    domainurl.style.backgroundColor = "#dc3545";
  }

  datedisplay.innerHTML = `Response date Status:<br>${results}`;
  datedisplay.style.backgroundColor = cc === 1 ? "#dc3545" : "#28a745";

  if (!document.body.dataset.vulnDataCheckurlBound) {
    document.body.dataset.vulnDataCheckurlBound = "true";

    document.addEventListener("click", async (event) => {
      const target = event.target.closest(".vuln-data");
      if (!target) return;

      const domainurl = document.getElementById("domainurldisplay");
      const datedisplay = document.getElementById("displayd");

      domainurl.innerHTML = `Domain URL: ${hostValue}<br>Loading...`;
      domainurl.style.backgroundColor = "#17a2b8";
      datedisplay.innerHTML = "Response date Status:<br>Loading...";
      datedisplay.style.backgroundColor = "#17a2b8";

      await new Promise((resolve) => setTimeout(resolve, 3000));
      await checkurl(hostValue);
    });
  }
}

function formatDateString(dateString) {
  const date = new Date(dateString);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const year = date.getFullYear();
  return `${month}/${day}/${year}`;
}

// ============================================================
// CHECK ALL DONE BUTTON
// Adds a button on the Tasks tab that checks every "done" box.
// ============================================================

function autoCheckbox() {
  chrome.storage.local.get(["autoCheckboxEnabled"], (data) => {
    if (data.autoCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Tasks.*/;
      if (urlPattern.test(currentUrl)) {
        // Get all elements with class names "value" and "caption"
        function setupButton(className, buttonId, clickHandler) {
          const buttons = document.getElementsByClassName(className);
          if (buttons.length > 0) {
            const button = buttons[0];
            button.setAttribute("id", buttonId);
            document.getElementById(buttonId).onclick = clickHandler;
          }
        }

        // Setup click handler for resume button
        setupButton("btn btn-primary resume-task-js", "refresh_button", () =>
          location.reload(),
        );

        // Setup click handler for take task button
        setupButton("btn btn-primary take-task-js", "refresh_button", () =>
          location.reload(),
        );

        // Create and add "Check All Done" button
        const checkAllButton = document.createElement("a");
        checkAllButton.setAttribute("href", "#");
        checkAllButton.setAttribute("id", "check_all_done");
        checkAllButton.setAttribute("title", "Check All Done");
        checkAllButton.innerHTML =
          '&nbsp;&nbsp;<i class="fa fa-check-square"></i>';
        const section = document.getElementsByClassName("section")[2];
        if (section && section.nextElementSibling) {
          section.nextElementSibling.appendChild(checkAllButton);
        }

        // Setup click handler for "Check All Done" button
        document.getElementById("check_all_done").onclick = () => {
          const doneCheckboxes = document.getElementsByClassName(
            "activity-done activity-checkbox",
          );
          Array.from(doneCheckboxes).forEach((checkbox) => {
            // Check if the checkbox is already checked
            if (!checkbox.checked) {
              checkbox.click();
            }
          });
        };
      }
    }
  });
}

// ============================================================
// HIDE PUBLISH SCAN BUTTON
// Removes the Publish button unless the assigned task is
// specifically a "Review" task.
// ============================================================

function reviewCheckbox() {
  chrome.storage.local.get(["reviewCheckboxEnabled"], (data) => {
    if (data.reviewCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/Dynamic\/(Overview|Tasks|Issues|Files|EventLog|Notes|Tickets|Settings|DynamicScanJobLogs|Alerts).*/;

      if (urlPattern.test(currentUrl)) {
        const matchtask = "Review";
        const element = document.getElementById("btnComplete");

        if (element) {
          // Ensure currentUrl is being used correctly
          if (
            /^https:\/\/admin\..*\.fortify\.com\/Dynamic\/Tasks\/.*/.test(
              currentUrl,
            )
          ) {
            const selectedTaskElement =
              document.getElementsByClassName("selected-task")[0];

            if (selectedTaskElement) {
              const taskname = selectedTaskElement.innerText
                .replace(/\s+/g, " ")
                .trim();

              if (taskname !== matchtask) {
                element.remove();
              }
            } else {
              element.remove();
            }
          } else {
            element.remove();
          }
        }
      }
    }
  });
}

// ============================================================
// DARK MODE
// ============================================================

function darkCheckbox() {
  chrome.storage.local.get("darkCheckboxEnabled", (data) => {
    if (
      data.darkCheckboxEnabled &&
      /^https:\/\/admin\..*\.fortify\.com/.test(window.location.href)
    ) {
      document.documentElement.setAttribute("color-scheme", "light dark");
    }
  });
}

// ============================================================
// SCANNING WINDOW CONVERSION
// Builds a Manila-time / original-timezone availability table
// from the scan's configured blackout schedule.
// ============================================================

function scanningwindow() {
  chrome.storage.local.get(["windowCheckboxEnabled"], (data) => {
    if (!data.windowCheckboxEnabled) return;

    const currentUrl = window.location.href;
    const urlPattern =
      /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Overview.*/;
    if (!urlPattern.test(currentUrl)) return;

    const days = [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ];

    const timezoneText =
      document.querySelector(
        "#tab-settings > div > div > div:nth-child(2) > div > dl > dt:nth-child(3)",
      )?.innerText || "";

    const utcOffsetMatch = timezoneText.match(/UTC([+-])(\d{2}):?(\d{2})?/);
    if (!utcOffsetMatch) {
      alert("Could not detect timezone offset.");
      return;
    }

    const [, sign, hours, minutes = "0"] = utcOffsetMatch;
    const sourceOffset =
      (parseInt(hours) * 60 + parseInt(minutes)) * (sign === "+" ? 1 : -1);
    const manilaOffset = 8 * 60;
    const offsetDiff = manilaOffset - sourceOffset;

    function to12Hr(mins) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      const ampm = h >= 12 ? "PM" : "AM";
      const hour12 = h % 12 === 0 ? 12 : h % 12;
      return `${hour12}:${m.toString().padStart(2, "0")} ${ampm}`;
    }

    function convertRange(hourIndex, offset) {
      const start = ((hourIndex - 1) * 60 + offset + 1440) % 1440;
      const end = (start + 60) % 1440;
      return `${to12Hr(start)} - ${to12Hr(end)}`;
    }

    function buildHourRanges(statusArray) {
      const ranges = [];
      let start = null;
      for (let i = 1; i <= 24; i++) {
        if (statusArray[i]) {
          if (start === null) start = i;
        } else {
          if (start !== null) {
            ranges.push([start, i]);
            start = null;
          }
        }
      }
      if (start !== null) ranges.push([start, 25]);
      return ranges;
    }

    function formatRanges(ranges, offset) {
      return ranges
        .map(([start, end]) => {
          const startStr = convertRange(start, offset);
          const endStr = convertRange(end - 1, offset).split(" - ")[1];
          return `${startStr.split(" - ")[0]} to ${endStr}`;
        })
        .join("<br>");
    }

    const headerTitle = document.createElement("h3");
    headerTitle.textContent = `🕓 Weekly Time Availability Summary (from ${utcOffsetMatch[0]} to UTC+08:00 Manila Time)`;
    headerTitle.style.fontFamily = "Montserrat, sans-serif";
    headerTitle.style.marginTop = "15px";
    headerTitle.style.marginBottom = "5px";
    headerTitle.style.color = "#2c3e50";

    const hr = document.createElement("hr");
    hr.style.marginTop = "0px";
    hr.style.border = "none";
    hr.style.borderTop = "2px solid #ccc";

    const containerBox = document.createElement("div");
    containerBox.style.fontFamily = "Montserrat, sans-serif";
    containerBox.style.marginTop = "10px";
    containerBox.style.width = "100%";
    containerBox.style.border = "1px solid #ddd";
    containerBox.style.borderRadius = "8px";
    containerBox.style.boxShadow = "0 2px 10px rgba(0, 0, 0, 0.05)";
    containerBox.style.overflow = "hidden";

    const headerRow = document.createElement("div");
    headerRow.style.display = "flex";
    headerRow.style.backgroundColor = "#007bff";
    headerRow.style.color = "white";
    headerRow.style.padding = "12px 10px";
    headerRow.style.fontWeight = "bold";

    [
      "Day",
      "Manila Time Availability (UTC+08:00)",
      "Manila Time Blackout (UTC+08:00)",
      `Original Timezone Availability (${utcOffsetMatch[0]})`,
      `Original Timezone Blackout (${utcOffsetMatch[0]})`,
    ].forEach((text) => {
      const cell = document.createElement("div");
      cell.style.flex = "1";
      cell.textContent = text;
      headerRow.appendChild(cell);
    });

    containerBox.appendChild(headerRow);

    days.forEach((day, index) => {
      const allDayCheckbox = document.querySelector(
        `input[name="Config.${day}[0]"]`,
      );
      const availability = [];

      if (allDayCheckbox?.checked) {
        for (let i = 1; i <= 24; i++) availability[i] = true;
      } else {
        for (let i = 1; i <= 24; i++) {
          const input = document.querySelector(
            `input[name="Config.${day}[${i}]"]`,
          );
          availability[i] = input?.checked || false;
        }
      }

      const isAllDay = allDayCheckbox?.checked;
      const unavailable = availability.map((v) => !v);

      const manilaAvail = isAllDay
        ? "<span style='color: green; font-weight: 600;'>All Day</span>"
        : buildHourRanges(availability).length === 0
          ? "<span style='color: gray;'>N/A</span>"
          : `<div style='background-color: #e8f5e9; padding: 5px; border-radius: 4px; color: #2e7d32;'>${formatRanges(
              buildHourRanges(availability),
              offsetDiff,
            )}</div>`;

      const manilaBlack = isAllDay
        ? "<span style='color: gray;'>N/A</span>"
        : `<div style='background-color: #ffebee; padding: 5px; border-radius: 4px; color: #c62828;'>${formatRanges(
            buildHourRanges(unavailable),
            offsetDiff,
          )}</div>`;

      const origAvail = isAllDay
        ? "<span style='color: green; font-weight: 600;'>All Day</span>"
        : buildHourRanges(availability).length === 0
          ? "<span style='color: gray;'>N/A</span>"
          : formatRanges(buildHourRanges(availability), 0);

      const origBlack = isAllDay
        ? "<span style='color: gray;'>N/A</span>"
        : `<span style='color: red;'>${formatRanges(
            buildHourRanges(unavailable),
            0,
          )}</span>`;

      const row = document.createElement("div");
      row.style.display = "flex";
      row.style.padding = "12px 10px";
      row.style.backgroundColor = index % 2 === 0 ? "#fdfdfd" : "#f3f7fc";
      row.style.borderTop = "1px solid #eee";

      [day, manilaAvail, manilaBlack, origAvail, origBlack].forEach(
        (html, i) => {
          const cell = document.createElement("div");
          cell.style.flex = "1";
          cell.innerHTML = html;
          row.appendChild(cell);
        },
      );

      containerBox.appendChild(row);
    });

    const container = document.querySelector(
      "#tab-settings > div > div > div:nth-child(2) > div",
    );
    if (container) {
      container.appendChild(headerTitle);
      container.appendChild(hr);
      container.appendChild(containerBox);
    } else {
      console.error("Target container not found.");
    }
  });
}

// ============================================================
// AUTO TASK LOG
// On the Task Queue page, logs any task with a "Work Task"
// action button into today's task list (deduped by scan name
// + task name) for the Today's Tasks table in the popup.
//
// NOTE: an earlier, unused version of this function (matching
// tasks by assignee name against the saved "fullname" instead
// of the "Work Task" button) previously sat above this one.
// Since JS lets a later function declaration silently replace
// an earlier one with the same name, that first version could
// never actually run — it's removed here as dead code; this
// version's behavior is unchanged.
// ============================================================

function autoTaskLog() {
  // ⚠️ This content script runs at document_idle (see manifest.json),
  // which Chrome typically fires AFTER window's "load" event has already
  // happened. Waiting on window.addEventListener("load", ...) here meant
  // this callback was registered for an event that already fired and
  // would never fire again — so the scan below silently never ran. Other
  // functions on this same page (colorCodedTask, etc. in queue.js) query
  // .task-tile elements directly with no such wait, confirming the tiles
  // are already present in the DOM by the time this script executes.
  const run = () => {
    if (!window.location.pathname.includes("/Task/Queue")) return;

    const todayKey = new Date().toISOString().split("T")[0];

    const portal = (() => {
      const match = window.location.hostname.match(
        /admin\.(.*?)\.fortify\.com/,
      );
      return match ? match[1].toUpperCase() : "UNKNOWN";
    })();

    const taskTiles = document.querySelectorAll(".task-tile");
    const tasks = [];

    taskTiles.forEach((tile) => {
      const taskNameEl = tile.querySelector(".task-tile-name .value");
      const scanLinkEl = tile.querySelector(
        "div.task-tile-info-container > div.task-col.secondary > div.task-tile-scan > span.value > a",
      );

      // ✅ Look for "Work Task" button text
      const workTaskBtn = tile.querySelector(
        "div.task-tile-action-container > div:nth-child(2) > a",
      );

      if (
        taskNameEl &&
        scanLinkEl &&
        workTaskBtn &&
        workTaskBtn.innerText.trim() === "Work Task"
      ) {
        const scanName = scanLinkEl.innerText.trim();

        tasks.push({
          scanName: scanName,
          portal: portal,
          taskName: taskNameEl.textContent.trim(),
        });
      }
    });

    if (tasks.length === 0) {
      console.log("📭 No tasks with 'Work Task' found.");
      return;
    }

    chrome.storage.local.get([todayKey], (result) => {
      const existing = result[todayKey] || [];
      const existingKeys = existing.map(
        (t) =>
          `${t.scanName.trim().toLowerCase()}|${t.taskName
            .trim()
            .toLowerCase()}`,
      );

      const newUnique = tasks.filter((task) => {
        const key = `${task.scanName.trim().toLowerCase()}|${task.taskName
          .trim()
          .toLowerCase()}`;
        return !existingKeys.includes(key);
      });

      const updated = [...existing, ...newUnique];

      chrome.storage.local.set({ [todayKey]: updated }, () => {
        console.log("✅ Logged tasks with 'Work Task':", updated);
      });
    });
  };

  if (document.readyState === "complete") {
    run();
  } else {
    window.addEventListener("load", run);
  }
}

// =========================
// Highlight Function
// =========================

// ============================================================
// PAGE ENTRY POINT
// Reads every plugin toggle once and runs whichever features
// are enabled. Most of the called functions (colorCodedTask,
// AssessmentTypeFilter, filterTask, blackout, copycreds,
// testersCheckbox, defaultsetCheckbox, urlCheckbox, insertTabs,
// stickCheckbox2, issuevalidCheckbox, scrollbar,
// duplicateCheckbox, vulnhighlight, oosCheckbox, alignCheckbox,
// agentCheckbox, vmdisplayCheckbox, machineCheckbox,
// noteCheckbox, prioCheckbox) aren't defined in this file —
// they're expected to come from other content scripts loaded
// alongside this one.
// ============================================================

function updatePage() {
  chrome.storage.local.get(
    [
      "fonstylepage",
      "colorprep1",
      "colormon1",
      "colorq11",
      "colorauth1",
      "colorbl1",
      "colorac1",
      "coloriv1",
      "colorq21",
      "colorrev1",
      "colorrem11",
      "colorrem21",
      "colorwork1",
      "colorqw1",
      "colorda1",
      "username",
      "shift",
      "location",
      "windowCheckboxEnabled",
      "portalCheckboxEnabled",
      "autologinCheckboxEnabled",
      "darkCheckboxEnabled",
      "filterbyAt",
      "filterbyEnabled",
      "colorCodedTaskEnabled",
      "blackoutEnabled",
      "agentCheckboxEnabled",
      "reviewCheckboxEnabled",
      "autoCheckboxEnabled",
      "formauthCheckboxEnabled",
      "alignCheckboxEnabled",
      "oosCheckboxEnabled",
      "scrollbarvEnabled",
      "duplicateCheckboxEnabled",
      "highlightvulnCheckboxEnabled",
      "issuevalidCheckboxEnabled",
      "stickCheckbox2Enabled",
      "urlCheckboxEnabled",
      "scannameCheckboxEnabled",
      "prioCheckboxEnabled",
      "testersCheckboxEnabled",
      "vmdisplayCheckboxEnabled",
      "stickCheckboxEnabled",
      "machineCheckboxEnabled",
      "defaultsetCheckboxEnabled",
      "noteCheckboxEnabled",
    ],
    (data) => {
      if (data.colorCodedTaskEnabled) colorCodedTask();
      if (data.filterbyAt) AssessmentTypeFilter();
      if (data.filterbyEnabled) filterTask();
      if (data.blackoutEnabled) blackout();
      if (data.formauthCheckboxEnabled) copycreds();
      if (data.windowCheckboxEnabled) scanningwindow();
      if (data.prioCheckboxEnabled) prioCheckbox();
      if (data.testersCheckboxEnabled) testersCheckbox();
      if (data.stickCheckboxEnabled) stickCheckbox();
      if (data.defaultsetCheckboxEnabled) defaultsetCheckbox();
      if (data.scannameCheckboxEnabled) scannameCheckbox();
      if (data.urlCheckboxEnabled) urlCheckbox();
      if (data.autologinCheckboxEnabled) autoLogin();
      if (data.portalCheckboxEnabled) insertTabs();
      if (data.stickCheckbox2Enabled) stickCheckbox2();
      if (data.issuevalidCheckboxEnabled) issuevalidCheckbox();
      if (data.scrollbarvEnabled) scrollbar();
      if (data.duplicateCheckboxEnabled) duplicateCheckbox();
      if (data.highlightvulnCheckboxEnabled) vulnhighlight();
      if (data.oosCheckboxEnabled) oosCheckbox();
      if (data.alignCheckboxEnabled) alignCheckbox();
      if (data.autoCheckboxEnabled) autoCheckbox();
      if (data.reviewCheckboxEnabled) reviewCheckbox();
      if (data.agentCheckboxEnabled) agentCheckbox();
      if (data.darkCheckboxEnabled) darkCheckbox();
      if (data.vmdisplayCheckboxEnabled) vmdisplayCheckbox();
      if (data.machineCheckboxEnabled) machineCheckbox();
      if (data.noteCheckboxEnabled) noteCheckbox();
    },
  );
  fontAppliedOnce = true;
  changeFont();
  handleAutoRefresh();
}

// ============================================================
// LICENSE / FINGERPRINT GATE
// Nothing above this point runs any actual portal feature —
// updatePage() and autoTaskLog() are the entry points for every
// plugin in this file. Gate them behind LicenseGuard (from
// auth.js) so an unregistered machine fingerprint never gets to
// execute real functionality, it only ever sees the locked
// banner and a prompt to activate.
// ============================================================

async function runIfLicensed() {
  const licensed = await LicenseGuard.isLicensed();

  if (!licensed) {
    LicenseGuard.showLockedBanner();
    return;
  }

  const banner = document.getElementById("__fod-locked__");
  if (banner) banner.remove();

  updatePage();
  autoTaskLog();
}

// Apply transformations when the content script is loaded
runIfLicensed();

// Re-check whenever the license/fingerprint state changes (e.g. an
// admin removes this fingerprint from the allowlist, or license
// storage gets edited) so access is revoked without waiting for the
// next full page navigation.
if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (
      changes.licenseActivated ||
      changes.activatedFingerprint ||
      changes.licenseToken ||
      changes.allowedFingerprints
    ) {
      runIfLicensed();
    }
  });
}

// ============================================================
// AFTER AN UPDATE RELOAD
// When the extension is reloaded to finish an update (see background.js),
  // scripts already
// running in open portal pages are cut off from it and stop working. Tell
// the user once, instead of leaving the page silently half-working.
// ============================================================

(function watchForExtensionReload() {
  const timer = setInterval(() => {
    if (chrome.runtime?.id) return;
    clearInterval(timer);
    if (document.getElementById("__portal-ext-updated__")) return;

    const bar = document.createElement("div");
    bar.id = "__portal-ext-updated__";
    bar.style.cssText = `
      position: fixed; bottom: 16px; right: 16px; z-index: 999999;
      background: #198754; color: white; padding: 10px 14px;
      border-radius: 8px; font: 14px sans-serif;
      box-shadow: 0 2px 10px rgba(0,0,0,0.3);
    `;
    bar.textContent = "Portal Extension was updated. Refresh this page to keep using it. ";

    const btn = document.createElement("button");
    btn.textContent = "Refresh";
    btn.style.cssText = "margin-left: 8px; padding: 4px 10px; cursor: pointer;";
    btn.addEventListener("click", () => location.reload());
    bar.appendChild(btn);

    document.body.appendChild(bar);
  }, 10000);
})();
