// ============================================================================
// GLOBAL STATE
// ============================================================================
let taskTypes = {};
let taskTiles = [];

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Fetches data from a URL and parses it as HTML
 * @param {string} url - The URL to fetch
 * @param {Function} callback - Success callback with parsed document
 * @param {Function} errorCallback - Optional error callback
 */
async function fetchData(url, callback, errorCallback = null) {
  try {
    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
    });

    if (!response.ok) {
      const text = await response.text();
      console.error(
        `Error fetching data from URL: ${url}, Status: ${response.status}, Response: ${text}`
      );

      if (typeof errorCallback === "function") {
        errorCallback({
          url,
          type: "http_error",
          status: response.status,
          message: `HTTP error ${response.status}`,
          response: text,
        });
      }
      return;
    }

    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    callback(doc, html);
  } catch (err) {
    console.error(`Network/fetch error for URL: ${url}`, err);

    if (typeof errorCallback === "function") {
      errorCallback({
        url,
        type: "network_error",
        status: 0,
        message: err.message,
        response: "",
      });
    }
  }
}

/**
 * Checks if current URL matches the queue pattern
 * @param {string} pattern - Optional custom pattern
 * @returns {boolean}
 */
function isQueuePage(pattern = null) {
  const currentUrl = window.location.href;
  const urlPattern =
    pattern || /^https:\/\/[^/]+\/Task\/Queue.*/;
  return urlPattern.test(currentUrl);
}

/**
 * Gets chrome storage data with Promise wrapper
 * @param {string|string[]} keys - Storage keys to retrieve
 * @returns {Promise<Object>}
 */
function getStorageData(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, (data) => {
      resolve(data);
    });
  });
}

// ============================================================================
// ASSESSMENT TYPE FILTER
// ============================================================================

/**
 * Filter by Assessment Type: a row of chips ("All", then one per assessment
 * type with its count) above the task list.
 */
async function AssessmentTypeFilter() {
  const data = await getStorageData(["filterbyAt"]);
  if (!data.filterbyAt || !isQueuePage()) return;

  try {
    const counts = {};
    Array.from(
      document.getElementsByClassName("task-tile task-tile-js"),
    ).forEach((tile) => {
      const text = tileAssessmentType(tile);
      if (text) counts[text] = (counts[text] || 0) + 1;
    });

    const anchor = document.getElementsByClassName("contextbar lower")[0];
    if (!anchor) return;
    document.querySelector(".pe-af")?.remove();
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    // Nothing to filter: show no row at all.
    if (total === 0) return;
    injectQueueStyles();

    const bar = document.createElement("div");
    bar.className = "pe-af";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Filter tasks by assessment type");
    const label = document.createElement("span");
    label.className = "pe-af-label";
    label.textContent = "Assessment type";
    bar.append(label);

    const chips = [];
    const render = () => {
      bar.classList.toggle("filtering", queueFilter.assessment !== null);
      chips.forEach(({ value, chip }) => {
        const on = value === queueFilter.assessment;
        chip.classList.toggle("on", on);
        chip.setAttribute("aria-pressed", String(on));
      });
    };
    const add = (value, text, count) => {
      const chip = makeQueueChip(text, count, null, true);
      chip.title =
        value === null
          ? `Show all assessment types (${count})`
          : `Show only ${text} (${count})`;
      chip.addEventListener("click", () => {
        queueFilter.assessment =
          value === queueFilter.assessment ? null : value;
        applyQueueFilters();
        render();
      });
      chips.push({ value, chip });
      bar.append(chip);
    };
    add(null, "All", total);
    Object.entries(counts).forEach(([text, count]) => add(text, text, count));
    render();
    anchor.parentNode.insertBefore(bar, anchor);
  } catch (error) {
    console.error("Error in AssessmentTypeFilter:", error);
  }
}

// The assessment type shown on a task tile (only Dynamic / DAST types).
function tileAssessmentType(tile) {
  const span = tile
    .getElementsByClassName("task-tile-assessment")[0]
    ?.getElementsByTagName("span")[1];
  const text = span?.innerText.trim() || "";
  return text.startsWith("Dynamic") || text.includes("DAST") ? text : "";
}

// Both filters (task type and assessment type) apply together.
const queueFilter = { type: null, assessment: null };

function applyQueueFilters() {
  Array.from(
    document.getElementsByClassName("task-tile task-tile-js"),
  ).forEach((tile) => {
    const typeOk =
      queueFilter.type === null ||
      tile.getAttribute("data-task-type-id") === queueFilter.type;
    const assessmentOk =
      queueFilter.assessment === null ||
      tileAssessmentType(tile) === queueFilter.assessment;
    tile.style.display = typeOk && assessmentOk ? "" : "none";
  });
}

// One rounded filter chip: label plus a count badge.
function makeQueueChip(label, count, color, neutral) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = `pe-tf-chip${neutral ? " pe-tf-all" : ""}`;
  if (color) {
    chip.style.background = color;
    chip.style.color = readableTextColor(color);
  }
  const text = document.createElement("span");
  text.textContent = label;
  const badge = document.createElement("span");
  badge.className = "pe-tf-count";
  badge.textContent = count;
  chip.append(text, badge);
  return chip;
}

// ============================================================================
// COLOR CODED TASKS
// ============================================================================

/**
 * Applies color coding to tasks based on task type
 */
