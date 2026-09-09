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
    pattern || /^https:\/\/admin\..*\.fortify\.com\/Task\/Queue.*/;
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
    "colorvc1",
    "colorCodedTaskEnabled",
  ]);

  if (!data.colorCodedTaskEnabled || !isQueuePage()) return;

  try {
    const colors = buildColorMap(data);
    const currentUrl = window.location.href;
    const urlSgpPortal = /^https:\/\/admin\.sgp\.fortify\.com\/Task\/Queue.*/;

    taskTypes = urlSgpPortal.test(currentUrl)
      ? buildSgpTaskTypes(colors)
      : buildDefaultTaskTypes(colors);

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
 * Builds color map from storage data
 * @param {Object} data - Storage data
 * @returns {Object} Color map
 */
function buildColorMap(data) {
  return {
    prep: data.colorprep1 || "#ffb55a",
    monitor: data.colormon1 || "#8CA4CC",
    qa1: data.colorq11 || "#7ad3c6",
    auth: data.colorauth1 || "#beb9db",
    business: data.colorbl1 || "#90E0EF",
    access: data.colorac1 || "#9bdcde",
    input: data.coloriv1 || "#D0ECE7",
    qa2: data.colorq21 || "#eacec4",
    review: data.colorrev1 || "#dccef7",
    rem1: data.colorrem11 || "#E8DAEF",
    rem2: data.colorrem21 || "#F2D7D5",
    work: data.colorwork1 || "#baf1e4",
    qw: data.colorqw1 || "#cf91b1",
    da: data.colorda1 || "#91cfa1",
    vc: data.colorvc1 || "#CFCD91",
  };
}

/**
 * Builds task types for SGP portal
 * @param {Object} colors - Color map
 * @returns {Object} Task types
 */
function buildSgpTaskTypes(colors) {
  return {
    9: { id: "9", color: colors.prep, label: "PS", count: 0 },
    10: { id: "10", color: colors.monitor, label: "Monitor", count: 0 },
    11: { id: "11", color: colors.qa1, label: "QA1", count: 0 },
    7: { id: "7", color: colors.review, label: "RW", count: 0 },
    54: { id: "54", color: "#b8a9c9", label: "Validate", count: 0 },
    84: { id: "84", color: colors.auth, label: "AS", count: 0 },
    85: { id: "85", color: colors.business, label: "BL", count: 0 },
    21: { id: "21", color: colors.qw, label: "QW", count: 0 },
  };
}

/**
 * Builds task types for default portals
 * @param {Object} colors - Color map
 * @returns {Object} Task types
 */
function buildDefaultTaskTypes(colors) {
  return {
    54: { id: "54", color: "#b8a9c9", label: "Validate", count: 0 },
    88: { id: "88", color: colors.da, label: "DA Quality", count: 0 },
    84: { id: "84", color: colors.auth, label: "AS", count: 0 },
    85: { id: "85", color: colors.business, label: "BL", count: 0 },
    64: { id: "64", color: colors.prep, label: "PS", count: 0 },
    9: { id: "9", color: colors.prep, label: "PS", count: 0 },
    4: { id: "4", color: colors.monitor, label: "Monitor", count: 0 },
    5: { id: "5", color: colors.qa1, label: "QA1", count: 0 },
    10: { id: "10", color: colors.auth, label: "Auth.", count: 0 },
    11: { id: "11", color: colors.auth, label: "Sess.", count: 0 },
    12: { id: "12", color: colors.access, label: "AC", count: 0 },
    13: { id: "13", color: colors.input, label: "IV", count: 0 },
    14: { id: "14", color: colors.qa2, label: "QA2", count: 0 },
    16: { id: "16", color: "#e3b3ab", label: "Advance", count: 0 },
    49: { id: "49", color: colors.rem1, label: "Rem1", count: 0 },
    50: { id: "50", color: colors.rem2, label: "Rem2", count: 0 },
    6: { id: "6", color: colors.review, label: "RW", count: 0 },
    46: { id: "46", color: colors.work, label: "Work", count: 0 },
    20: { id: "20", color: colors.vc, label: "VC", count: 0 },
    21: { id: "21", color: colors.qw, label: "QW", count: 0 },
  };
}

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
  })(`${total} Found on Task Queue | Fortify on Demand`);
}

// ============================================================================
// FILTER TASKS BY TYPE
// ============================================================================

/**
 * Creates filter buttons for task types
 */
