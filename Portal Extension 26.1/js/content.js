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
// Applies the saved font family to the portal pages.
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
  '[id^="__pe"]', '[id^="__pe"] *',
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
  if (!/^https:\/\/[^/]+/.test(window.location.href)) return;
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
// portal uses) actually register it. Assigning `.value` on its own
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
  // The popup stores one login per site key (amsemail / amspass, ...).
  await PortalSites.ready;
  const site = PortalSites.current();
  const credentials = site ? [`${site.key}email`, `${site.key}pass`] : null;

  if (
    !credentials ||
    !/^https:\/\/[^/]+\/Login/.test(window.location.href)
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
  const urlPattern = /^https:\/\/[^/]+/;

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
        /^https:\/\/[^/]+\/(Dynamic|DastAutomated)\/(Overview|Issues|EventLog|Task|Files|Notes|Tickets|Settings|DynamicScanJobLogs|Alerts).*/;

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
// CHECK ALL DONE BUTTON
// Adds a button on the Tasks tab that checks every "done" box.
// ============================================================

function autoCheckbox() {
  chrome.storage.local.get(["autoCheckboxEnabled"], (data) => {
    if (data.autoCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/[^/]+\/(Dynamic|DastAutomated)\/Tasks.*/;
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
        /^https:\/\/[^/]+\/Dynamic\/(Overview|Tasks|Issues|Files|EventLog|Notes|Tickets|Settings|DynamicScanJobLogs|Alerts).*/;

      if (urlPattern.test(currentUrl)) {
        const matchtask = "Review";
        const element = document.getElementById("btnComplete");

        if (element) {
          // Ensure currentUrl is being used correctly
          if (
            /^https:\/\/[^/]+\/Dynamic\/Tasks\/.*/.test(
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
      /^https:\/\/[^/]+/.test(window.location.href)
    ) {
      document.documentElement.setAttribute("color-scheme", "light dark");
    }
  });
}

// ============================================================
// SCANNING WINDOW CONVERSION
// Shows the scan's schedule as a week timeline in Manila time
// (or the scan's own time zone), with the current status.
// ============================================================

function scanningwindow() {
  chrome.storage.local.get(["windowCheckboxEnabled"], (data) => {
    if (!data.windowCheckboxEnabled) return;

    const currentUrl = window.location.href;
    const urlPattern =
      /^https:\/\/[^/]+\/(Dynamic|DastAutomated)\/Overview.*/;
    if (!urlPattern.test(currentUrl)) return;

    const container = document.querySelector(
      "#tab-settings > div > div > div:nth-child(2) > div",
    );
    if (!container) {
      console.error("Target container not found.");
      return;
    }

    const timezoneText =
      document.querySelector(
        "#tab-settings > div > div > div:nth-child(2) > div > dl > dt:nth-child(3)",
      )?.innerText || "";

    const utcOffsetMatch = timezoneText.match(/UTC([+-])(\d{2}):?(\d{2})?/);
    if (!utcOffsetMatch) {
      alert("Could not detect timezone offset.");
      return;
    }

    const [, sign, hours, minutes = "00"] = utcOffsetMatch;
    const sourceOffset =
      (parseInt(hours, 10) * 60 + parseInt(minutes, 10)) *
      (sign === "+" ? 1 : -1);
    const MANILA_OFFSET = 8 * 60;
    const offsetDiff = MANILA_OFFSET - sourceOffset;
    const sourceLabel = `UTC${sign === "+" ? "+" : "−"}${hours}:${minutes.padStart(2, "0")}`;

    const DAY = 1440;
    const WEEK = 7 * DAY;
    const DAYS = [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ];
    const SHORT = DAYS.map((d) => d.slice(0, 3));
    const mod = (n, m) => ((n % m) + m) % m;

    // ---- Read the schedule (scan time zone) --------------------
    // Checkbox [0] = all day; [1]..[24] = the hours 12 AM-1 AM ... 11 PM-12 AM.
    // Intervals are [start, end) minutes from Monday 12:00 AM.
    const sourceIntervals = [];
    DAYS.forEach((day, d) => {
      const allDay = document.querySelector(`input[name="Config.${day}[0]"]`)
        ?.checked;
      for (let i = 1; i <= 24; i++) {
        const on =
          allDay ||
          document.querySelector(`input[name="Config.${day}[${i}]"]`)
            ?.checked;
        if (on) sourceIntervals.push([d * DAY + (i - 1) * 60, d * DAY + i * 60]);
      }
    });

    // Merge touching/overlapping intervals within one week (no wrap).
    function mergeLinear(list) {
      const sorted = list
        .filter(([s, e]) => e > s)
        .sort((a, b) => a[0] - b[0]);
      const out = [];
      for (const [s, e] of sorted) {
        const last = out[out.length - 1];
        if (last && s <= last[1]) last[1] = Math.max(last[1], e);
        else out.push([s, e]);
      }
      return out;
    }

    // Shift by `shift` minutes and wrap around the week, splitting at the edge.
    function shiftIntervals(list, shift) {
      const out = [];
      for (const [s, e] of list) {
        const ns = mod(s + shift, WEEK);
        const ne = ns + (e - s);
        if (ne <= WEEK) out.push([ns, ne]);
        else out.push([ns, WEEK], [0, ne - WEEK]);
      }
      return mergeLinear(out);
    }

    // Join the last and first interval when they meet at the week edge,
    // so "Sat 9:00 AM → Mon 9:00 PM" stays one window.
    function mergeCircular(linear) {
      if (linear.length > 1) {
        const first = linear[0];
        const last = linear[linear.length - 1];
        if (first[0] === 0 && last[1] === WEEK) {
          return [...linear.slice(1, -1), [last[0], WEEK + first[1]]];
        }
      }
      return linear.map((r) => r.slice());
    }

    // ---- Formatting -------------------------------------------
    function fmtClock(mins) {
      const m = mod(mins, DAY);
      const h = Math.floor(m / 60);
      const ampm = h >= 12 ? "PM" : "AM";
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12}:${String(m % 60).padStart(2, "0")} ${ampm}`;
    }
    const dayOf = (mins) => SHORT[Math.floor(mod(mins, WEEK) / DAY)];
    // An end time of exactly midnight belongs to the day before it.
    const endDayOf = (mins) => dayOf(mins - 1);
    const fmtAt = (mins) => `${dayOf(mins)} ${fmtClock(mins)}`;
    const fmtEnd = (mins) => `${endDayOf(mins)} ${fmtClock(mins)}`;

    function fmtDuration(mins) {
      const d = Math.floor(mins / DAY);
      const h = Math.floor((mins % DAY) / 60);
      const m = mins % 60;
      return [d ? `${d}d` : "", `${h}h`, `${m}m`].filter(Boolean).join(" ");
    }

    // ---- Views: Manila time or the scan's own time zone ---------
    const views = {
      manila: {
        label: "Manila",
        long: "Manila time (UTC+08:00)",
        utc: MANILA_OFFSET,
        shift: offsetDiff,
      },
      source: {
        label: sourceLabel,
        long: `the scan's time zone (${sourceLabel})`,
        utc: sourceOffset,
        shift: 0,
      },
    };
    for (const v of Object.values(views)) {
      v.linear = shiftIntervals(sourceIntervals, v.shift);
      v.windows = mergeCircular(v.linear);
    }
    const otherOf = (key) => (key === "manila" ? "source" : "manila");
    // Same moment, expressed in the other view's week.
    const toOther = (key, mins) =>
      key === "manila" ? mins - offsetDiff : mins + offsetDiff;

    function nowIn(view) {
      const t = new Date(Date.now() + view.utc * 60000);
      return (
        mod(t.getUTCDay() - 1, 7) * DAY + t.getUTCHours() * 60 + t.getUTCMinutes()
      );
    }

    function dayRanges(view, d) {
      const lo = d * DAY;
      const hi = lo + DAY;
      return view.linear
        .map(([s, e]) => [Math.max(s, lo), Math.min(e, hi)])
        .filter(([s, e]) => e > s);
    }
    function complement(ranges, lo, hi) {
      const out = [];
      let cur = lo;
      for (const [s, e] of ranges) {
        if (s > cur) out.push([cur, s]);
        cur = Math.max(cur, e);
      }
      if (cur < hi) out.push([cur, hi]);
      return out;
    }
    const rangeText = ([s, e]) => `${fmtClock(s)} – ${fmtClock(e)}`;

    function summaryLines(view) {
      const w = view.windows;
      if (!w.length) return ["No scanning window"];
      if (w.length === 1 && w[0][1] - w[0][0] >= WEEK) return ["All week"];
      const lines = [];
      let group = null;
      for (const [s, e] of w) {
        const sameDay = dayOf(s) === endDayOf(e) && e - s < DAY;
        if (sameDay) {
          const times = rangeText([s, e]);
          const d = Math.floor(s / DAY);
          if (group && group.times === times && group.last === d - 1) {
            group.last = d;
            continue;
          }
          if (group) lines.push(group);
          group = { times, first: d, last: d };
        } else {
          if (group) lines.push(group);
          group = null;
          lines.push({ text: `${fmtAt(s)} → ${fmtEnd(e)}` });
        }
      }
      if (group) lines.push(group);
      return lines.map((g) => {
        if (g.text) return g.text;
        const days =
          g.first === g.last
            ? SHORT[g.first]
            : `${SHORT[g.first]}${g.last - g.first > 1 ? "–" : ", "}${SHORT[g.last]}`;
        return `${days} ${g.times}`;
      });
    }

    // ---- Styles -------------------------------------------------
    if (!document.getElementById("pe-sw-style")) {
      const style = document.createElement("style");
      style.id = "pe-sw-style";
      style.textContent = `
.pe-sw{font-family:Montserrat,"Segoe UI",Roboto,Arial,sans-serif;color:#1f2937;background:#fff;border:1px solid #dfe3ea;border-radius:10px;box-shadow:0 2px 10px rgba(0,0,0,.05);margin-top:15px;overflow:hidden;font-size:13px;line-height:1.4}
.pe-sw *{box-sizing:border-box}
.pe-sw-head{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:12px 16px;border-bottom:1px solid #eef0f4}
.pe-sw-head h3{margin:0;font-size:16px;font-weight:700;color:#1f2937;font-family:inherit}
.pe-sw-sub{color:#6b7280;font-size:12.5px}
.pe-sw-spacer{flex:1}
.pe-sw-seg{display:inline-flex;border:1px solid #d1d5db;border-radius:7px;overflow:hidden}
.pe-sw-seg button,.pe-sw-btn{font:inherit;font-size:12.5px;border:0;background:#fff;color:#374151;padding:6px 12px;cursor:pointer;margin:0}
.pe-sw-seg button+button{border-left:1px solid #d1d5db}
.pe-sw-seg button.on{background:#0b6bcb;color:#fff;font-weight:600}
.pe-sw-btn{border:1px solid #d1d5db;border-radius:7px}
.pe-sw-btn:hover,.pe-sw-seg button:not(.on):hover{background:#f3f4f6}
.pe-sw-toggle{width:30px;padding:6px 0;text-align:center}
.pe-sw.collapsed .pe-sw-body{display:none}
.pe-sw.collapsed .pe-sw-head{border-bottom:0}
.pe-sw.allweek .pe-sw-body>:not(.pe-sw-status),.pe-sw.allweek .pe-sw-seg,.pe-sw.allweek .pe-sw-btn:not(.pe-sw-toggle){display:none}
.pe-sw.allweek .pe-sw-status{margin-bottom:14px}
.pe-sw-status{display:flex;align-items:center;gap:14px;margin:14px 16px 4px;padding:12px 14px;border-radius:8px;border:1px solid}
.pe-sw-status.no{background:#fdecec;border-color:#f5c2c2}
.pe-sw-status.ok{background:#e8f7ee;border-color:#b6e3c6}
.pe-sw-status.none{background:#f3f4f6;border-color:#e5e7eb}
.pe-sw-ico{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:700;font-size:16px}
.no .pe-sw-ico{background:#e5484d}.ok .pe-sw-ico{background:#22a355}.none .pe-sw-ico{background:#9ca3af}
.pe-sw-title{font-size:14.5px;font-weight:700}
.no .pe-sw-title{color:#b42318}.ok .pe-sw-title{color:#157f3c}.none .pe-sw-title{color:#374151}
.pe-sw-meta{font-size:12.5px;color:#6b7280;margin-top:2px}
.pe-sw-meta b{color:#1f2937}
.pe-sw-next{margin-left:auto;text-align:right;font-size:12.5px;color:#6b7280}
.pe-sw-next strong{display:block;font-size:14.5px}
.no .pe-sw-next strong{color:#157f3c}.ok .pe-sw-next strong{color:#b42318}
.pe-sw-grid{margin:26px 16px 6px}
.pe-sw-row{display:grid;grid-template-columns:96px 1fr 200px;align-items:center;column-gap:12px;min-height:30px}
.pe-sw-day{font-weight:600;color:#374151}
.pe-sw-day small{display:block;font-weight:400;color:#9ca3af;font-size:11px;margin-top:-2px}
.pe-sw-row.today .pe-sw-day{color:#0b6bcb}
.pe-sw-track{position:relative;display:grid;grid-template-columns:repeat(24,1fr);gap:2px}
.pe-sw-hours .pe-sw-track div{grid-column:span 3;font-size:10.5px;color:#9ca3af;padding-bottom:3px;white-space:nowrap}
.pe-sw-cell{height:22px;border-radius:3px;background:#f2b8b8;cursor:default}
.pe-sw-cell.ok{background:#34c46a}
.pe-sw-cell:hover{outline:2px solid #1f2937;outline-offset:-1px}
.pe-sw-ranges{font-size:12px;color:#4b5563}
.pe-sw-now{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:#0b6bcb;pointer-events:none}
.pe-sw-nowlabel{position:absolute;top:-18px;transform:translateX(-50%);font-size:11px;font-weight:700;color:#0b6bcb;white-space:nowrap;background:#fff;padding:0 4px;pointer-events:none}
.pe-sw-table{margin:14px 16px 6px;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;width:calc(100% - 32px);border-collapse:separate;border-spacing:0}
.pe-sw-table th{background:#f3f6fa;text-align:left;padding:8px 12px;font-size:12.5px;color:#374151}
.pe-sw-table td{padding:8px 12px;border-top:1px solid #eef0f4;vertical-align:top}
.pe-sw-table td.ok{color:#157f3c}.pe-sw-table td.no{color:#b42318}
.pe-sw-foot{display:flex;align-items:center;flex-wrap:wrap;gap:16px;padding:10px 16px 14px;font-size:12.5px;color:#4b5563;border-top:1px solid #eef0f4;margin-top:8px}
.pe-sw-lg{display:inline-flex;align-items:center;gap:6px}
.pe-sw-lg i{width:14px;height:10px;border-radius:2px;display:inline-block}
.pe-sw-summary{margin-left:auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.pe-sw-summary code{background:#f3f4f6;padding:3px 7px;border-radius:5px;font-family:inherit;font-size:12.5px;color:#1f2937}
.pe-sw-copy{border:0;background:none;color:#0b6bcb;font:inherit;font-weight:600;cursor:pointer;padding:0 2px}
.pe-sw-tip{position:fixed;z-index:2147483647;background:#111827;color:#fff;font:12px/1.5 Montserrat,"Segoe UI",Arial,sans-serif;padding:8px 10px;border-radius:6px;box-shadow:0 6px 18px rgba(0,0,0,.25);white-space:nowrap;pointer-events:none}
.pe-sw-tip b.ok{color:#86efac}.pe-sw-tip b.no{color:#fca5a5}
`;
      document.head.appendChild(style);
    }

    // ---- Card ---------------------------------------------------
    document.getElementById("pe-sw-card")?.remove();
    document.querySelectorAll(".pe-sw-tip").forEach((t) => t.remove());

    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };

    const card = el("div", "pe-sw");
    card.id = "pe-sw-card";

    const head = el("div", "pe-sw-head");
    head.append(el("span", null, "🕓"), el("h3", null, "Scanning window"));
    const sub = el("span", "pe-sw-sub");
    head.append(sub, el("span", "pe-sw-spacer"));
    const seg = el("span", "pe-sw-seg");
    const segBtns = {};
    for (const key of ["manila", "source"]) {
      const b = el("button", null, views[key].label);
      b.type = "button";
      b.addEventListener("click", () => {
        state.view = key;
        render();
      });
      segBtns[key] = b;
      seg.append(b);
    }
    const tableBtn = el("button", "pe-sw-btn", "Table view");
    tableBtn.type = "button";
    tableBtn.addEventListener("click", () => {
      state.table = !state.table;
      render();
    });
    const collapseBtn = el("button", "pe-sw-btn pe-sw-toggle", "▾");
    collapseBtn.type = "button";
    collapseBtn.title = "Collapse";
    collapseBtn.addEventListener("click", () => {
      const c = card.classList.toggle("collapsed");
      collapseBtn.textContent = c ? "▸" : "▾";
      collapseBtn.title = c ? "Expand" : "Collapse";
    });
    head.append(seg, tableBtn, collapseBtn);

    const body = el("div", "pe-sw-body");
    const status = el("div", "pe-sw-status");
    const main = el("div");
    const foot = el("div", "pe-sw-foot");
    body.append(status, main, foot);
    card.append(head, body);

    const tip = el("div", "pe-sw-tip");
    tip.hidden = true;
    document.body.appendChild(tip);

    const state = { view: "manila", table: false };

    function isAllowed(view, mins) {
      const m = mod(mins, WEEK);
      return view.linear.some(([s, e]) => m >= s && m < e);
    }

    function renderStatus() {
      const key = state.view;
      const view = views[key];
      const other = views[otherOf(key)];
      const now = nowIn(view);
      status.replaceChildren();
      const w = view.windows;
      const left = el("div");
      const ico = el("div", "pe-sw-ico");
      const meta = el("div", "pe-sw-meta");
      meta.append(
        `${fmtAt(now)} ${view.label} = `,
        el("b", null, fmtAt(toOther(key, now))),
        ` ${other.label}`,
      );

      if (!w.length) {
        status.className = "pe-sw-status none";
        ico.textContent = "–";
        left.append(el("div", "pe-sw-title", "No scanning window is set"), meta);
        status.append(ico, left);
        return;
      }
      const full = w.length === 1 && w[0][1] - w[0][0] >= WEEK;
      card.classList.toggle("allweek", full);
      if (full) {
        // Every hour is allowed: there is no window to show.
        status.className = "pe-sw-status ok";
        ico.textContent = "✓";
        left.append(
          el("div", "pe-sw-title", "No scanning window"),
          el("div", "pe-sw-meta", "Scanning is allowed at any time, all week. There are no blackout hours."),
        );
        status.append(ico, left);
        return;
      }
      const allowed = isAllowed(view, now);
      status.className = `pe-sw-status ${allowed ? "ok" : "no"}`;
      ico.textContent = allowed ? "✓" : "⛔";
      left.append(
        el(
          "div",
          "pe-sw-title",
          allowed
            ? "Scanning is allowed now"
            : "Blackout now — scanning is not allowed",
        ),
        meta,
      );
      status.append(ico, left);

      const next = el("div", "pe-sw-next");
      // Distance forward from now to a point in the week.
      const ahead = (t) => mod(t - now, WEEK) || WEEK;
      if (allowed) {
        const cur = w.find(([s, e]) =>
          [now, now + WEEK].some((n) => n >= s && n < e),
        );
        const end = cur[1];
        next.append(
          "Window closes",
          el(
            "strong",
            null,
            `${fmtEnd(end)} ${view.label} · in ${fmtDuration(ahead(end))}`,
          ),
          `${other.label}: ${fmtEnd(toOther(key, end))}`,
        );
      } else {
        const nxt = w
          .slice()
          .sort((a, b) => ahead(a[0]) - ahead(b[0]))[0];
        next.append(
          "Next window opens",
          el(
            "strong",
            null,
            `${fmtAt(nxt[0])} ${view.label} · in ${fmtDuration(ahead(nxt[0]))}`,
          ),
          `runs until ${fmtEnd(nxt[1])} (${fmtDuration(nxt[1] - nxt[0])})`,
        );
      }
      status.append(next);
    }

    function cellTip(key, d, h) {
      const view = views[key];
      const other = views[otherOf(key)];
      const lo = d * DAY + h * 60;
      const hi = lo + 60;
      const on = dayRanges(view, d)
        .map(([s, e]) => [Math.max(s, lo), Math.min(e, hi)])
        .filter(([s, e]) => e > s);
      const parts = [
        ...on.map((r) => ["ok", r]),
        ...complement(on, lo, hi).map((r) => ["no", r]),
      ].sort((a, b) => a[1][0] - b[1][0]);
      return parts
        .map(([cls, [s, e]]) => {
          const label = cls === "ok" ? "Allowed" : "Blackout";
          return (
            `<b class="${cls}">${label}</b> · ${dayOf(s)} ${rangeText([s, e])} ${view.label}` +
            `<br>= ${dayOf(toOther(key, s))} ${rangeText([toOther(key, s), toOther(key, e)])} ${other.label}`
          );
        })
        .join("<br>");
    }

    function renderGrid() {
      const key = state.view;
      const view = views[key];
      const now = nowIn(view);
      const today = Math.floor(now / DAY);
      const grid = el("div", "pe-sw-grid");

      const hoursRow = el("div", "pe-sw-row pe-sw-hours");
      const hoursTrack = el("div", "pe-sw-track");
      for (let h = 0; h < 24; h += 3) hoursTrack.append(el("div", null, fmtClock(h * 60)));
      const nowLabel = el("span", "pe-sw-nowlabel", `Now ${fmtClock(now)}`);
      nowLabel.style.left = `${((now - today * DAY) / DAY) * 100}%`;
      hoursTrack.append(nowLabel);
      hoursRow.append(el("div"), hoursTrack, el("div"));
      grid.append(hoursRow);

      DAYS.forEach((day, d) => {
        const row = el("div", `pe-sw-row${d === today ? " today" : ""}`);
        const name = el("div", "pe-sw-day", day.slice(0, 3));
        if (d === today) name.append(el("small", null, "today"));
        const track = el("div", "pe-sw-track");
        const ranges = dayRanges(view, d);
        for (let h = 0; h < 24; h++) {
          const lo = d * DAY + h * 60;
          const hi = lo + 60;
          const segs = ranges
            .map(([s, e]) => [Math.max(s, lo), Math.min(e, hi)])
            .filter(([s, e]) => e > s);
          const covered = segs.reduce((n, [s, e]) => n + e - s, 0);
          const cell = el("div", `pe-sw-cell${covered === 60 ? " ok" : ""}`);
          if (covered > 0 && covered < 60) {
            // Part of this hour is allowed (time zones with :30/:45 offsets).
            const stops = segs
              .map(([s, e]) => {
                const a = ((s - lo) / 60) * 100;
                const b = ((e - lo) / 60) * 100;
                return `#f2b8b8 ${a}%, #34c46a ${a}%, #34c46a ${b}%, #f2b8b8 ${b}%`;
              })
              .join(", ");
            cell.style.background = `linear-gradient(to right, ${stops})`;
          }
          cell.addEventListener("mouseenter", () => {
            tip.innerHTML = cellTip(key, d, h);
            tip.hidden = false;
            const r = cell.getBoundingClientRect();
            const t = tip.getBoundingClientRect();
            const x = Math.min(
              Math.max(8, r.left + r.width / 2 - t.width / 2),
              window.innerWidth - t.width - 8,
            );
            const y = r.top - t.height - 8 < 8 ? r.bottom + 8 : r.top - t.height - 8;
            tip.style.left = `${x}px`;
            tip.style.top = `${y}px`;
          });
          cell.addEventListener("mouseleave", () => (tip.hidden = true));
          track.append(cell);
        }
        if (d === today) {
          const line = el("div", "pe-sw-now");
          line.style.left = `${((now - d * DAY) / DAY) * 100}%`;
          track.append(line);
        }
        const covered = ranges.reduce((n, [s, e]) => n + e - s, 0);
        const text =
          covered === DAY
            ? "All day"
            : covered === 0
              ? "Blackout all day"
              : ranges.map(rangeText).join(", ");
        row.append(name, track, el("div", "pe-sw-ranges", text));
        grid.append(row);
      });
      return grid;
    }

    function renderTable() {
      const view = views[state.view];
      const table = el("table", "pe-sw-table");
      const tr = el("tr");
      tr.append(
        el("th", null, "Day"),
        el("th", null, `Allowed (${view.label})`),
        el("th", null, `Blackout (${view.label})`),
      );
      table.append(tr);
      DAYS.forEach((day, d) => {
        const on = dayRanges(view, d);
        const off = complement(on, d * DAY, d * DAY + DAY);
        const row = el("tr");
        row.append(
          el("td", null, day),
          el(
            "td",
            "ok",
            off.length === 0 ? "All day" : on.length ? on.map(rangeText).join("\n") : "—",
          ),
          el("td", "no", off.length ? off.map(rangeText).join("\n") : "—"),
        );
        row.querySelectorAll("td").forEach((td) => (td.style.whiteSpace = "pre-line"));
        table.append(row);
      });
      return table;
    }

    function renderFoot() {
      const view = views[state.view];
      foot.replaceChildren();
      const lg = (color, text) => {
        const s = el("span", "pe-sw-lg");
        const i = el("i");
        i.style.background = color;
        s.append(i, text);
        return s;
      };
      const summary = el("span", "pe-sw-summary");
      summary.append(`${view.label}:`, el("code", null, summaryLines(view).join(" · ")));
      const copy = el("button", "pe-sw-copy", "Copy");
      copy.type = "button";
      copy.addEventListener("click", async () => {
        const text = [
          `Scanning window (schedule set in ${sourceLabel})`,
          `Manila (UTC+08:00): ${summaryLines(views.manila).join(" · ")}`,
          `${sourceLabel}: ${summaryLines(views.source).join(" · ")}`,
        ].join("\n");
        try {
          await navigator.clipboard.writeText(text);
          copy.textContent = "Copied";
        } catch {
          copy.textContent = "Copy failed";
        }
        setTimeout(() => (copy.textContent = "Copy"), 1500);
      });
      summary.append(copy);
      foot.append(lg("#34c46a", "Scanning allowed"), lg("#f2b8b8", "Blackout"), summary);
    }

    function render() {
      const view = views[state.view];
      sub.textContent = `Schedule set in ${sourceLabel} · shown in ${view.long}`;
      for (const [k, b] of Object.entries(segBtns)) b.classList.toggle("on", k === state.view);
      tableBtn.textContent = state.table ? "Timeline view" : "Table view";
      tip.hidden = true;
      renderStatus();
      main.replaceChildren(state.table ? renderTable() : renderGrid());
      renderFoot();
    }

    render();
    container.appendChild(card);

    // Keep "now", the status and the countdown current.
    let lastMinute = Math.floor(Date.now() / 60000);
    const timer = setInterval(() => {
      if (!card.isConnected) {
        clearInterval(timer);
        tip.remove();
        return;
      }
      const m = Math.floor(Date.now() / 60000);
      if (m === lastMinute) return;
      lastMinute = m;
      renderStatus();
      if (!state.table) main.replaceChildren(renderGrid());
    }, 15000);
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

    const site = PortalSites.current();
    const portal = site ? site.key.toUpperCase() : "UNKNOWN";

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

  // The site list (for the portal name) is read from storage first.
  if (document.readyState === "complete") {
    PortalSites.ready.then(run);
  } else {
    window.addEventListener("load", () => PortalSites.ready.then(run));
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

// The features add buttons, tabs and listeners to the page, so they must
// start only once per page load. A later license change (an admin disables
// the machine, then enables it again) only shows or hides the lock banner,
// or starts the features if they never ran. Calls never overlap.
let featuresStarted = false;
let licenseRunQueue = Promise.resolve();

function runIfLicensed() {
  licenseRunQueue = licenseRunQueue.then(async () => {
    const licensed = await LicenseGuard.isLicensed();

    if (!licensed) {
      LicenseGuard.showLockedBanner();
      return;
    }

    const banner = document.getElementById("__pe-locked__");
    if (banner) banner.remove();

    if (featuresStarted) return;
    featuresStarted = true;
    updatePage();
    autoTaskLog();
  }).catch((err) => console.error("License check failed:", err));
  return licenseRunQueue;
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
      changes.licenseCheck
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