async function colorCodedTask() {
  const data = await getStorageData([
    "taskTypesList",
    "taskColorOverrides",
    "colorCodedTaskEnabled",
  ]);

  if (!data.colorCodedTaskEnabled || !isQueuePage()) return;

  try {
    const list =
      Array.isArray(data.taskTypesList) && data.taskTypesList.length
        ? data.taskTypesList
        : typeof DEFAULT_TASK_TYPES !== "undefined"
          ? DEFAULT_TASK_TYPES
          : [];
    const overrides = data.taskColorOverrides || {};
    // The "sgp" site (Admin Panel, Portal Sites) uses its own task-type IDs.
    await PortalSites.ready;
    const isSgp = PortalSites.current()?.key === "sgp";

    taskTypes = buildTaskTypeMap(list, overrides, isSgp);

    taskTiles = Array.from(
      document.getElementsByClassName("task-tile task-tile-js")
    );

    // Apply colors and count tasks
    taskTiles.forEach((taskTile) => {
      const taskTypeID = taskTile.getAttribute("data-task-type-id");
      const taskType = taskTypes[taskTypeID];

      if (taskType) {
        taskTile.style.backgroundColor = taskType.color;
        taskTile.setAttribute("id", taskTypeID);
        taskType.count++;
      }
    });

    // Update page title with task count
    updatePageTitle();
  } catch (error) {
    console.error("Error in colorCodedTask:", error);
  }
}

/**
 * Builds a { [portalTaskTypeId]: { id, color, label, count } } map from the
 * downloaded task-type list (js/task-types.js + Supabase sync) and this
 * user's own colour overrides. The portal exposes a numeric data-task-type-id
 * on each tile; a task type paints every id listed in portal_ids (or sgp_ids
 * on the SGP portal).
 * @param {Array} list - task types
 * @param {Object} overrides - { key: "#rrggbb" } per-user colour choices
 * @param {boolean} isSgp - true on the SGP portal
 * @returns {Object} id -> task type
 */
function buildTaskTypeMap(list, overrides, isSgp) {
  const map = {};
  (Array.isArray(list) ? list : []).forEach((task) => {
    if (!task || task.active === false) return;
    const ids = isSgp ? task.sgp_ids : task.portal_ids;
    if (!Array.isArray(ids)) return;
    const color = overrides[task.key] || task.default_color || "#cccccc";
    const label = task.short_name || task.label || task.key;
    ids.forEach((rawId) => {
      const id = String(rawId);
      if (!id) return;
      map[id] = { id, key: task.key, color, label, count: 0 };
    });
  });
  return map;
}

// The portal's own name, from the page title before the extension changes it
// ("Task Queue | <name>").
const PORTAL_TITLE_NAME = (document.title.split("|").pop() || "").trim();

/**
 * Updates page title with scrolling task count
 */
function updatePageTitle() {
  const total = Object.values(taskTypes).reduce(
    (sum, type) => sum + type.count,
    0
  );

  (function titleScroller(text) {
    document.title = text;
    setTimeout(() => titleScroller(text.slice(1) + text[0]), 500);
  })(`${total} Found on Task Queue${PORTAL_TITLE_NAME ? ` | ${PORTAL_TITLE_NAME}` : ""}`);
}

// ============================================================================
// FILTER TASKS BY TYPE
// ============================================================================

/**
 * Loads the task-type map and counts the task tiles on the page. Shared by
 * Color Coded Task and Filter by Task Type, so either works on its own.
 */
async function loadTaskTypeMap() {
  const data = await getStorageData(["taskTypesList", "taskColorOverrides"]);
  const list =
    Array.isArray(data.taskTypesList) && data.taskTypesList.length
      ? data.taskTypesList
      : typeof DEFAULT_TASK_TYPES !== "undefined"
        ? DEFAULT_TASK_TYPES
        : [];
  // The "sgp" site (Admin Panel, Portal Sites) uses its own task-type IDs.
  await PortalSites.ready;
  const isSgp = PortalSites.current()?.key === "sgp";
  return { map: buildTaskTypeMap(list, data.taskColorOverrides || {}, isSgp), isSgp };
}

async function loadTaskTypeCounts() {
  const { map } = await loadTaskTypeMap();
  const tiles = Array.from(
    document.getElementsByClassName("task-tile task-tile-js"),
  );
  tiles.forEach((tile) => {
    const type = map[tile.getAttribute("data-task-type-id")];
    if (type) type.count++;
  });
  return { map, tiles };
}

