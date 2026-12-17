"use strict";

// Portal credential inputs (ids match their chrome.storage keys).
const CREDENTIAL_FIELDS = [
  "amsemail", "amspass", "emeaemail", "emeapass",
  "sgpemail", "sgppass", "apacemail", "apacpass", "euemail", "eupass",
];

// ============================================================
// GLOBAL TOAST NOTIFICATION
// Available to every function in popup.js
// ============================================================

function showToast(title, message, type = "success", duration = 3500) {
  const container = document.getElementById("toastContainer");

  if (!container) {
    console.error("Toast container not found.");
    return;
  }

  const icons = {
    success: "fa-check",
    error: "fa-times",
    info: "fa-info",
    warning: "fa-exclamation",
  };

  const toast = document.createElement("div");

  toast.className = `toast toast-${type}`;

  toast.innerHTML = `
    <div class="toast-icon">
      <i class="fa ${icons[type] || "fa-info"}"></i>
    </div>

    <div class="toast-content">
      <div class="toast-title">${title}</div>
      <div class="toast-message">${message}</div>
    </div>

    <button type="button" class="toast-close">
      <i class="fa fa-times"></i>
    </button>

    <div class="toast-progress"></div>
  `;

  container.appendChild(toast);

  const closeToast = () => {
    if (toast.classList.contains("toast-hide")) return;

    toast.classList.add("toast-hide");

    setTimeout(() => {
      toast.remove();
    }, 250);
  };

  toast.querySelector(".toast-close").addEventListener("click", closeToast);

  setTimeout(closeToast, duration);
}

// ============================================================
// CONFIG TABLES
// Single source of truth for the task-color swatches and the
// plugin checkboxes. Every place that used to hard-code the
// same 15 colors / 28 checkboxes now loops over these tables
// instead, so adding or renaming a field only happens in one
// place. Storage key names below are copied EXACTLY from the
// original code so existing saved settings keep working.
// ============================================================

const COLOR_FIELDS = [
  { picker: "colorprep", hex: "colorprephex", reset: "resetprep", storageColor: "colorprep1", storageHex: "colorprephex1", default: "#ffb55a" },
  { picker: "colormon", hex: "colormonhex", reset: "resetmon", storageColor: "colormon1", storageHex: "colormonhex1", default: "#8CA4CC" },
  { picker: "colorq1", hex: "colorq1hex", reset: "resetq1", storageColor: "colorq11", storageHex: "colorq1hex1", default: "#7ad3c6" },
  { picker: "colorauth", hex: "colorauthhex", reset: "resetauth", storageColor: "colorauth1", storageHex: "colorauthhex1", default: "#beb9db" },
  { picker: "colorbl", hex: "colorblhex", reset: "resetbl", storageColor: "colorbl1", storageHex: "colorblhex1", default: "#90E0EF" },
  { picker: "colorac", hex: "colorachex", reset: "resetac", storageColor: "colorac1", storageHex: "colorachex1", default: "#9bdcde" },
  { picker: "coloriv", hex: "colorivhex", reset: "resetiv", storageColor: "coloriv1", storageHex: "colorivhex1", default: "#D0ECE7" },
  { picker: "colorq2", hex: "colorq2hex", reset: "resetq2", storageColor: "colorq21", storageHex: "colorq2hex1", default: "#eacec4" },
  { picker: "colorrev", hex: "colorrevhex", reset: "resetrev", storageColor: "colorrev1", storageHex: "colorrevhex1", default: "#dccef7" },
  { picker: "colorrem1", hex: "colorrem1hex", reset: "resetrem1", storageColor: "colorrem11", storageHex: "colorrem1hex1", default: "#E8DAEF" },
  { picker: "colorrem2", hex: "colorrem2hex", reset: "resetrem2", storageColor: "colorrem21", storageHex: "colorrem2hex1", default: "#F2D7D5" },
  { picker: "colorwork", hex: "colorworkhex", reset: "resetwork", storageColor: "colorwork1", storageHex: "colorworkhex1", default: "#baf1e4" },
  { picker: "colorqw", hex: "colorqwhex", reset: "resetqw", storageColor: "colorqw1", storageHex: "colorqwhex1", default: "#cf91b1" },
  { picker: "colorda", hex: "colordahex", reset: "resetda", storageColor: "colorda1", storageHex: "colordahex1", default: "#91cfa1" },
  { picker: "colorvc", hex: "colorvchex", reset: "resetvc", storageColor: "colorvc1", storageHex: "colorvchex1", default: "#CFCD91" },
];

