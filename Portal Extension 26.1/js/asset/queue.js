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
 * Creates filter buttons for assessment types (Dynamic/DAST scans)
 */
async function AssessmentTypeFilter() {
  const data = await getStorageData(["filterbyAt"]);
  if (!data.filterbyAt || !isQueuePage()) return;

  try {
    const assessments = document.getElementsByClassName("task-tile-assessment");
    const counts = {};

    // Collect assessment type counts
    Array.from(assessments).forEach((assessment) => {
      const span = assessment.getElementsByTagName("span")[1];
      if (!span) return;

      const text = span.innerText.trim();
      if (text.startsWith("Dynamic") || text.includes("DAST")) {
        counts[text] = (counts[text] || 0) + 1;
      }
    });

    // Create filter container
    const container = createFilterContainer(counts);

    // Insert before contextbar
    const section = document.getElementsByClassName("contextbar lower")[0];
    if (section) {
      section.parentNode.insertBefore(container, section);
    }
  } catch (error) {
    console.error("Error in AssessmentTypeFilter:", error);
  }
}

/**
 * Creates the filter button container
 * @param {Object} counts - Assessment type counts
 * @returns {HTMLDivElement}
 */
function createFilterContainer(counts) {
  const container = document.createElement("div");
  container.style.cssText = `
    display: flex;
    justify-content: center;
    gap: 10px;
    margin: 20px 0;
  `;

  // Add "All" button
  const allButton = createFilterButton("All", () => filterTasks("all"));
  container.appendChild(allButton);

  // Add assessment type buttons
  Object.entries(counts).forEach(([text, count]) => {
    const btn = createFilterButton(`${text} (${count})`, () => filterTasks(text));
    container.appendChild(btn);
  });

  return container;
}

/**
 * Creates a single filter button
 * @param {string} label - Button label
 * @param {Function} onClick - Click handler
 * @returns {HTMLButtonElement}
 */
function createFilterButton(label, onClick) {
  const btn = document.createElement("button");
  btn.innerText = label;
  btn.style.cssText = `
    padding: 8px 12px;
    border: 1px solid #ccc;
    border-radius: 6px;
    background: #f8f8f8;
    cursor: pointer;
  `;
  btn.onclick = onClick;
  return btn;
}

/**
 * Filters task tiles by assessment type
 * @param {string} keyword - Filter keyword or "all"
 */