// Dark or light text, whichever reads better on the given background.
function readableTextColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return "#1f2937";
  const n = parseInt(m[1], 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Contrast ratio against white vs. against the dark text (#1f2937).
  const onWhite = 1.05 / (lum + 0.05);
  const onDark = (lum + 0.05) / (0.0137 + 0.05);
  return onDark >= onWhite ? "#1f2937" : "#ffffff";
}

function injectQueueStyles() {
  if (document.getElementById("pe-tf-style")) return;
  const style = document.createElement("style");
  style.id = "pe-tf-style";
  style.textContent = `
.pe-tf{display:inline-flex;flex-wrap:wrap;align-items:center;gap:8px;margin-left:28px;vertical-align:middle;font-family:inherit}
.pe-tf-chip{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 6px 0 14px;border-radius:999px;border:1px solid rgba(0,0,0,.12);font-size:13px;font-weight:600;line-height:1;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.08);transition:transform .12s,box-shadow .12s,opacity .12s;user-select:none;white-space:nowrap}
.pe-tf-chip:hover{transform:translateY(-1px);box-shadow:0 3px 8px rgba(0,0,0,.15)}
.pe-tf-chip:focus-visible{outline:2px solid #0b6bcb;outline-offset:2px}
.pe-tf-count{min-width:22px;height:22px;padding:0 7px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:rgba(255,255,255,.75);color:#1f2937;font-size:12px;font-weight:700}
.pe-tf-all{background:#fff;color:#1f2937;border-color:#cfd6df}
.pe-tf-all .pe-tf-count{background:#eef1f5}
.pe-tf.filtering .pe-tf-chip:not(.on){opacity:.5}
.pe-tf.filtering .pe-tf-chip:not(.on):hover{opacity:.85}
.pe-tf-chip.on{box-shadow:0 0 0 2px #fff,0 0 0 4px #0b6bcb}
.pe-tf-all.on{background:#1f2937;color:#fff;border-color:#1f2937}
.pe-tf-all.on .pe-tf-count{background:rgba(255,255,255,.2);color:#fff}
.pe-af{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;margin:14px 0 18px;font-family:inherit}
.pe-af-label{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#6b7280;margin-right:4px}
.pe-af.filtering .pe-tf-chip:not(.on){opacity:.55}
.pe-pt{position:relative;display:flex;justify-content:center;align-items:center;padding:14px 170px 6px;font-family:inherit}
.pe-pt ul#myTab{display:inline-flex;flex-wrap:wrap;gap:4px;margin:0;padding:4px;list-style:none;background:#eef2f7;border:1px solid #dde3ec;border-radius:999px;box-shadow:inset 0 1px 2px rgba(0,0,0,.04)}
.pe-pt ul#myTab li{margin:0;padding:0}
.pe-pt a.pe-pt-tab{display:inline-flex;align-items:center;gap:8px;height:34px;padding:0 8px 0 16px;border-radius:999px;color:#374151;font-size:13px;font-weight:600;text-decoration:none;transition:background .12s,color .12s}
.pe-pt a.pe-pt-tab:hover{background:#dfe6f0;color:#111827;text-decoration:none}
.pe-pt a.pe-pt-tab.active{background:#0b6bcb;color:#fff;box-shadow:0 2px 6px rgba(11,107,203,.35)}
.pe-pt-badge{min-width:22px;height:20px;padding:0 7px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:700;line-height:1}
.pe-pt-badge.loading,.pe-pt-badge.zero{background:#dde3ec;color:#6b7280}
.pe-pt-badge.low{background:#fde68a;color:#92400e}
.pe-pt-badge.high{background:#ef4444;color:#fff}
.pe-pt a.active .pe-pt-badge.loading,.pe-pt a.active .pe-pt-badge.zero{background:rgba(255,255,255,.25);color:#fff}
.pe-pt a.pe-pt-scanner{position:absolute;right:20px;top:50%;margin-top:4px;transform:translateY(-50%);display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 14px;border-radius:999px;border:1px solid #cfd6df;background:#fff;color:#374151;font-size:13px;font-weight:600;text-decoration:none}
.pe-pt a.pe-pt-scanner:hover{background:#f3f6fa;text-decoration:none}
.pe-pt a.pe-pt-scanner.active{background:#0b6bcb;border-color:#0b6bcb;color:#fff}
.pe-wf{display:flex;flex-wrap:wrap;align-items:center;gap:5px 4px;margin:6px 0 2px;font-size:12px;line-height:1.3}
.pe-wf-row{display:inline-flex;align-items:center;gap:6px;padding:2px 10px 2px 2px;border-radius:999px;background:rgba(255,255,255,.82);border:1px solid rgba(0,0,0,.1);white-space:nowrap}
.pe-wf-row.current{background:#fff;border-color:#0b6bcb;box-shadow:0 0 0 1px #0b6bcb}
.pe-wf-stage{display:inline-flex;align-items:center;gap:5px;padding:1px 2px 1px 8px;border-radius:999px;font-size:11px;font-weight:700;color:var(--pe-wf-fg,#1f2937);background:var(--pe-wf-bg,#e5e7eb);box-shadow:inset 0 0 0 1px rgba(0,0,0,.12)}
.pe-wf-ico{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:50%;background:#fff;font-size:9px;line-height:1;color:#6b7280}
.pe-wf-row.done .pe-wf-ico{color:#16a34a;font-size:10px}
.pe-wf-row.waiting .pe-wf-ico{color:#d97706}
.pe-wf-row.assigned .pe-wf-ico{color:#2563eb}
.pe-wf-row.working .pe-wf-ico{color:#4f46e5}
.pe-wf-name{color:#1f2937;font-weight:600}
.pe-wf-row.open .pe-wf-name{color:#6b7280;font-weight:500;font-style:italic}
.pe-wf-state{color:#6b7280;font-size:11px;font-weight:500}
.pe-wf-sep{color:rgba(0,0,0,.35);font-weight:700;padding:0 1px}
.pe-pill{display:inline-flex;align-items:center;gap:6px;margin-top:5px;padding:3px 10px;border-radius:999px;border:1px solid #d1d5db;background:rgba(255,255,255,.85);color:#374151;font-size:12px;font-weight:600;white-space:nowrap}
.pe-pill b{font-weight:700}
.pe-sla{display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin-top:4px;max-width:190px}
.pe-sla-bar{position:relative;width:150px;height:6px;border-radius:999px;background:rgba(0,0,0,.12);overflow:hidden}
.pe-sla-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:#16a34a}
.pe-sla.near .pe-sla-bar i{background:#f59e0b}
.pe-sla.over .pe-sla-bar i{background:#dc2626}
.pe-sla-badge{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap;border:1px solid transparent}
.pe-sla.near .pe-sla-badge{background:#fef3c7;color:#92400e;border-color:#fcd34d}
.pe-sla.over .pe-sla-badge{background:#fee2e2;color:#991b1b;border-color:#fca5a5}
.pe-sla.prio .pe-sla-badge{background:#fee2e2;color:#991b1b;border-color:#fca5a5}
.pe-sla.over .pe-sla-badge::before,.pe-sla.prio .pe-sla-badge::before{content:"";width:7px;height:7px;border-radius:50%;background:#dc2626;animation:pe-sla-pulse 1.6s ease-in-out infinite}
@keyframes pe-sla-pulse{0%,100%{opacity:1}50%{opacity:.25}}
.task-tile.pe-sla-over{box-shadow:inset 0 0 0 2px #dc2626}
.task-tile.pe-sla-near{box-shadow:inset 0 0 0 2px #f59e0b}
.pe-pill i{width:8px;height:8px;border-radius:50%;display:inline-block;background:#9ca3af}
.pe-pill.alert{background:#fde2e7;border-color:#f5b5c3;color:#b4123c}
.pe-pill.alert i{background:#e11d48}
`;
  document.head.appendChild(style);
}

/**
 * Filter by Task Type: one colored chip per task type on the page, with its
 * count. Click a chip to show only that type; click it again (or "All") to
 * show every task.
 */
async function filterTask() {
  const data = await getStorageData(["filterbyEnabled"]);
  if (!data.filterbyEnabled || !isQueuePage()) return;

  try {
    const section = document.getElementsByClassName("section")[0];
    if (!section) return;
    const { map, tiles } = await loadTaskTypeCounts();
    const types = Object.values(map).filter((type) => type.count > 0);
    const total = types.reduce((sum, type) => sum + type.count, 0);

    section.querySelector(".pe-tf")?.remove();
    // No tasks: show nothing next to "0 found".
    if (total === 0) return;
    injectQueueStyles();
    const bar = document.createElement("span");
    bar.className = "pe-tf";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Filter tasks by type");

    const chips = [];
    const makeChip = (id, label, count, color) => {
      const chip = makeQueueChip(label, count, color, id === null);
      chip.title =
        id === null
          ? `Show all tasks (${count})`
          : `Show only ${label} tasks (${count})`;
      chip.addEventListener("click", () => {
        queueFilter.type = id === queueFilter.type ? null : id;
        applyQueueFilters();
        render();
      });
      chips.push({ id, chip });
      return chip;
    };

    function render() {
      bar.classList.toggle("filtering", queueFilter.type !== null);
      chips.forEach(({ id, chip }) => {
        const on = id === queueFilter.type;
        chip.classList.toggle("on", on);
        chip.setAttribute("aria-pressed", String(on));
      });
    }

    bar.append(makeChip(null, "All", total));
    types.forEach((type) =>
      bar.append(makeChip(type.id, type.label, type.count, type.color)),
    );
    section.append(bar);
    render();
  } catch (error) {
    console.error("Error in filterTask:", error);
  }
}

// ============================================================================
// PORTAL TABS AND BADGES
// ============================================================================

/**
 * Inserts portal navigation tabs with live badge counts
 */
async function insertTabs() {
  const data = await getStorageData(["portalCheckboxEnabled"]);
  if (!data.portalCheckboxEnabled || !isQueuePage()) return;

  try {
    const main = document.querySelector(".main-content");
    if (!main) return;

    const currentHref = window.location.href;
    const pathAndQuery = window.location.pathname + window.location.search;

    // One tab per portal site (Admin Panel, Portal Sites), in its order.
    const sites = await PortalSites.ready;
    const current = PortalSites.current();
    const scannerHref = current ? `${current.origin}/Dynamic/ScannerFarm` : null;
    const isScannerActive = currentHref === scannerHref;

    // Build tabs HTML
    const tabsHTML = buildTabsHTML(
      sites,
      current,
      pathAndQuery,
      scannerHref,
      isScannerActive
    );

    // Insert into DOM
    const tabsWrapper = document.createElement("div");
    tabsWrapper.innerHTML = tabsHTML;
    main.prepend(tabsWrapper);

    // Setup badge updates
    setupBadgeUpdates(sites);
  } catch (error) {
    console.error("Error in insertTabs:", error);
  }
}

/**
 * Builds the tabs HTML structure
 */
function escapeTabText(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function buildTabsHTML(sites, current, pathAndQuery, scannerHref, isScannerActive) {
  injectQueueStyles();
  const tabs = sites
    .map((site) => {
      const active = current && site.key === current.key;
      return `
          <li>
            <a class="pe-pt-tab${active ? " active" : ""}" id="${site.key}-tab" href="${escapeTabText(site.origin + pathAndQuery)}"${active ? ' aria-current="page"' : ""} title="${escapeTabText(site.label)} task queue">${escapeTabText(site.label)}<span class="pe-pt-badge loading">…</span></a>
          </li>`;
    })
    .join("");
  return `
    <div class="pe-pt">
      <ul id="myTab" role="navigation" aria-label="Portal regions">${tabs}
      </ul>
      ${
        scannerHref
          ? `<a class="pe-pt-scanner${isScannerActive ? " active" : ""}" id="scanner-tab" href="${escapeTabText(scannerHref)}" title="Scanner Farm"><i class="fa fa-desktop" aria-hidden="true"></i>Scanner Farm</a>`
          : ""
      }
    </div>
  `;
}

/**
 * Sets up badge update listeners and initial fetch
 */
function setupBadgeUpdates(sites) {
  const regionMap = Object.fromEntries(sites.map((site) => [`${site.key}-tab`, site.key]));

  // Listen for background updates
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "pushRegionNumbers" && msg.numbers) {
      updateAllBadges(regionMap, msg.numbers);
    }
  });

  // Initial fetch
  chrome.runtime.sendMessage({ action: "getRegionNumbers" }, (response) => {
    if (response?.numbers) {
      updateAllBadges(regionMap, response.numbers);
    }
  });
}