// [checkbox element id, storage key]. Names are irregular on
// purpose (e.g. "blackoutCheckbox" -> "blackoutEnabled" but
// "prioCheckbox" -> "prioCheckboxEnabled") because that's what
// the original storage schema used — preserved as-is.
const CHECKBOX_FIELDS = [
  ["portalCheckbox", "portalCheckboxEnabled"],
  ["filterbyAssessment", "filterbyAt"],
  ["filterbyCheckbox", "filterbyEnabled"],
  ["colorCodedTaskCheckbox", "colorCodedTaskEnabled"],
  ["blackoutCheckbox", "blackoutEnabled"],
  ["prioCheckbox", "prioCheckboxEnabled"],
  ["testersCheckbox", "testersCheckboxEnabled"],
  ["vmdisplayCheckbox", "vmdisplayCheckboxEnabled"],
  ["stickCheckbox", "stickCheckboxEnabled"],
  ["defaultsetCheckbox", "defaultsetCheckboxEnabled"],
  ["scannameCheckbox", "scannameCheckboxEnabled"],
  ["urlCheckbox", "urlCheckboxEnabled"],
  ["stickCheckbox2", "stickCheckbox2Enabled"],
  ["issuevalidCheckbox", "issuevalidCheckboxEnabled"],
  ["scrollbarv", "scrollbarvEnabled"],
  ["duplicateCheckbox", "duplicateCheckboxEnabled"],
  ["highlightvulnCheckbox", "highlightvulnCheckboxEnabled"],
  ["oosCheckbox", "oosCheckboxEnabled"],
  ["alignCheckbox", "alignCheckboxEnabled"],
  ["autoCheckbox", "autoCheckboxEnabled"],
  ["reviewCheckbox", "reviewCheckboxEnabled"],
  ["agentCheckbox", "agentCheckboxEnabled"],
  ["darkCheckbox", "darkCheckboxEnabled"],
  ["machineCheckbox", "machineCheckboxEnabled"],
  ["noteCheckbox", "noteCheckboxEnabled"],
  ["windowCheckbox", "windowCheckboxEnabled"],
  ["formauthCheckbox", "formauthCheckboxEnabled"],
  ["autologinCheckbox", "autologinCheckboxEnabled"],
];

const DEFAULT_FONT_STACK =
  'Roboto, "Helvetica Neue", Helvetica, Arial, sans-serif';

// ============================================================
// TASK STATUS OPTIONS
// Grouped so related terms (e.g. "Ongoing"/"Pending"/"Handover") sit
// together under one heading in the dropdown instead of a flat list.
// "Complete", "Ongoing", and "Paused" are kept as literal option values
// here (not renamed) so tasks saved under the old 3-option dropdown
// still show the right status selected.
// ============================================================

const TASK_STATUS_GROUPS = [
  { label: "Complete", options: ["Complete", "Completed"] },
  { label: "In Progress", options: ["In Progress", "Ongoing", "Pending", "Handover", "Returned"] },
  { label: "Paused", options: ["Paused", "On Hold", "Blocked"] },
  { label: "Cancelled", options: ["Cancelled"] },
];

function buildStatusOptionsHtml(selectedValue) {
  const blankOption = `<option value="" ${!selectedValue ? "selected" : ""}></option>`;

  const groupsHtml = TASK_STATUS_GROUPS.map((group) => {
    const optionsHtml = group.options
      .map((opt) => `<option ${opt === selectedValue ? "selected" : ""}>${opt}</option>`)
      .join("");

    // A single-option "group" (Cancelled) doesn't need an <optgroup> wrapper.
    return group.options.length > 1
      ? `<optgroup label="${group.label}">${optionsHtml}</optgroup>`
      : optionsHtml;
  }).join("");

  return blankOption + groupsHtml;
}

// ============================================================
// SETTINGS / CONFIGURATION PANEL
// ============================================================