function filterTasks(keyword) {
  const taskTiles = document.getElementsByClassName("task-tile task-tile-js");

  Array.from(taskTiles).forEach((tile) => {
    const assessmentEl = tile.getElementsByClassName("task-tile-assessment")[0];
    const span = assessmentEl?.getElementsByTagName("span")[1];

    if (!span) return;

    const text = span.innerText.trim();
    const shouldShow = keyword === "all" || text.includes(keyword);
    tile.style.display = shouldShow ? "" : "none";
  });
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
      map[id] = { id, color, label, count: 0 };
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
async function loadTaskTypeCounts() {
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
  const map = buildTaskTypeMap(list, data.taskColorOverrides || {}, isSgp);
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

function injectTaskFilterStyles() {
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
.pe-tf-empty{font-size:13px;font-weight:500;color:#6b7280;background:#f3f4f6;border-radius:999px;padding:7px 14px}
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

    injectTaskFilterStyles();
    section.querySelector(".pe-tf")?.remove();
    const bar = document.createElement("span");
    bar.className = "pe-tf";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Filter tasks by type");

    if (total === 0) {
      const empty = document.createElement("span");
      empty.className = "pe-tf-empty";
      empty.textContent = "No tasks available";
      bar.append(empty);
      section.append(bar);
      return;
    }

    let selected = null;
    const chips = [];
    const makeChip = (id, label, count, color) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `pe-tf-chip${id === null ? " pe-tf-all" : ""}`;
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
      chip.title =
        id === null
          ? `Show all tasks (${count})`
          : `Show only ${label} tasks (${count})`;
      chip.addEventListener("click", () => apply(id === selected ? null : id));
      chips.push({ id, chip });
      return chip;
    };

    function apply(id) {
      selected = id;
      tiles.forEach((tile) => {
        tile.style.display =
          id === null || tile.getAttribute("data-task-type-id") === id
            ? ""
            : "none";
      });
      bar.classList.toggle("filtering", id !== null);
      chips.forEach(({ id: chipId, chip }) => {
        const on = chipId === id;
        chip.classList.toggle("on", on);
        chip.setAttribute("aria-pressed", String(on));
      });
    }

    bar.append(makeChip(null, "All", total));
    types.forEach((type) =>
      bar.append(makeChip(type.id, type.label, type.count, type.color)),
    );
    section.append(bar);
    apply(null);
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
  const tabs = sites
    .map(
      (site) => `
          <li class="nav-item">
            <a class="nav-link ${current && site.key === current.key ? "active" : ""}" id="${site.key}-tab" href="${escapeTabText(site.origin + pathAndQuery)}">${escapeTabText(site.label)}</a>
          </li>`,
    )
    .join("");
  return `
    <div class="content-container d-flex justify-content-between align-items-center">
      <div class="flex-grow-1 d-flex justify-content-center">
        <ul class="nav nav-tabs" id="myTab" role="tablist">${tabs}
        </ul>
      </div>
      ${
        scannerHref
          ? `<label for="scanner-tab" title="Scanner Farm">
               <a style="margin-right: 20px;" class="ms-3 ${isScannerActive ? "active" : ""}" 
                  id="scanner-tab" href="${scannerHref}">
                 <i class="fa fa-desktop" aria-hidden="true"></i>
               </a>
             </label>`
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

  let badge = tab.querySelector(".tab-badge");
  if (!badge) {
    badge = document.createElement("span");
    badge.className = `tab-badge badge rounded-pill bg-${getBadgeColor(number)}`;
    badge.style.cssText = "margin-left: 5px; min-width: 24px; text-align: center;";
    tab.appendChild(badge);
  }

  badge.innerText = number;
  badge.className = `tab-badge badge rounded-pill bg-${getBadgeColor(number)}`;
}

/**
 * Determines badge color based on count
 */
function getBadgeColor(count) {
  const num = parseInt(count, 10);
  if (isNaN(num)) return "secondary";
  if (num === 0) return "info";
  if (num < 10) return "warning";
  return "danger";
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
    const taskTiles = document.getElementsByClassName("task-tile task-tile-js");

    Array.from(taskTiles).forEach((tile) => {
      const taskTypeId = tile.getAttribute("data-task-type-id");
      const scanId = tile.getAttribute("data-scan-id");

      processTaskTile(tile, taskTypeId, scanId);
    });
  } catch (error) {
    console.error("Error in testersCheckbox:", error);
  }
}

/**
 * Processes a single task tile based on task type
 */
function processTaskTile(tile, taskTypeId, scanId) {
  const infoContainer = tile.getElementsByClassName("task-tile-info-container")[0];
  const statloc = tile.querySelector(
    "div.task-tile-info-container > div.task-col.primary > div.task-tile-name"
  );

  if (!infoContainer) {
    console.error("Info container not found for tile:", tile);
    return;
  }

  const taskTypeHandlers = {
    "88": handleDAQuality,
    "6": handleReview,
    "64": handlePrep,
    "4": handleMonitor,
    "84": handleAS,
    "85": handleBL,
    "12": handleAC,
    "13": handleIV,
    "5": handleQA1,
    "14": handleQA2,
  };

  const handler = taskTypeHandlers[taskTypeId];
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
    const fdccolor = fdc === "In Progress - Scan Imported" ? "#094016" : "#520915";

    const div = document.createElement("div");
    div.className = "task-col stat";
    div.innerHTML = `
      <div class="task-tile-completed-by" title="DA Quality Status">
        <div class="caption" title="DA Quality Status">
          <b style="color:${fdccolor};">DA Quality Status:</b>
        </div>
        <div style="color:${fdccolor};" class="value">${fdc}</div>
      </div>
    `;
    statloc?.nextElementSibling?.appendChild(div);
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
    const fdccolor = fdc === "Yes" ? "#E5004C" : "Black";

    const div = document.createElement("div");
    div.className = "task-col stat";
    div.innerHTML = `
      <div class="task-tile-completed-by" title="Connect Status">
        <div class="caption" title="Connect Status">
          <b style="color:${fdccolor}; font-weight: bold; text-shadow: 2px 2px 5px rgba(0, 0, 0, 0.5);">
            Connect:
          </b>
        </div>
        <div style="color:${fdccolor}; font-weight: bold; text-shadow: 2px 2px 5px rgba(0, 0, 0, 0.5);" class="value">
          ${fdc}
        </div>
      </div>
    `;

    statloc?.nextElementSibling?.appendChild(div);

    if (callback) callback();
  });
}

/**
 * Handlers for AS, BL, AC, IV tasks - all use same logic
 */
function handleAS(scanId, infoContainer, statloc) {
  handleWorkflowTasks(scanId, infoContainer);
}

function handleBL(scanId, infoContainer, statloc) {
  handleWorkflowTasks(scanId, infoContainer);
}

function handleAC(scanId, infoContainer, statloc) {
  handleWorkflowTasks(scanId, infoContainer);
}

function handleIV(scanId, infoContainer, statloc) {
  handleWorkflowTasks(scanId, infoContainer);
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
 * Handler for QA2 tasks (14)
 */
function handleQA2(scanId, infoContainer, statloc) {
  handleWorkflowTasks(scanId, infoContainer);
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
 * Appends tester info to container
 */
function appendInfo(label, value, className, title, container) {
  const div = document.createElement("div");
  div.className = `task-row ${className}`;
  div.innerHTML = `
    <div class="task-tile-completed-by" title="${title}">
      <div class="caption" title="${title}"><b>${label}</b></div>
      <div style="color:#800020" class="value">${value}</div>
    </div>
  `;
  container.appendChild(div);
}

/**
 * Appends scan status indicator
 */
function appendScanStatus(status, statloc) {
  if (!status || status.trim() === "") return;

  const statusConfig = {
    "AutomatedScan-Failed": { color: "#F2BED1", label: "Scan Failed" },
    "AutomatedScan-Scanning": { color: "#FFE569", label: "Scanning" },
    "AutomatedScan-Queued": { color: "#00C4FF", label: "Queued" },
    "AutomatedScan-Success": { color: "#00DFA2", label: "Success" },
  };

  const config = statusConfig[status] || { color: "#1B9C85", label: status };

  const div = document.createElement("div");
  div.className = "task-col stat";
  div.innerHTML = `
    <div style="background-color:${config.color}" class="task-tile-completed-by" title="Automated Scan Status">
      <div class="caption" title="Automated Scan Status"><b>Automated Scan Status:</b></div>
      <div class="value">${config.label}</div>
    </div>
  `;
  statloc?.nextElementSibling?.appendChild(div);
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

/**
 * Highlights priority scans nearing SLA
 */
async function prioCheckbox() {
  const data = await getStorageData(["prioCheckboxEnabled"]);
  if (!data.prioCheckboxEnabled || !isQueuePage()) return;

  try {
    const slaElements = document.getElementsByClassName("sla-elapsed-time");
    const dayPattern = /[^0-1]d/g;
    const hourPattern = /[^0]h/g;

    Array.from(slaElements).forEach((slaElement) => {
      const text = slaElement.innerText;
      if (dayPattern.test(text) && hourPattern.test(text)) {
        const label = document.createElement("span");
        label.className = "label label-danger";
        label.style.cssText = "font-weight: bold; color: #AA4A44;";
        label.innerText = "Prioritized";

        slaElement.insertAdjacentElement("afterend", label);
        slaElement.insertAdjacentHTML("afterend", "&nbsp;");
      }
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