/**
 * Updates all region badges
 */
function updateAllBadges(regionMap, numbers) {
  Object.entries(regionMap).forEach(([tabId, region]) => {
    let value = numbers[region] || "0";
    const match = value.toString().match(/\d+/);
    value = match ? match[0] : "0";
    updateBadge(tabId, value);
  });
}

/**
 * Updates or creates a badge for a specific tab
 */
function updateBadge(tabId, number) {
  const tab = document.getElementById(tabId);
  if (!tab) return;

  let badge = tab.querySelector(".pe-pt-badge");
  if (!badge) {
    badge = document.createElement("span");
    tab.appendChild(badge);
  }
  const n = parseInt(number, 10);
  badge.textContent = Number.isNaN(n) ? "…" : String(n);
  badge.className = `pe-pt-badge ${getBadgeLevel(n)}`;
  const label = tab.firstChild?.textContent || "";
  tab.title = Number.isNaN(n)
    ? `${label} task queue`
    : `${label}: ${n} task${n === 1 ? "" : "s"} waiting`;
}

/**
 * Badge style for a count: none, under 10, or 10 and more.
 */
function getBadgeLevel(num) {
  if (Number.isNaN(num)) return "loading";
  if (num === 0) return "zero";
  if (num < 10) return "low";
  return "high";
}