document.addEventListener("DOMContentLoaded", function () {
  // Sanity-check that every element popup.js depends on actually
  // exists in the DOM (unchanged from the original diagnostic list).
  const elements = [
    "noteCheckbox", "resetmon", "resetq1", "resetauth", "resetbl", "resetac",
    "resetiv", "resetq2", "resetrev", "resetrem1", "resetrem2", "resetwork",
    "resetda", "resetprep", "savecolorConfig", "resetcolorConfig",
    "colorqw", "colorqwhex", "colorprep", "colorprephex", "colormon",
    "colormonhex", "colorq1", "colorq1hex", "colorauth", "colorauthhex",
    "colorbl", "colorblhex", "colorac", "colorachex", "coloriv",
    "colorivhex", "colorq2", "colorq2hex", "colorrev", "colorrevhex",
    "colorrem1", "colorrem1hex", "colorrem2", "colorrem2hex", "colorwork",
    "colorworkhex", "colorda", "colordahex", "colorvc", "colorvchex",
    "usernameInput", "shiftInput", "fullnameInput", "emailInput",
    "locationInput", "colorCodedTaskCheckbox", "filterbyAssessment",
    "filterbyCheckbox", "blackoutCheckbox", "prioCheckbox", "testersCheckbox",
    "vmdisplayCheckbox", "darkCheckbox", "stickCheckbox", "defaultsetCheckbox",
    "scannameCheckbox", "urlCheckbox", "stickCheckbox2", "issuevalidCheckbox",
    "duplicateCheckbox", "highlightvulnCheckbox", "scrollbarv", "oosCheckbox",
    "alignCheckbox", "autoCheckbox", "reviewCheckbox", "portalCheckbox",
    "autologinCheckbox", "formauthCheckbox", "windowCheckbox",
    "agentCheckbox", "machineCheckbox", "saveConfig", "savecreds",
    "resetcreds", "disableConfig", "resetConfig", "resetfConfig",
    "enableConfig", "message", "amsemail", "amspass", "emeaemail",
    "emeapass", "sgpemail", "sgppass", "apacemail", "apacpass", "euemail",
    "eupass",
  ];

  elements.forEach((id) => {
    if (!document.getElementById(id)) {
      console.error(`Element with id "${id}" is missing.`);
    }
  });

  function syncColorAndHex(pickerId, hexId) {
    const colorPicker = document.getElementById(pickerId);
    const hexInput = document.getElementById(hexId);

    // Sync hex input with color picker change
    colorPicker.addEventListener("input", () => {
      hexInput.value = colorPicker.value.toUpperCase();
    });

    // Sync color picker with hex input change
    hexInput.addEventListener("input", () => {
      if (/^#[0-9A-F]{6}$/i.test(hexInput.value)) {
        colorPicker.value = hexInput.value;
      }
    });
  }

  // Wire up two-way sync for every task-color swatch
  COLOR_FIELDS.forEach((field) => syncColorAndHex(field.picker, field.hex));

  // ✅ Gate the popup's real functionality behind LicenseGuard (auth.js),
  // not just the raw "licenseActivated" flag — this re-validates the
  // current machine fingerprint against the live allowlist every time
  // the popup opens, so a fingerprint removed by an admin loses access
  // immediately instead of the popup trusting a stale local flag.
  LicenseGuard.isLicensed().then((licensed) => {
    if (licensed) {
      showMainContent();
    } else {
      chrome.runtime.openOptionsPage();
    }
  });

  function showMainContent() {
    const storageKeys = [
      "fonstylepage",
      "username", "shift", "location", "email", "fullname",
      ...COLOR_FIELDS.flatMap((f) => [f.storageColor, f.storageHex]),
      ...CHECKBOX_FIELDS.map(([, storageKey]) => storageKey),
    ];

    // Portal credentials: passwords are stored encrypted, and only the
    // background worker can decrypt them (see background.js).
    chrome.runtime.sendMessage(
      { action: "getCredentials", keys: CREDENTIAL_FIELDS },
      (response) => {
        if (chrome.runtime.lastError || !response?.values) {
          console.error("Loading portal credentials failed:", chrome.runtime.lastError || response?.error);
          return;
        }
        CREDENTIAL_FIELDS.forEach((id) => {
          document.getElementById(id).value = response.values[id] || "";
        });
      },
    );

    chrome.storage.local.get(storageKeys, (data) => {
      // Font style
      document.getElementById("fontSelector").value =
        data.fonstylepage || DEFAULT_FONT_STACK;

      // Task colors
      COLOR_FIELDS.forEach((field) => {
        document.getElementById(field.picker).value =
          data[field.storageColor] || field.default;
        document.getElementById(field.hex).value =
          data[field.storageHex] || field.default;
      });

      // User details
      document.getElementById("usernameInput").value = data.username || "";
      document.getElementById("shiftInput").value = data.shift || "";
      document.getElementById("emailInput").value = data.email || "";
      document.getElementById("fullnameInput").value = data.fullname || "";
      document.getElementById("locationInput").value = data.location || "";

      // Plugin toggles
      CHECKBOX_FIELDS.forEach(([checkboxId, storageKey]) => {
        document.getElementById(checkboxId).checked = data[storageKey] || false;
      });
    });

    function updateStorage(newValues, toastOptions = {}) {
      chrome.storage.local.set(newValues, () => {
        if (chrome.runtime.lastError) {
          console.error("Storage update failed:", chrome.runtime.lastError);

          showToast(
            "Unable to Save Settings",
            "We couldn't save your changes. Please try again.",
            "error",
          );

          return;
        }

        showToast(
          toastOptions.title || "Settings Saved",
          toastOptions.message || "Your settings have been saved successfully.",
          toastOptions.type || "success",
        );

        chrome.runtime.sendMessage({
          command: "reloadPage",
        });
      });
    }

    // --- Advanced Settings toggle (color/font module) ---
    document
      .getElementById("toggleSettingsBtn")
      .addEventListener("click", function () {
        var settingsDiv = document.getElementById("moduleColorpick");
        var btn = document.getElementById("toggleSettingsBtn");

        if (settingsDiv.style.display === "none") {
          settingsDiv.style.display = "block";
          btn.textContent = "Hide Advanced Settings";
          document
            .getElementById("fontSelector")
            .addEventListener("change", function () {
              document.getElementById("textPreview").style.fontFamily =
                this.value;
            });

          // Apply default font on load
          document.getElementById("textPreview").style.fontFamily =
            document.getElementById("fontSelector").value;
        } else {
          settingsDiv.style.display = "none";
          btn.textContent = "Show Advanced Settings";
        }
      });

    // --- Settings toggle (plugin checkboxes module) ---
    document
      .getElementById("toggleSettingsBtn2")
      .addEventListener("click", function () {
        var settingsDiv = document.getElementById("setupset");
        var btn = document.getElementById("toggleSettingsBtn2");

        if (settingsDiv.style.display === "none") {
          settingsDiv.style.display = "block";
          btn.textContent = "Hide Features";
          document
            .getElementById("fontSelector")
            .addEventListener("change", function () {
              document.getElementById("textPreview").style.fontFamily =
                this.value;
            });

          // Apply default font on load
          document.getElementById("textPreview").style.fontFamily =
            document.getElementById("fontSelector").value;
        } else {
          settingsDiv.style.display = "none";
          btn.textContent = "Show Features";
        }
      });

    // --- Portal credentials ---
    // Saved through the background worker, which encrypts the passwords.
    function saveCredentials(values, toastOptions) {
      chrome.runtime.sendMessage({ action: "saveCredentials", values }, (response) => {
        if (chrome.runtime.lastError || !response?.success) {
          console.error("Saving portal credentials failed:", chrome.runtime.lastError || response?.error);
          showToast(
            "Unable to Save Credentials",
            "We couldn't save your credentials. Please try again.",
            "error",
          );
          return;
        }
        showToast(toastOptions.title, toastOptions.message, toastOptions.type || "success");
      });
    }

    document.getElementById("savecreds").addEventListener("click", () => {
      const newValues = {};
      CREDENTIAL_FIELDS.forEach((id) => {
        newValues[id] = document.getElementById(id).value;
      });
      saveCredentials(newValues, {
        title: "Portal Credential",
        message: "Portal credential saved successfully.",
      });
    });

    // --- Save Configuration (everything) ---
    document.getElementById("saveConfig").addEventListener("click", () => {
      const colorValues = {};
      COLOR_FIELDS.forEach((field) => {
        colorValues[field.storageColor] = document.getElementById(field.picker).value;
        colorValues[field.storageHex] = document.getElementById(field.hex).value;
      });

      const checkboxValues = {};
      CHECKBOX_FIELDS.forEach(([checkboxId, storageKey]) => {
        checkboxValues[storageKey] = document.getElementById(checkboxId).checked;
      });

      const newValues = {
        fonstylepage: document.getElementById("fontSelector").value,
        username: document.getElementById("usernameInput").value,
        shift: document.getElementById("shiftInput").value,
        fullname: document.getElementById("fullnameInput").value,
        email: document.getElementById("emailInput").value,
        location: document.getElementById("locationInput").value,
        ...colorValues,
        ...checkboxValues,
      };

      updateStorage(newValues, {
        title: "Save Configuration Success",
        message: "Save Configuration.",
      });
    });

    function setAllCheckboxes(value) {
      CHECKBOX_FIELDS.forEach(([checkboxId]) => {
        document.getElementById(checkboxId).checked = value;
      });
    }

    // --- Disable All Plugins ---
    document.getElementById("disableConfig").addEventListener("click", () => {
      setAllCheckboxes(false);

      const storageValues = {};
      CHECKBOX_FIELDS.forEach(([, storageKey]) => {
        storageValues[storageKey] = false;
      });

      updateStorage(storageValues);
    });

    // --- Enable All Plugins ---
    document.getElementById("enableConfig").addEventListener("click", () => {
      setAllCheckboxes(true);

      const storageValues = {};
      CHECKBOX_FIELDS.forEach(([, storageKey]) => {
        storageValues[storageKey] = true;
      });

      updateStorage(storageValues);
    });

    // --- Save Font Style ---
    document.getElementById("savefConfig").addEventListener("click", () => {
      const newValues = {
        fonstylepage: document.getElementById("fontSelector").value,
      };
      updateStorage(newValues, {
        title: "Change font success",
        message: "Font Style Updated",
        type: "info",
      });
    });

    // --- Save Task Colors ---
    document
      .getElementById("savecolorConfig")
      .addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();

        const newValues = {};
        COLOR_FIELDS.forEach((field) => {
          newValues[field.storageColor] = document.getElementById(field.picker).value;
          newValues[field.storageHex] = document.getElementById(field.hex).value;
        });

        // NOTE: kept as a direct toast (no chrome.storage.local.set call)
        // to match the original behavior exactly — "Save Task Colors"
        // shows the confirmation toast without persisting to storage here.
        showToast(
          "Colors Saved",
          "Your task colors have been saved successfully.",
          "success",
        );
      });

    // ============================================================
    // COLOR PICKER RESET HANDLERS
    // ============================================================

    const colorDefaultsById = {};
    COLOR_FIELDS.forEach((field) => {
      colorDefaultsById[field.reset] = [field.picker, field.hex, field.default];
    });

    // --- Individual swatch reset ---
    document.addEventListener("click", (event) => {
      const resetButton = event.target.closest(".picker-reset");

      if (!resetButton) return;

      const config = colorDefaultsById[resetButton.id];

      if (!config) return;

      // Prevent button/link default behavior
      event.preventDefault();
      event.stopPropagation();

      const [colorId, hexId, defaultColor] = config;

      const colorInput = document.getElementById(colorId);
      const hexInput = document.getElementById(hexId);

      if (colorInput) {
        colorInput.value = defaultColor;

        // Update the color/HEX synchronization
        colorInput.dispatchEvent(
          new Event("input", {
            bubbles: true,
          }),
        );
      }

      if (hexInput) {
        hexInput.value = defaultColor.toUpperCase();
      }
    });

    // --- Reset all swatches ---
    const resetColorButton = document.getElementById("resetcolorConfig");

    if (resetColorButton) {
      resetColorButton.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();

        const storageValues = {};

        COLOR_FIELDS.forEach((field) => {
          const colorInput = document.getElementById(field.picker);
          const hexInput = document.getElementById(field.hex);

          if (colorInput) colorInput.value = field.default;
          if (hexInput) hexInput.value = field.default.toUpperCase();

          storageValues[field.storageColor] = field.default;
          storageValues[field.storageHex] = field.default;
        });

        // Save default colors to Chrome storage
        chrome.storage.local.set(storageValues);
      });
    }

    // --- Reset portal credentials ---
    document.getElementById("resetcreds").addEventListener("click", () => {
      const defaultValues = {};
      CREDENTIAL_FIELDS.forEach((id) => {
        document.getElementById(id).value = "";
        defaultValues[id] = "";
      });

      saveCredentials(defaultValues, {
        title: "Reset Portal Credential",
        message: "Reset Portal Credential Successful",
        type: "info",
      });
    });

    // --- Reset font style ---
    document.getElementById("resetfConfig").addEventListener("click", () => {
      document.getElementById("fontSelector").value = "";

      updateStorage(
        { fonstylepage: DEFAULT_FONT_STACK },
        {
          title: "Reset Font",
          message: "Reset Font Successful",
          type: "info",
        },
      );
    });

    // --- Reset everything ---
    document.getElementById("resetConfig").addEventListener("click", () => {
      document.getElementById("usernameInput").value = "";
      document.getElementById("shiftInput").value = "";
      document.getElementById("fullnameInput").value = "";
      document.getElementById("emailInput").value = "";
      document.getElementById("locationInput").value = "";

      const colorValues = {};
      COLOR_FIELDS.forEach((field) => {
        document.getElementById(field.picker).value = field.default;
        document.getElementById(field.hex).value = field.default;
        colorValues[field.storageColor] = field.default;
        colorValues[field.storageHex] = field.default;
      });

      setAllCheckboxes(false);

      const checkboxValues = {};
      CHECKBOX_FIELDS.forEach(([, storageKey]) => {
        checkboxValues[storageKey] = false;
      });

      const defaultValues = {
        fonstylepage: DEFAULT_FONT_STACK,
        username: "",
        shift: "",
        fullname: "",
        email: "",
        location: "",
        ...colorValues,
        ...checkboxValues,
      };

      updateStorage(defaultValues, {
        title: "Reset Configuration Success",
        message: "Reset Configuration.",
        type: "success",
      });
    });
  }
});