async function filterTask() {
  const data = await getStorageData(["filterbyEnabled"]);
  if (!data.filterbyEnabled || !isQueuePage()) return;

  try {
    const total = Object.values(taskTypes).reduce(
      (sum, type) => sum + type.count,
      0
    );

    const comment = total === 0 ? "No task Available" : "";
    const allButton =
      total === 0
        ? ""
        : "&emsp;<a class='btn btn-default btn-sm passTaskID' id='555'>View All</a>";

    const detailsHtml = Object.values(taskTypes)
      .filter((type) => type.count > 0)
      .map(
        (type) =>
          `&emsp;<a class='btn btn-default btn-sm passTaskID' id='${type.id}' style='background-color: ${type.color};'>${type.label}: ${type.count}</a>`
      )
      .join("");

    const section = document.getElementsByClassName("section")[0];
    if (!section) return;

    section.insertAdjacentHTML(
      "beforeEnd",
      `
        <span style='font-size:25px; font-weight: normal; margin-left: 40px'>
          (${comment}${detailsHtml}${allButton}&nbsp;)
        </span>
      `
    );

    // Attach click handlers
    section.querySelectorAll(".passTaskID").forEach((element) => {
      element.addEventListener("click", () => {
        const selectedID = element.id;
        taskTiles.forEach((taskTile) => {
          const taskTypeID = taskTile.getAttribute("data-task-type-id");
          taskTile.style.display =
            selectedID === "555" || taskTypeID === selectedID ? "" : "none";
        });
      });
    });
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

    const currentOrigin = window.location.origin;
    const currentHref = window.location.href;
    const pathAndQuery = window.location.pathname + window.location.search;

    const regionChecks = {
      isAMS: currentHref.startsWith("https://admin.ams.fortify.com/"),
      isEU: currentHref.startsWith("https://admin.eu.fortify.com/"),
      isEMEA: currentHref.startsWith("https://admin.emea.fortify.com/"),
      isSGP: currentHref.startsWith("https://admin.sgp.fortify.com/"),
      isAPAC: currentHref.startsWith("https://admin.apac.fortify.com/"),
    };

    const scannerFarmMap = {
      "https://admin.ams.fortify.com": "https://admin.ams.fortify.com/Dynamic/ScannerFarm",
      "https://admin.eu.fortify.com": "https://admin.eu.fortify.com/Dynamic/ScannerFarm",
      "https://admin.emea.fortify.com": "https://admin.emea.fortify.com/Dynamic/ScannerFarm",
      "https://admin.sgp.fortify.com": "https://admin.sgp.fortify.com/Dynamic/ScannerFarm",
      "https://admin.apac.fortify.com": "https://admin.apac.fortify.com/Dynamic/ScannerFarm",
    };

    const scannerHref = scannerFarmMap[currentOrigin];
    const isScannerActive = currentHref === scannerHref;

    // Build tabs HTML
    const tabsHTML = buildTabsHTML(
      regionChecks,
      pathAndQuery,
      scannerHref,
      isScannerActive
    );

    // Insert into DOM
    const tabsWrapper = document.createElement("div");
    tabsWrapper.innerHTML = tabsHTML;
    main.prepend(tabsWrapper);

    // Setup badge updates
    setupBadgeUpdates();
  } catch (error) {
    console.error("Error in insertTabs:", error);
  }
}

/**
 * Builds the tabs HTML structure
 */
function buildTabsHTML(regionChecks, pathAndQuery, scannerHref, isScannerActive) {
  return `
    <div class="content-container d-flex justify-content-between align-items-center">
      <div class="flex-grow-1 d-flex justify-content-center">
        <ul class="nav nav-tabs" id="myTab" role="tablist">
          <li class="nav-item">
            <a class="nav-link ${regionChecks.isAMS ? "active" : ""}" id="ams-tab" href="https://admin.ams.fortify.com${pathAndQuery}">AMS</a>
          </li>
          <li class="nav-item">
            <a class="nav-link ${regionChecks.isEU ? "active" : ""}" id="eu-tab" href="https://admin.eu.fortify.com${pathAndQuery}">EU</a>
          </li>
          <li class="nav-item">
            <a class="nav-link ${regionChecks.isEMEA ? "active" : ""}" id="emea-tab" href="https://admin.emea.fortify.com${pathAndQuery}">EMEA</a>
          </li>
          <li class="nav-item">
            <a class="nav-link ${regionChecks.isSGP ? "active" : ""}" id="sgp-tab" href="https://admin.sgp.fortify.com${pathAndQuery}">SGP</a>
          </li>
          <li class="nav-item">
            <a class="nav-link ${regionChecks.isAPAC ? "active" : ""}" id="apac-tab" href="https://admin.apac.fortify.com${pathAndQuery}">APAC</a>
          </li>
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
function setupBadgeUpdates() {
  const regionMap = {
    "ams-tab": "ams",
    "eu-tab": "eu",
    "emea-tab": "emea",
    "apac-tab": "apac",
    "sgp-tab": "sgp",
  };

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
// TESTER NAMES AND FOD CONNECT STATUS
// ============================================================================

/**
 * Displays tester names and FOD Connect status on task tiles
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
  handleFODConnectStatus(scanId, statloc);
}

/**
 * Handler for Monitor tasks (4)
 */
function handleMonitor(scanId, infoContainer, statloc) {
  handleFODConnectStatus(scanId, statloc, () => {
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
 * Handles FOD Connect status display
 */
function handleFODConnectStatus(scanId, statloc, callback = null) {
  const url = `${window.location.origin}/Dynamic/Overview/${scanId}`;
  fetchData(url, (doc) => {
    const fdcElement = doc.querySelector(".col-sm-6")?.childNodes[5]?.childNodes[5]?.childNodes[3];
    const fdc = fdcElement ? fdcElement.innerText.replace(/\s/g, "") : "";
    const fdccolor = fdc === "Yes" ? "#E5004C" : "Black";

    const div = document.createElement("div");
    div.className = "task-col stat";
    div.innerHTML = `
      <div class="task-tile-completed-by" title="Fortify on Demand Connect Status">
        <div class="caption" title="Fortify on Demand Connect Status">
          <b style="color:${fdccolor}; font-weight: bold; text-shadow: 2px 2px 5px rgba(0, 0, 0, 0.5);">
            Fortify on Demand Connect:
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
    const testerInfo = extractTesterInfo(divElements, ["Preparation and Setup", "Monitor WebInspect"]);

    if (testerInfo["Preparation and Setup"]) {
      const testerNamePS = testerInfo["Preparation and Setup"] === "activity completed"
        ? "Automated Scan"
        : testerInfo["Preparation and Setup"];
      appendInfo("PS:", testerNamePS, "quaternary", "Preparation and Setup", infoContainer);
    }

    if (testerInfo["Monitor WebInspect"]) {
      appendInfo("M:", testerInfo["Monitor WebInspect"], "quaternary", "Monitor", infoContainer);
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
    if (targetStages.includes(spanValue)) {
      info[spanValue] = divElement.getAttribute("title") || "";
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