// ============================================================================
// TESTER NAMES AND CONNECT STATUS
// ============================================================================

/**
 * Displays tester names and Connect status on task tiles
 */
async function testersCheckbox() {
  const data = await getStorageData(["testersCheckboxEnabled"]);
  if (!data.testersCheckboxEnabled || !isQueuePage()) return;

  try {
    const typeInfo = await loadTaskTypeMap();
    const taskTiles = document.getElementsByClassName("task-tile task-tile-js");

    Array.from(taskTiles).forEach((tile) => {
      const taskTypeId = tile.getAttribute("data-task-type-id");
      const scanId = tile.getAttribute("data-scan-id");

      processTaskTile(tile, taskTypeId, scanId, typeInfo);
    });
  } catch (error) {
    console.error("Error in testersCheckbox:", error);
  }
}

/**
 * Processes a single task tile based on task type
 */
// Which tile handler each task type uses, by its key in the task-type list
// (js/task-types.js / Admin Panel). Going by key, not by ID, keeps this
// working on portals whose task-type IDs differ (e.g. the "sgp" site).
const TESTER_HANDLERS = {
  da: handleDAQuality,
  review: handleReview,
  prep: handlePrep,
  monitor: handleMonitor,
  auth: handleWorkflowTasks,
  business: handleWorkflowTasks,
  access: handleWorkflowTasks,
  input: handleWorkflowTasks,
  qa1: handleQA1,
  qa2: handleWorkflowTasks,
};

// The stage a tile's own task is for, highlighted in its workflow line.
const OWN_STAGE = {
  auth: "Authentication and Session",
  business: "Business Logic",
  access: "Access Control",
  input: "Input Validation",
  qa1: "Quality 1",
  qa2: "Quality 2",
};

// The standard portal's IDs, used only if the task-type list lacks an ID.
const STANDARD_TASK_KEYS = {
  "88": "da", "6": "review", "64": "prep", "4": "monitor", "84": "auth",
  "85": "business", "12": "access", "13": "input", "5": "qa1", "14": "qa2",
};

/**
 * Processes a single task tile based on task type
 */
function processTaskTile(tile, taskTypeId, scanId, typeInfo = {}) {
  const infoContainer = tile.getElementsByClassName("task-tile-info-container")[0];
  const statloc = tile.querySelector(
    "div.task-tile-info-container > div.task-col.primary > div.task-tile-name"
  );

  if (!infoContainer) {
    console.error("Info container not found for tile:", tile);
    return;
  }

  const id = String(taskTypeId);
  const key =
    typeInfo.map?.[id]?.key ||
    (typeInfo.isSgp ? null : STANDARD_TASK_KEYS[id]);
  if (!key) return;

  if (OWN_STAGE[key]) infoContainer.dataset.peStage = OWN_STAGE[key];

  const handler = TESTER_HANDLERS[key];
  if (handler) {
    handler(scanId, infoContainer, statloc);
  }
}

/**
 * Handler for DA Quality tasks (88)
 */
function handleDAQuality(scanId, infoContainer, statloc) {
  const url = `${window.location.origin}/DastAutomated/Overview/${scanId}`;
  fetchData(url, (doc) => {
    const statusEl = doc.querySelector("#labelstatus");
    if (!statusEl) return;

    const fdc = statusEl.innerText;

    appendStatusPill("DA Quality", fdc, "#e5e7eb", "DA Quality Status", statloc, {
      dot: fdc === "In Progress - Scan Imported" ? "#16a34a" : "#e11d48",
    });
  });
}

/**
 * Handler for Review tasks (6)
 */
function handleReview(scanId, infoContainer, statloc) {
  const url = `${window.location.origin}/Dynamic/Tasks/${scanId}`;
  fetchData(url, (doc) => {
    const divElements = doc.querySelectorAll(".workflow-panel-row");
    const testerInfo = extractTesterInfo(divElements, ["Quality 1", "Quality 2", "Remediation 1", "Remediation 2"]);

    if (testerInfo["Quality 1"]) {
      appendInfo("QA1:", testerInfo["Quality 1"], "quaternary", "Quality 1", infoContainer);
    }
    if (testerInfo["Quality 2"]) {
      appendInfo("QA2:", testerInfo["Quality 2"], "quaternary", "Quality 2", infoContainer);
    }
    if (testerInfo["Remediation 1"] || testerInfo["Remediation 2"]) {
      const remValue = testerInfo["Remediation 1"] || testerInfo["Remediation 2"];
      const remLabel = testerInfo["Remediation 1"] ? "Remediation 1" : "Remediation 2";
      appendInfo("REM:", remValue, "quaternary", remLabel, infoContainer);
    }
  });
}

/**
 * Handler for Prep tasks (64)
 */
function handlePrep(scanId, infoContainer, statloc) {
  handleConnectStatus(scanId, statloc);
}

/**
 * Handler for Monitor tasks (4)
 */