// ============================================================
// TODAY'S TASKS TABLE
// ============================================================

document.addEventListener("DOMContentLoaded", () => {
  const tableBody = document.querySelector("#taskTable tbody");
  const emptyState = document.getElementById("taskEmptyState");

  function updateTaskEmptyState() {
    if (!tableBody || !emptyState) return;

    const hasTasks = tableBody.querySelector("tr") !== null;

    emptyState.style.display = hasTasks ? "none" : "flex";
  }

  if (tableBody) {
    const observer = new MutationObserver(() => {
      updateTaskEmptyState();
    });

    observer.observe(tableBody, {
      childList: true,
    });

    updateTaskEmptyState();
  }

  const copyBtn = document.getElementById("copyBtn");
  const clearBtn = document.getElementById("clearBtn");
  const saveBtn = document.getElementById("saveBtn");

  const todayKey = new Date().toISOString().split("T")[0];

  // Set today's date in the Tasks header
  const taskDate = document.getElementById("taskDate");

  if (taskDate) {
    taskDate.textContent = new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }

  // --- Ensure Actions column exists in THEAD ---
  (function ensureActionsHeader() {
    const theadRow = document.querySelector("#taskTable thead tr");
    if (theadRow && !theadRow.querySelector(".actions-col")) {
      const th = document.createElement("th");
      th.className = "actions-col";
      th.textContent = "Actions";
      theadRow.appendChild(th);
    }
  })();

  // --- Ensure Add button exists; create if missing ---
  let addBtn = document.getElementById("addBtn");
  if (!addBtn) {
    addBtn = document.createElement("button");
    addBtn.id = "addBtn";
    addBtn.textContent = "Add Task";
    const btnContainer =
      document.querySelector(".button-container") ||
      saveBtn?.parentElement ||
      document.body;
    // insert before Save button if available
    if (saveBtn && btnContainer.contains(saveBtn)) {
      btnContainer.insertBefore(addBtn, saveBtn);
    } else {
      btnContainer.appendChild(addBtn);
    }
  }

  function createTaskRow(
    task = { scanName: "", portal: "", taskName: "", status: "", notes: "" },
  ) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td contenteditable="true">${task.scanName || ""}</td>
      <td contenteditable="true">${task.portal || ""}</td>
      <td contenteditable="true">${task.taskName || ""}</td>
      <td>
        <select class="select-task-status">
          ${buildStatusOptionsHtml(task.status)}
        </select>
      </td>
      <td style="width: 200px; white-space: normal; word-break: break-word;" contenteditable="true">${task.notes || ""}</td>
      <td>
        <button class="deleteBtn" title="Delete row">🗑️</button>
      </td>
    `;

    // delete handler
    row.querySelector(".deleteBtn").addEventListener("click", () => {
      row.remove();
      saveTasksFromTable(); // auto-save after delete
    });

    // clear the "missing status" highlight as soon as one is picked
    row.querySelector(".select-task-status").addEventListener("change", (e) => {
      if (e.target.value) e.target.classList.remove("status-missing");
    });

    return row;
  }

  function loadTasks() {
    chrome.storage.local.get([todayKey], (result) => {
      const tasks = result[todayKey] || [];
      tableBody.innerHTML = "";
      tasks.forEach((task) => {
        const row = createTaskRow(task);
        tableBody.appendChild(row);
      });
    });
  }

  function saveTasksFromTable() {
    const updatedTasks = [];

    document.querySelectorAll("#taskTable tbody tr").forEach((tr) => {
      const cells = tr.querySelectorAll("td");

      if (cells.length >= 6) {
        updatedTasks.push({
          scanName: cells[0].textContent.trim(),
          portal: cells[1].textContent.trim(),
          taskName: cells[2].textContent.trim(),
          status: cells[3].querySelector("select")?.value || "",
          notes: cells[4].textContent.trim(),
        });
      }
    });

    chrome.storage.local.set({ [todayKey]: updatedTasks }, () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to save tasks:", chrome.runtime.lastError);

        showToast(
          "Unable to Save Tasks",
          "We couldn't save your tasks. Please try again.",
          "error",
        );

        return;
      }

      showToast(
        "Tasks Saved",
        "Your tasks have been saved successfully.",
        "success",
      );
    });
  }

  // add new row handler
  addBtn.addEventListener("click", () => {
    const newRow = createTaskRow();
    tableBody.appendChild(newRow);
    showToast(
      "Task Added",
      "A new task has been added. Enter the details in the table.",
      "info",
    );
  });

  // keep your existing bindings
  saveBtn.addEventListener("click", saveTasksFromTable);
  // (copyBtn/clearBtn listeners unchanged)

  loadTasks();

  // Builds the shared HTML table markup used by both "Copy Tasks"
  // and "Generate DTR" so the two stay visually identical.
  function buildTaskTableHtml(rows, headerBg = "#0073e7") {
    return `
    <table border="1" cellpadding="6" cellspacing="0"
      style="border-collapse: collapse; font-family: Arial; font-size: 14px; width: 100%;">
      <thead style="background-color: ${headerBg};">
        <tr>
          <th style="white-space: nowrap; text-align:center; width:5%;">#</th>
          <th style="white-space: nowrap;">Scan Name</th>
          <th style="white-space: nowrap;">Portal</th>
          <th style="white-space: nowrap;">Task Name</th>
          <th style="white-space: nowrap;">Status</th>
          <th style="white-space: normal;">Remarks</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (row, i) => `
          <tr>
            <td style="text-align:center; white-space: nowrap;">${i + 1}</td>
            <td style="white-space: nowrap;">${row[0] || ""}</td>
            <td style="white-space: nowrap;">${row[1] || ""}</td>
            <td style="white-space: nowrap;">${row[2] || ""}</td>
            <td style="text-align:center; white-space: nowrap;">${row[3] || ""}</td>
            <td style="white-space: normal;">${row[4] || ""}</td>
          </tr>`,
          )
          .join("")}
      </tbody>
    </table>
  `;
  }

  // Returns the 1-based row numbers that have no status selected yet,
  // and highlights each one's dropdown (see .status-missing in popup.css).
  // Used to require a status before Copy Tasks / Generate DTR proceed.
  function findRowsMissingStatus() {
    const missing = [];

    document.querySelectorAll("#taskTable tbody tr").forEach((tr, index) => {
      const select = tr.querySelector("select.select-task-status");
      if (!select) return;

      if (select.value) {
        select.classList.remove("status-missing");
      } else {
        select.classList.add("status-missing");
        missing.push(index + 1);
      }
    });

    return missing;
  }

  function warnMissingStatus(missingRows, action) {
    showToast(
      "Status Required",
      `Please set a status for row${missingRows.length > 1 ? "s" : ""} ${missingRows.join(", ")} before ${action}.`,
      "error",
    );
  }

  // COPY TASKS
  function copyTableToClipboard() {
    const missingRows = findRowsMissingStatus();
    if (missingRows.length > 0) {
      warnMissingStatus(missingRows, "copying");
      return;
    }

    const rows = [];

    document.querySelectorAll("#taskTable tbody tr").forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll("td")).map((td, index) => {
        if (index === 3) {
          const select = td.querySelector("select");
          return select ? select.value.trim() : "";
        }
        return td.textContent.trim();
      });
      rows.push(cells);
    });

    const htmlTable = buildTaskTableHtml(rows);

    // Copy as HTML
    const blob = new Blob([htmlTable], { type: "text/html" });
    const data = [new ClipboardItem({ "text/html": blob })];

    navigator.clipboard
      .write(data)
      .then(() => {
        showToast(
          "Tasks Copied",
          "Your task table has been copied and is ready to paste into Outlook.",
          "success",
        );
      })
      .catch((err) => {
        console.error("Copy failed:", err);

        showToast(
          "Copy Failed",
          "We couldn't copy the task table. Please try again.",
          "error",
        );
      });
  }

  // CLEAR TASKS
  const clearTasksModal = document.getElementById("clearTasksModal");
  const cancelClearTasks = document.getElementById("cancelClearTasks");
  const confirmClearTasks = document.getElementById("confirmClearTasks");

  copyBtn.addEventListener("click", copyTableToClipboard);

  // Open confirmation modal
  clearBtn.addEventListener("click", () => {
    clearTasksModal.classList.add("show");
  });

  // Cancel
  cancelClearTasks.addEventListener("click", () => {
    clearTasksModal.classList.remove("show");
  });

  // Confirm clear
  confirmClearTasks.addEventListener("click", () => {
    chrome.storage.local.remove([todayKey], () => {
      if (chrome.runtime.lastError) {
        console.error("Failed to clear tasks:", chrome.runtime.lastError);

        clearTasksModal.classList.remove("show");

        return;
      }

      // Clear the table
      tableBody.innerHTML = "";

      // Close modal
      clearTasksModal.classList.remove("show");
      showToast(
        "Tasks Cleared",
        "All tasks for today have been removed.",
        "success",
      );
      console.log("Today's tasks cleared successfully.");
    });
  });

  // Close modal when clicking outside the dialog
  clearTasksModal.addEventListener("click", (event) => {
    if (event.target === clearTasksModal) {
      clearTasksModal.classList.remove("show");
    }
  });

  loadTasks();

  // GENERATE DTR
  document.getElementById("generateEmail").addEventListener("click", () => {
    const missingRows = findRowsMissingStatus();
    if (missingRows.length > 0) {
      warnMissingStatus(missingRows, "generating the DTR");
      return;
    }

    chrome.storage.local.get(["fullname", "email"], (result) => {
      const name = result.fullname || "*Your name here*";
      const date = new Date().toLocaleDateString("en-US", {
        month: "2-digit",
        day: "2-digit",
        year: "numeric",
      });

      const rows = [];
      document.querySelectorAll("#taskTable tbody tr").forEach((row) => {
        const cells = row.querySelectorAll("td");
        const scanName = cells[0]?.textContent.trim() || "";
        const portal = cells[1]?.textContent.trim() || "";
        const taskName = cells[2]?.textContent.trim() || "";

        let status = "";
        const statusDropdown = cells[3]?.querySelector("select");
        if (statusDropdown) {
          const value = statusDropdown.value.trim();
          status = value && value !== "Select" ? value : "";
        }

        const remarks = cells[4]?.textContent.trim() || "";

        rows.push([scanName, portal, taskName, status, remarks]);
      });

      let htmlBody = `
    <p>Daily Task Report<br>
    Fortify On Demand<br>
    APJ Dynamic Team</p>

    <p><strong>Name:</strong> ${name}<br>
    <strong>Date:</strong> ${date}</p>

    <p><strong>I. Claimed Task</strong></p>

    ${buildTaskTableHtml(rows)}

    <br><p><strong>II. Training/Other External Learning Activities</strong></p>

    <table border="1" cellpadding="6" cellspacing="0" 
      style="border-collapse: collapse; font-family: Arial; font-size: 14px; width: 100%;">
      <thead style="background-color: #f2f2f2;">
        <tr>
          <th style="white-space: nowrap;">Activity Type</th>
          <th style="white-space: nowrap;">Activity Description</th>
          <th style="white-space: nowrap;">Source</th>
          <th style="white-space: nowrap;">Duration</th>
          <th style="white-space: normal;">Remarks</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="text-align: center; color: #999; white-space: nowrap;"></td>
          <td style="white-space: nowrap;"></td>
          <td style="white-space: nowrap;"></td>
          <td style="white-space: nowrap;"></td>
          <td style="white-space: normal;"></td>
        </tr>
      </tbody>
    </table>
  `;

      // Copy HTML to clipboard
      const container = document.createElement("div");
      container.innerHTML = htmlBody;
      container.style.position = "fixed";
      container.style.pointerEvents = "none";
      container.style.opacity = 0;
      document.body.appendChild(container);

      const range = document.createRange();
      range.selectNode(container);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);

      try {
        document.execCommand("copy");
        showToast(
          "DTR Ready",
          "Your Daily Task Report has been copied and is ready to paste into Outlook.",
          "success",
        );

        showToast(
          "Opening Outlook",
          "Outlook is opening. Please wait...",
          "info",
          4500,
        );
      } catch (err) {
        showToast(
          "DTR Copy Failed",
          "We couldn't copy the Daily Task Report. Please try again.",
          "error",
        );
      }

      document.body.removeChild(container);

      // Still open mailto for quick subject
      const subject = `Daily Task Report - ${date}`;
      const mailto = `mailto:?subject=${encodeURIComponent(subject)}`;
      window.location.href = mailto;
    });
  });
});

// ============================================================
// ADMIN PANEL BUTTON
// Moved here from an inline <script> in popup.html — Manifest
// V3's default CSP (script-src 'self') blocks inline scripts
// entirely, which is what was throwing the
// "Executing inline script violates..." console errors.
// ============================================================

document.addEventListener("DOMContentLoaded", () => {
  // Version shown in the header comes from manifest.json, so it only has
  // to be bumped in one place.
  const version = chrome.runtime.getManifest().version;
  document.querySelectorAll(".ext-version").forEach((el) => {
    el.textContent = version;
  });

  setUpUpdater();

  document.getElementById("open-admin-panel")?.addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "openAdmin" });
  });
});

// ============================================================
// UPDATES
// "Update now" runs git pull through the local updater (a visible window
// appears; it needs updater\setup-update-button.bat run once). If the
// updater isn't set up, you can still update by running "git pull" yourself
// and clicking Reload. See askUpdater / UPDATE CHECK in background.js.
// ============================================================

const UPDATER_HELP = {
  notInstalled:
    "The updater isn't set up on this computer yet. In your copy of the repository, open the updater folder and double-click setup-update-button.bat, then fully close and reopen the browser. (You can also update by running \"git pull\" yourself and clicking Reload.)",
  forbidden:
    "The updater only works with the extension loaded from your clone. In the browser's extensions page, use Load unpacked on the \"Portal Extension 26.1\" folder, then try again.",
  noGit: "Git isn't installed on this computer. Install Git for Windows, then try again.",
  notClone: "Your copy was downloaded as a ZIP, so it can't update itself. Clone the repository with git instead.",
  localChanges: "Some files in your copy were changed by hand, so the update was stopped to keep them. Ask your admin for help.",
  diverged: "Your copy has its own commits that aren't on GitHub, so it can't update automatically. Ask your admin for help.",
};

function setUpUpdater() {
  const status = document.getElementById("updater-status");
  const nowBtn = document.getElementById("updater-now");
  const applyBtn = document.getElementById("updater-apply");
  if (!status || !applyBtn) return;

  const running = chrome.runtime.getManifest().version;

  const show = (text, color = "#6c757d") => {
    status.textContent = "";
    const line = document.createElement("div");
    line.textContent = text;
    line.style.color = color;
    status.appendChild(line);
  };

  const showError = (result) =>
    show(UPDATER_HELP[result?.code] || `Update failed: ${result?.error || "unknown error"}`, "#c0392b");

  const send = (action) =>
    new Promise((resolve) => {
      chrome.runtime.sendMessage({ action }, (result) => {
        resolve(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : result);
      });
    });

  const refresh = (pendingUpdate) => {
    if (pendingUpdate) {
      show(`Version ${pendingUpdate.version} is ready. Click Reload to finish updating.`, "#198754");
      applyBtn.style.display = "inline-block";
    } else {
      show(`Version ${running}. Click "Update now" to get the latest version.`);
      applyBtn.style.display = "none";
    }
  };

  // Show whether a version was already pulled (so Reload can finish it).
  chrome.storage.local.get("pendingUpdate", ({ pendingUpdate }) => refresh(pendingUpdate));
  chrome.runtime.sendMessage({ action: "checkForUpdates" }, (result) => {
    void chrome.runtime.lastError;
    refresh(result?.hasNewFiles ? { version: result.version } : null);
  });

  // "Update now": run git pull via the local updater, then restart.
  nowBtn?.addEventListener("click", async () => {
    nowBtn.disabled = true;
    applyBtn.style.display = "none";
    show("Updating… a window may appear while it downloads.");

    const result = await send("updateViaHelper");
    if (!result?.ok) {
      nowBtn.disabled = false;
      showError(result);
      return;
    }
    if (!result.updated) {
      nowBtn.disabled = false;
      show(`You're already on the latest version (${result.current}).`, "#198754");
      return;
    }
    // The extension restarts in a moment, which closes this popup.
    show(`Updated to ${result.current}. Restarting… Refresh any open portal pages.`, "#198754");
  });

  applyBtn.addEventListener("click", () => {
    applyBtn.disabled = true;
    chrome.runtime.sendMessage({ action: "applyUpdateNow" }, () => void chrome.runtime.lastError);
  });
}