function handleMonitor(scanId, infoContainer, statloc) {
  handleConnectStatus(scanId, statloc, () => {
    const tasksUrl = `${window.location.origin}/Dynamic/Tasks/${scanId}`;
    fetchData(tasksUrl, (doc) => {
      const divElements = doc.querySelectorAll(".workflow-panel-row");
      const testerInfo = extractTesterInfo(divElements, ["Preparation and Setup"]);

      if (testerInfo["Preparation and Setup"]) {
        const testerNamePS = testerInfo["Preparation and Setup"] === "activity completed"
          ? "Automated Scan"
          : testerInfo["Preparation and Setup"];

        const statusElement = doc.querySelector(".status.col-lg-12");
        const status = statusElement?.innerText.replace(/\s/g, "") || "";
        appendScanStatus(status, statloc);
        appendInfo("PS:", testerNamePS, "quaternary", "Preparation and Setup", infoContainer);
      }
    });
  });
}

/**
 * Handles Connect status display
 */
function handleConnectStatus(scanId, statloc, callback = null) {
  const url = `${window.location.origin}/Dynamic/Overview/${scanId}`;
  fetchData(url, (doc) => {
    const fdcElement = doc.querySelector(".col-sm-6")?.childNodes[5]?.childNodes[5]?.childNodes[3];
    const fdc = fdcElement ? fdcElement.innerText.replace(/\s/g, "") : "";
    if (fdc) {
      appendStatusPill("Connect", fdc, null, "Connect status", statloc, { alert: fdc === "Yes" });
    }

    if (callback) callback();
  });
}

/**
 * Common handler for workflow tasks (AS, BL, AC, IV)
 */
function handleWorkflowTasks(scanId, infoContainer) {
  const url = `${window.location.origin}/Dynamic/Tasks/${scanId}`;
  fetchData(url, (doc) => {
    const divElements = doc.querySelectorAll(".workflow-panel-row");
    const testerInfo = extractTesterInfo(divElements, [
      "Authentication and Session",
      "Business Logic",
      "Access Control",
      "Input Validation",
    ]);

    if (testerInfo["Authentication and Session"]) {
      appendInfo("AS:", testerInfo["Authentication and Session"], "quaternary", "Authentication and Session", infoContainer);
    }
    if (testerInfo["Business Logic"]) {
      appendInfo("BL:", testerInfo["Business Logic"], "quaternary", "Business Logic", infoContainer);
    }
    if (testerInfo["Access Control"]) {
      appendInfo("AC:", testerInfo["Access Control"], "quaternary", "Access Control", infoContainer);
    }
    if (testerInfo["Input Validation"]) {
      appendInfo("IV:", testerInfo["Input Validation"], "quaternary", "Input Validation", infoContainer);
    }
  });
}

/**
 * Handler for QA1 tasks (5)
 */
function handleQA1(scanId, infoContainer, statloc) {
  const url = `${window.location.origin}/Dynamic/Tasks/${scanId}`;
  fetchData(url, (doc) => {
    const divElements = doc.querySelectorAll(".workflow-panel-row");
    // "Monitor" matches the monitoring stage whatever the portal calls the
    // scanner after it ("Monitor <scanner>").
    const testerInfo = extractTesterInfo(divElements, ["Preparation and Setup", "Monitor"]);

    if (testerInfo["Preparation and Setup"]) {
      const testerNamePS = testerInfo["Preparation and Setup"] === "activity completed"
        ? "Automated Scan"
        : testerInfo["Preparation and Setup"];
      appendInfo("PS:", testerNamePS, "quaternary", "Preparation and Setup", infoContainer);
    }

    if (testerInfo["Monitor"]) {
      appendInfo("M:", testerInfo["Monitor"], "quaternary", "Monitor", infoContainer);
    }
  });
}

/**
 * Extracts tester information from workflow panel rows
 */
function extractTesterInfo(divElements, targetStages) {
  const info = {};
  divElements.forEach((divElement) => {
    const spanValue = divElement.textContent.trim();
    const stage = targetStages.find((t) => spanValue === t || spanValue.startsWith(`${t} `));
    if (stage && !(stage in info)) {
      info[stage] = divElement.getAttribute("title") || "";
    }
  });
  return info;
}

/**
 * Reads a workflow stage's status line from the portal, e.g.
 * "Ana completed this activity", "waiting until Ana continues work on this",
 * "assigned to Ana".
 */
function parseActivity(text) {
  const t = String(text || "").trim();
  let m;
  if (/^(activity completed|automated scan)$/i.test(t)) return { state: "done", who: "Automated scan" };
  if (/^available\.?$/i.test(t)) return { state: "open", who: "Available" };
  if (/not assigned/i.test(t)) return { state: "open", who: "Not assigned yet" };
  if ((m = t.match(/^(.+?) completed this activity\.?$/i))) return { state: "done", who: m[1] };
  if ((m = t.match(/^waiting (?:until|for) (.+?) (?:to )?continues? work(?:ing)? on this/i))) return { state: "waiting", who: m[1], prefix: "on" };
  if ((m = t.match(/^assigned to (.+?)\.?$/i))) return { state: "assigned", who: m[1] };
  if ((m = t.match(/^(.+?) (?:is (?:currently )?)?(?:working|started working) on this/i))) return { state: "working", who: m[1] };
  return { state: "other", who: t };
}

// Stage name -> its task color from Color Coded Task (user's own colors
// first), e.g. "Access Control" -> "#9bdcde". Loaded once per page.
let stageColorsPromise = null;
function getStageColors() {
  if (!stageColorsPromise) {
    stageColorsPromise = getStorageData(["taskTypesList", "taskColorOverrides"])
      .then((data) => {
        const list =
          Array.isArray(data.taskTypesList) && data.taskTypesList.length
            ? data.taskTypesList
            : typeof DEFAULT_TASK_TYPES !== "undefined"
              ? DEFAULT_TASK_TYPES
              : [];
        const overrides = data.taskColorOverrides || {};
        const colors = {};
        list.forEach((t) => {
          if (!t || t.active === false) return;
          const color = overrides[t.key] || t.default_color;
          if (!color) return;
          [t.label, t.short_name].forEach((n) => {
            if (n) colors[String(n).toLowerCase()] = color;
          });
        });
        return colors;
      })
      .catch(() => ({}));
  }
  return stageColorsPromise;
}

function stageColor(colors, title, label) {
  const t = String(title || "").toLowerCase();
  if (colors[t]) return colors[t];
  const l = String(label || "").toLowerCase();
  if (colors[l]) return colors[l];
  // "Monitor" vs. "Monitoring"
  const near = t && Object.keys(colors).find((k) => k.startsWith(t));
  return near ? colors[near] : null;
}

const ACTIVITY_ICONS = { done: "✓", waiting: "⏸", assigned: "●", working: "▶", open: "○", other: "•" };
const ACTIVITY_WORDS = { waiting: "waiting", assigned: "assigned", working: "in progress" };

/**
 * Adds one stage to the tile's workflow line (created on first use):
 * a pill per stage, colored by its status, e.g. [AS ✓] Ana.
 */
function appendInfo(label, value, className, title, container) {
  injectQueueStyles();
  let box = container.querySelector(":scope > .task-row > .pe-wf");
  if (!box) {
    // Same wrapper the portal's own rows use, so the line sits under the
    // tile's columns.
    const wrap = document.createElement("div");
    wrap.className = `task-row ${className || "quaternary"}`;
    box = document.createElement("div");
    box.className = "pe-wf";
    wrap.append(box);
    container.appendChild(wrap);
  } else if (box.childElementCount) {
    const sep = document.createElement("span");
    sep.className = "pe-wf-sep";
    sep.textContent = "›";
    box.append(sep);
  }
  const { state, who } = parseActivity(value);
  const row = document.createElement("span");
  row.className = `pe-wf-row ${state}${container.dataset.peStage === title ? " current" : ""}`;
  row.title = `${title}: ${String(value || "").trim()}`;

  const stage = document.createElement("span");
  stage.className = "pe-wf-stage";
  const short = label.replace(/:$/, "");
  const ico = document.createElement("span");
  ico.className = "pe-wf-ico";
  ico.textContent = ACTIVITY_ICONS[state];
  stage.append(short, ico);
  getStageColors().then((colors) => {
    const color = stageColor(colors, title, short);
    if (!color) return;
    stage.style.setProperty("--pe-wf-bg", color);
    stage.style.setProperty("--pe-wf-fg", readableTextColor(color));
  });
  const name = document.createElement("span");
  name.className = "pe-wf-name";
  name.textContent = who;
  row.append(stage, name);
  if (ACTIVITY_WORDS[state]) {
    const word = document.createElement("span");
    word.className = "pe-wf-state";
    word.textContent = ACTIVITY_WORDS[state];
    row.append(word);
  }
  box.append(row);
}

/**
 * Adds a small status label ("Connect: Yes", "Scan: Scanning") next to
 * the task name.
 */
function appendStatusPill(label, value, color, title, statloc, opts = {}) {
  const target = statloc?.nextElementSibling;
  if (!target) return;
  injectQueueStyles();
  const wrap = document.createElement("div");
  wrap.className = "task-col stat";
  const pill = document.createElement("span");
  pill.className = `pe-pill${opts.alert ? " alert" : ""}`;
  pill.title = title;
  const dot = document.createElement("i");
  if (opts.dot || color) dot.style.background = opts.dot || color;
  const b = document.createElement("b");
  b.textContent = `${label}:`;
  pill.append(dot, b, ` ${value}`);
  wrap.append(pill);
  target.appendChild(wrap);
}

/**
 * Appends scan status indicator
 */
function appendScanStatus(status, statloc) {
  if (!status || status.trim() === "") return;

  const statusConfig = {
    "AutomatedScan-Failed": { color: "#e11d48", label: "Failed", alert: true },
    "AutomatedScan-Scanning": { color: "#f59e0b", label: "Scanning" },
    "AutomatedScan-Queued": { color: "#0ea5e9", label: "Queued" },
    "AutomatedScan-Success": { color: "#16a34a", label: "Success" },
  };

  const config = statusConfig[status] || { color: "#6b7280", label: status };
  appendStatusPill("Automated scan", config.label, config.color, "Automated scan status", statloc, {
    alert: config.alert,
  });
}

// ============================================================================
// BLACKOUT WINDOW HIGHLIGHT
// ============================================================================

/**
 * Highlights blackout scanning window information
 */
async function blackout() {
  const data = await getStorageData(["blackoutEnabled"]);
  if (!data.blackoutEnabled || !isQueuePage()) return;

  try {
    const captions = document.getElementsByClassName("caption");

    Array.from(captions).forEach((caption) => {
      const captionText = caption.innerText.trim();
      const sibling = caption.nextElementSibling;

      if (captionText.includes("Blackout Begins")) {
        caption.style.fontWeight = "bold";
        caption.style.color = "#AA4A44";
        if (sibling) sibling.style.color = "#AA4A44";
      } else if (captionText.includes("Blackout Ends")) {
        caption.style.fontWeight = "bold";
        caption.style.color = "green";
        if (sibling) sibling.style.color = "green";
      } else if (captionText.includes("Inside Blackout Window")) {
        caption.style.fontWeight = "bold";
        caption.style.color = "brown";
        if (sibling) {
          sibling.style.color = "#AA4A44";
          sibling.style.backgroundColor = "white";
        }
      }
    });
  } catch (error) {
    console.error("Error in blackout:", error);
  }
}

// ============================================================================
// PRIORITY SCAN HIGHLIGHT
// ============================================================================

// Minutes in an elapsed time like "2d 1h 16m" (null if none of d/h/m).
function parseElapsedMinutes(text) {
  const t = String(text || "");
  const d = /(\d+)\s*d/i.exec(t), h = /(\d+)\s*h/i.exec(t), m = /(\d+)\s*m/i.exec(t);
  if (!d && !h && !m) return null;
  return (d ? +d[1] * 1440 : 0) + (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0);
}

// 1600 -> "1d 2h 40m", 75 -> "1h 15m", 5 -> "5m".
function formatMinutes(total) {
  const n = Math.max(0, Math.round(total));
  const d = Math.floor(n / 1440), h = Math.floor((n % 1440) / 60), m = n % 60;
  if (d) return h ? `${d}d ${h}h` : `${d}d`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}

// A task counts as nearing its SLA in its last day.
const SLA_NEAR_MINUTES = 24 * 60;

/**
 * Priority Scan / Nearing SLA Highlight: compares each task's elapsed time
 * with its SLA (days) and shows a progress bar, plus "Due in …" when the
 * last day has started and "Overdue by …" once it has run out.
 */
async function prioCheckbox() {
  const data = await getStorageData(["prioCheckboxEnabled"]);
  if (!data.prioCheckboxEnabled || !isQueuePage()) return;

  try {
    injectQueueStyles();
    document.querySelectorAll(".sla-elapsed-time").forEach((el) => {
      const tile = el.closest(".task-tile");
      const holder = el.closest(".task-tile-elapsed") || el.parentElement;
      if (!holder || holder.querySelector(":scope > .pe-sla")) return;

      const elapsed = parseElapsedMinutes(el.textContent);
      if (elapsed === null) return;
      const slaText = tile?.querySelector(".task-tile-new-sla .value, .task-tile-sla .value")?.textContent;
      const slaDays = parseFloat(slaText);

      const box = document.createElement("div");
      box.className = "pe-sla";
      const badge = document.createElement("span");
      badge.className = "pe-sla-badge";

      if (!(slaDays > 0)) {
        // No SLA on the tile: keep the old rule (2+ days and some hours).
        if (elapsed < 2 * 1440 + 60) return;
        box.classList.add("prio");
        badge.textContent = "Prioritized";
        box.append(badge);
        holder.append(box);
        return;
      }

      const slaMin = slaDays * 1440;
      const left = slaMin - elapsed;
      const pct = Math.min(100, Math.max(0, (elapsed / slaMin) * 100));
      const level = left <= 0 ? "over" : left <= SLA_NEAR_MINUTES ? "near" : "ok";
      box.classList.add(level);
      box.title = `${Math.round((elapsed / slaMin) * 100)}% of the ${slaDays}-day SLA used`;

      const bar = document.createElement("div");
      bar.className = "pe-sla-bar";
      const fill = document.createElement("i");
      fill.style.width = `${pct}%`;
      bar.append(fill);
      box.append(bar);

      if (level !== "ok") {
        badge.textContent = level === "over"
          ? `Overdue by ${formatMinutes(-left)}`
          : `Due in ${formatMinutes(left)}`;
        box.append(badge);
        tile?.classList.add(level === "over" ? "pe-sla-over" : "pe-sla-near");
      }
      holder.append(box);
    });
  } catch (error) {
    console.error("Error in prioCheckbox:", error);
  }
}

// ============================================================================
// SCANNER ASSIGNMENT DISPLAY
// ============================================================================

/**
 * Displays claimed scanner machines on task tiles
 */
async function vmdisplayCheckbox() {
  const data = await getStorageData(["vmdisplayCheckboxEnabled"]);
  if (!data.vmdisplayCheckboxEnabled || !isQueuePage()) return;

  try {
    const taskTiles = document.getElementsByClassName("task-tile task-tile-js");

    Array.from(taskTiles).forEach((tile) => {
      const scanId = tile.getAttribute("data-scan-id");
      const infoContainer = tile.querySelector(
        "div.task-tile-info-container > div.task-col.secondary > div.task-tile-scan-url"
      );

      if (!infoContainer) {
        console.error("Info container not found for task tile:", tile);
        return;
      }

      const overviewUrl = `${window.location.origin}/Dynamic/Overview/${scanId}`;
      fetchData(overviewUrl, (doc) => {
        const scanVMElement = doc.querySelector(
          "#scan-overview > div.col-md-12.content-container > div > div:nth-child(2) > dl > dt:nth-child(5)"
        );

        const scannervm = scanVMElement
          ? scanVMElement.nextElementSibling.innerText.trim().replace(/\s+/g, "")
          : "Unassigned";

        const assignmentDiv = createAssignmentDiv(scannervm);
        infoContainer.appendChild(assignmentDiv);
      });
    });
  } catch (error) {
    console.error("Error in vmdisplayCheckbox:", error);
  }
}

/**
 * Creates scanner assignment display element
 */
function createAssignmentDiv(scannervm) {
  const div = document.createElement("div");
  div.className = "task-tile-assignee";

  if (scannervm !== "Unassigned") {
    div.innerHTML = `
      <div class="caption" title="Scanner Assignment">Scanner Assignment:</div>
      <a style="font-weight: bold; text-decoration: underline;" 
         href="/Agent/Detail/${scannervm}/Dynamic">${scannervm}</a>
      <a href="${window.location.origin}/Dynamic/ScannerFarm?srch=${scannervm}" 
         title="Release Machine">&nbsp;&nbsp;<i class="fa fa-sign-out"></i></a>
    `;
  } else {
    div.innerHTML = `
      <div class="caption" title="Scanner Assignment">Scanner Assignment:</div>
      <div class="value">
        ${scannervm}
        <a href="${window.location.origin}/Dynamic/ScannerFarm?sg=6&amp;dyss=1" 
           title="Dynamic Scanner Farm (Claiming Machine)">&nbsp;&nbsp;<i class="fa fa-search"></i></a>
      </div>
    `;
  }

  return div;
}

// ============================================================================
// INITIALIZATION (if needed - call these functions as appropriate)
// ============================================================================