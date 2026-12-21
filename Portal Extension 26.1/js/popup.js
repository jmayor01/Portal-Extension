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

// Task-type colours are dynamic now (see js/task-types.js + the Supabase sync
// in background.js). The picker rows are rendered from the downloaded list.
// This legacy map lets the popup migrate colours saved by older versions,
// which stored one chrome.storage key per task.
const LEGACY_COLOR_KEYS = {
  prep: "colorprep1", monitor: "colormon1", qa1: "colorq11", auth: "colorauth1",
  business: "colorbl1", access: "colorac1", input: "coloriv1", qa2: "colorq21",
  review: "colorrev1", rem1: "colorrem11", rem2: "colorrem21", work: "colorwork1",
  qw: "colorqw1", da: "colorda1", vc: "colorvc1",
};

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
    "noteCheckbox", "resetcolorConfig", "themeToggle",
    "usernameInput", "shiftInput", "fullnameInput", "emailInput",
    "locationInput", "colorCodedTaskCheckbox", "filterbyAssessment",
    "filterbyCheckbox", "blackoutCheckbox", "prioCheckbox", "testersCheckbox",
    "vmdisplayCheckbox", "darkCheckbox", "stickCheckbox", "defaultsetCheckbox",
    "scannameCheckbox", "urlCheckbox", "stickCheckbox2", "issuevalidCheckbox",
    "duplicateCheckbox", "highlightvulnCheckbox", "scrollbarv", "oosCheckbox",
    "alignCheckbox", "autoCheckbox", "reviewCheckbox", "portalCheckbox",
    "autologinCheckbox", "formauthCheckbox", "windowCheckbox",
    "agentCheckbox", "machineCheckbox",
    "disableConfig", "enableConfig",
    "message", "amsemail", "amspass", "emeaemail",
    "emeapass", "sgpemail", "sgppass", "apacemail", "apacpass", "euemail",
    "eupass",
  ];

  elements.forEach((id) => {
    if (!document.getElementById(id)) {
      console.error(`Element with id "${id}" is missing.`);
    }
  });

  // ============================================================
  // POPUP THEME (dark mode for the extension UI itself)
  // This is separate from the "Enable Dark Mode" plugin, which themes the
  // portal pages. The first time, the popup follows that plugin's setting;
  // afterwards it remembers its own choice in storage.popupDarkMode.
  // ============================================================
  (function setupPopupTheme() {
    const toggle = document.getElementById("themeToggle");
    function applyPopupTheme(dark) {
      document.body.classList.toggle("dark-mode", !!dark);
      if (!toggle) return;
      const icon = toggle.querySelector("i");
      if (icon) icon.className = dark ? "fa fa-sun-o" : "fa fa-moon-o";
      toggle.setAttribute("aria-pressed", dark ? "true" : "false");
      const label = dark ? "Switch to light mode" : "Switch to dark mode";
      toggle.title = label;
      toggle.setAttribute("aria-label", label);
    }
    chrome.storage.local.get(["popupDarkMode", "darkCheckboxEnabled"], (data) => {
      const dark =
        typeof data.popupDarkMode === "boolean"
          ? data.popupDarkMode
          : !!data.darkCheckboxEnabled;
      applyPopupTheme(dark);
    });
    if (toggle) {
      toggle.addEventListener("click", () => {
        const dark = !document.body.classList.contains("dark-mode");
        applyPopupTheme(dark);
        chrome.storage.local.set({ popupDarkMode: dark });
      });
    }
  })();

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

  // Wire up two-way colour/HEX sync for one rendered row.
  // (syncColorAndHex is defined just above.)

  // ============================================================
  // DYNAMIC TASK-COLOUR PICKER
  // The task list and default colours come from Supabase (synced by
  // background.js into chrome.storage.local.taskTypesList), with the bundled
  // js/task-types.js list as the offline fallback. Each user's own colour
  // choices are saved locally in chrome.storage.local.taskColorOverrides and
  // never touch the shared list. Admins add/edit task types in the Admin Panel.
  // ============================================================

  const colorInputId = (key) => `color_${key}`;
  const hexInputId = (key) => `colorhex_${key}`;

  let TASK_TYPES = [];
  let taskColorOverrides = {};

  function getTaskTypesList() {
    return new Promise((resolve) => {
      chrome.storage.local.get(["taskTypesList"], (data) => {
        const list =
          Array.isArray(data.taskTypesList) && data.taskTypesList.length
            ? data.taskTypesList
            : typeof DEFAULT_TASK_TYPES !== "undefined"
              ? DEFAULT_TASK_TYPES
              : [];
        resolve(
          list
            .filter((x) => x && x.key && x.active !== false)
            .slice()
            .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
        );
      });
    });
  }

  function effectiveColor(task) {
    return taskColorOverrides[task.key] || task.default_color || "#cccccc";
  }

  // Load this user's saved colours, migrating once from the old per-task
  // storage keys used by versions before the picker became dynamic.
  function loadTaskColorOverrides(taskTypes) {
    return new Promise((resolve) => {
      const legacyKeys = Object.values(LEGACY_COLOR_KEYS);
      chrome.storage.local.get(["taskColorOverrides", ...legacyKeys], (data) => {
        if (data.taskColorOverrides && typeof data.taskColorOverrides === "object") {
          resolve({ ...data.taskColorOverrides });
          return;
        }
        const defaults = {};
        taskTypes.forEach((x) => (defaults[x.key] = (x.default_color || "").toLowerCase()));
        const migrated = {};
        Object.entries(LEGACY_COLOR_KEYS).forEach(([key, legacyKey]) => {
          const v = data[legacyKey];
          if (
            typeof v === "string" &&
            /^#[0-9a-fA-F]{6}$/.test(v) &&
            v.toLowerCase() !== defaults[key]
          ) {
            migrated[key] = v;
          }
        });
        chrome.storage.local.set({ taskColorOverrides: migrated });
        resolve(migrated);
      });
    });
  }

  function renderColorPicker() {
    const container = document.getElementById("colorPickerRows");
    if (!container) return;
    container.textContent = "";

    if (!TASK_TYPES.length) {
      const empty = document.createElement("div");
      empty.className = "color-picker-empty";
      empty.textContent =
        "No task types yet. An admin can add them in the Admin Panel.";
      container.appendChild(empty);
      return;
    }

    TASK_TYPES.forEach((task) => {
      const color = effectiveColor(task);

      const row = document.createElement("div");
      row.className = "picker-row";

      const nameWrap = document.createElement("div");
      nameWrap.className = "picker-task-name";
      const iconWrap = document.createElement("div");
      iconWrap.className = "picker-task-icon";
      const icon = document.createElement("i");
      icon.className = `fa ${task.icon || "fa-tag"}`;
      iconWrap.appendChild(icon);
      const nameSpan = document.createElement("span");
      nameSpan.textContent = task.label || task.key;
      nameWrap.appendChild(iconWrap);
      nameWrap.appendChild(nameSpan);

      const group = document.createElement("div");
      group.className = "input-group";

      const colorInput = document.createElement("input");
      colorInput.type = "color";
      colorInput.id = colorInputId(task.key);
      colorInput.value = color;

      const hexInput = document.createElement("input");
      hexInput.type = "text";
      hexInput.id = hexInputId(task.key);
      hexInput.minLength = 7;
      hexInput.value = color.toUpperCase();

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "picker-reset";
      resetBtn.title = "Reset to default colour";
      resetBtn.dataset.key = task.key;
      const resetIcon = document.createElement("i");
      resetIcon.className = "fa fa-refresh";
      resetBtn.appendChild(resetIcon);

      group.appendChild(colorInput);
      group.appendChild(hexInput);
      group.appendChild(resetBtn);
      row.appendChild(nameWrap);
      row.appendChild(group);
      container.appendChild(row);

      syncColorAndHex(colorInput.id, hexInput.id);
    });
  }

  async function setupColorPicker() {
    TASK_TYPES = await getTaskTypesList();
    taskColorOverrides = await loadTaskColorOverrides(TASK_TYPES);
    renderColorPicker();
  }

  // Collect the colours currently shown, keeping only those changed away from
  // the task default (so unchanged tasks keep tracking the admin default).
  function collectColorOverrides() {
    const overrides = {};
    TASK_TYPES.forEach((task) => {
      const input = document.getElementById(colorInputId(task.key));
      if (!input || !input.value) return;
      const def = (task.default_color || "").toLowerCase();
      if (input.value.toLowerCase() !== def) overrides[task.key] = input.value;
    });
    return overrides;
  }

  // ✅ Gate the popup's real functionality behind LicenseGuard (auth.js),
  // not just the raw "licenseActivated" flag — this re-validates the
  // current machine fingerprint against the live allowlist every time
  // the popup opens, so a fingerprint removed by an admin loses access
  // immediately instead of the popup trusting a stale local flag.
  LicenseGuard.isLicensed().then((licensed) => {
    if (licensed) {
      showMainContent();
      showSiteAccessNotice();
    } else {
      chrome.runtime.openOptionsPage();
    }
  });

  // Header subtitle: the first line of the report header an admin set
  // (Admin Panel, Settings), e.g. the team name. Hidden when there is none.
  chrome.storage.local.get(["reportHeader"], ({ reportHeader }) => {
    const subtitle = document.getElementById("popupSubtitle");
    const first = String(reportHeader || "").split(/\r?\n/).map((l) => l.trim()).find(Boolean);
    if (subtitle && first) {
      subtitle.textContent = first;
      subtitle.hidden = false;
    }
  });

  // Portal sites come from the server (portal-sites.js). When an admin adds
  // one, or the user has not allowed them yet, ask here: Chrome only shows
  // its permission prompt after a click.
  async function showSiteAccessNotice() {
    const notice = document.getElementById("siteAccessNotice");
    const text = document.getElementById("siteAccessText");
    const button = document.getElementById("siteAccessBtn");
    if (!notice || !button) return;

    const sites = await PortalSites.ready;
    const missing = [];
    for (const site of sites) {
      const has = await chrome.permissions.contains({ origins: [PortalSites.matchPattern(site.origin)] });
      if (!has) missing.push(site);
    }
    if (!missing.length) {
      notice.hidden = true;
      return;
    }

    text.textContent = `The extension needs your permission to run on ${missing.length === sites.length ? "the portal" : `${missing.length} new portal site${missing.length === 1 ? "" : "s"}`}.`;
    notice.hidden = false;
    button.onclick = () => {
      chrome.permissions.request(
        { origins: missing.map((s) => PortalSites.matchPattern(s.origin)) },
        (granted) => {
          if (chrome.runtime.lastError || !granted) return;
          chrome.runtime.sendMessage({ action: "refreshPortalScripts" }, () => void chrome.runtime.lastError);
          notice.hidden = true;
          showToast("Access allowed", "Reload any portal tabs that are already open.", "success");
        },
      );
    };
  }

  function showMainContent() {
    setupColorPicker();
    const storageKeys = [
      "fonstylepage",
      "username", "shift", "location", "email", "fullname",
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
      // Match the saved stack to an option even if its quoting differs; a
      // font no longer offered (e.g. Mac-only ones) shows as the default.
      var fontSelEl = document.getElementById("fontSelector");
      var fontKey = function (v) {
        return String(v || "").toLowerCase().replace(/["'\s]/g, "");
      };
      var savedKey = fontKey(data.fonstylepage || DEFAULT_FONT_STACK);
      var fontMatch = Array.prototype.find.call(fontSelEl.options, function (o) {
        return fontKey(o.value) === savedKey;
      });
      fontSelEl.value = fontMatch ? fontMatch.value : fontSelEl.options[0].value;

      // Task colours are rendered dynamically — see setupColorPicker().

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

    // --- Font preview (previously wired inside the Settings disclosure) ---
    (function wireFontPreview() {
      var fontSel = document.getElementById("fontSelector");
      var preview = document.getElementById("textPreview");
      if (fontSel && preview) {
        var applyFont = function () {
          preview.style.fontFamily = fontSel.value;
        };
        fontSel.addEventListener("change", applyFont);
        applyFont();
      }
    })();

    // --- Section tabs (Tasks / Settings / Features / User) ---
    // The nav bar acts as a real tab strip: clicking a tab shows only
    // that section and hides the others (no scrolling between them).
    (function setupSectionTabs() {
      var nav = document.getElementById("sectionNav");
      if (!nav) return;
      var chips = Array.prototype.slice.call(
        nav.querySelectorAll(".nav-chip")
      );
      var panels = Array.prototype.slice.call(
        document.querySelectorAll(".tab-panel")
      );

      function activate(name) {
        chips.forEach(function (c) {
          var on = c.getAttribute("data-panel") === name;
          c.classList.toggle("is-active", on);
          c.setAttribute("aria-selected", on ? "true" : "false");
        });
        panels.forEach(function (panel) {
          panel.classList.toggle(
            "is-active",
            panel.getAttribute("data-panel") === name
          );
        });
        // Start each section at the top when it opens.
        if (window.scrollTo) window.scrollTo(0, 0);
      }

      chips.forEach(function (chip) {
        chip.addEventListener("click", function () {
          activate(chip.getAttribute("data-panel"));
        });
      });

      // Open the first tab (Tasks) by default.
      var first = chips[0] ? chips[0].getAttribute("data-panel") : "tasks";
      activate(first);
    })();

    // --- Portal credentials ---
    // Saved through the background worker, which encrypts the passwords.
    function saveCredentials(values, toastOptions, quiet) {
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
        if (quiet) {
          showSaveCue();
        } else {
          showToast(toastOptions.title, toastOptions.message, toastOptions.type || "success");
        }
      });
    }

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

    // ============================================================
    // COLOR PICKER RESET HANDLERS
    // ============================================================

    // --- Individual swatch reset (revert that row to its default colour) ---
    document.addEventListener("click", (event) => {
      const resetButton = event.target.closest(".picker-reset");
      if (!resetButton) return;

      const key = resetButton.dataset.key;
      const task = TASK_TYPES.find((x) => x.key === key);
      if (!task) return;

      event.preventDefault();
      event.stopPropagation();

      const defaultColor = task.default_color || "#cccccc";
      const colorInput = document.getElementById(colorInputId(key));
      const hexInput = document.getElementById(hexInputId(key));

      if (colorInput) {
        colorInput.value = defaultColor;
        colorInput.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (hexInput) hexInput.value = defaultColor.toUpperCase();
    });

    // --- Reset all swatches ---
    const resetColorButton = document.getElementById("resetcolorConfig");

    if (resetColorButton) {
      resetColorButton.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();

        TASK_TYPES.forEach((task) => {
          const defaultColor = task.default_color || "#cccccc";
          const colorInput = document.getElementById(colorInputId(task.key));
          const hexInput = document.getElementById(hexInputId(task.key));
          if (colorInput) colorInput.value = defaultColor;
          if (hexInput) hexInput.value = defaultColor.toUpperCase();
        });

        // Clear this user's colour choices so every task follows the
        // admin-managed default again.
        taskColorOverrides = {};
        updateStorage(
          { taskColorOverrides: {} },
          { title: "Colors Reset", message: "Task colors reset to defaults." },
        );
      });
    }

    // ============================================================
    // AUTO-SAVE
    // Settings persist on change (toggles/colours/font) or on blur
    // (text fields), so there are no Save buttons. A subtle "Saved"
    // cue replaces the toasts, and portal reloads are coalesced.
    // ============================================================

    var _saveCueEl = document.getElementById("saveCue");
    var _saveCueTimer = null;
    function showSaveCue() {
      if (!_saveCueEl) return;
      _saveCueEl.classList.add("is-visible");
      if (_saveCueTimer) clearTimeout(_saveCueTimer);
      _saveCueTimer = setTimeout(function () {
        _saveCueEl.classList.remove("is-visible");
      }, 1400);
    }

    var _reloadTimer = null;
    function schedulePortalReload() {
      if (_reloadTimer) clearTimeout(_reloadTimer);
      _reloadTimer = setTimeout(function () {
        chrome.runtime.sendMessage({ command: "reloadPage" });
      }, 1200);
    }

    function autoPersist(values, opts) {
      chrome.storage.local.set(values, function () {
        if (chrome.runtime.lastError) {
          console.error("Auto-save failed:", chrome.runtime.lastError);
          showToast(
            "Unable to Save Settings",
            "We couldn't save your change. Please try again.",
            "error",
          );
          return;
        }
        showSaveCue();
        if (opts && opts.reload) schedulePortalReload();
      });
    }

    function autoDebounce(fn, wait) {
      var t = null;
      return function () {
        var args = arguments;
        var ctx = this;
        if (t) clearTimeout(t);
        t = setTimeout(function () {
          fn.apply(ctx, args);
        }, wait);
      };
    }

    // Plugin feature toggles -> save + apply immediately on change.
    CHECKBOX_FIELDS.forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (!el) return;
      el.addEventListener("change", function () {
        var v = {};
        v[pair[1]] = el.checked;
        autoPersist(v, { reload: true });
      });
    });

    // Font style -> save on change.
    (function () {
      var fontSel = document.getElementById("fontSelector");
      if (!fontSel) return;
      fontSel.addEventListener("change", function () {
        autoPersist({ fonstylepage: fontSel.value }, { reload: true });
      });
    })();

    // Task colours -> save shortly after a swatch/hex change (incl. per-row reset).
    (function () {
      var rows = document.getElementById("colorPickerRows");
      if (!rows) return;
      var saveColors = autoDebounce(function () {
        taskColorOverrides = collectColorOverrides();
        autoPersist({ taskColorOverrides: taskColorOverrides }, { reload: true });
      }, 400);
      rows.addEventListener("input", saveColors);
      rows.addEventListener("change", saveColors);
    })();

    // User details -> save when you click away from a field.
    (function () {
      var map = [
        ["usernameInput", "username"],
        ["shiftInput", "shift"],
        ["fullnameInput", "fullname"],
        ["emailInput", "email"],
        ["locationInput", "location"],
      ];
      map.forEach(function (pair) {
        var el = document.getElementById(pair[0]);
        if (!el) return;
        el.addEventListener("blur", function () {
          var v = {};
          v[pair[1]] = el.value;
          autoPersist(v, { reload: true });
        });
      });
    })();

    // Portal credentials -> save (encrypted) when you click away from a field.
    (function () {
      function saveAllCreds() {
        var vals = {};
        CREDENTIAL_FIELDS.forEach(function (id) {
          var el = document.getElementById(id);
          vals[id] = el ? el.value : "";
        });
        saveCredentials(vals, null, true);
      }
      CREDENTIAL_FIELDS.forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        el.addEventListener("blur", saveAllCreds);
      });
    })();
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

    chrome.storage.local.get(["fullname", "email", "reportHeader"], (result) => {
      const name = result.fullname || "*Your name here*";
      // The lines under "Daily Task Report" are set by an admin (Admin Panel,
      // Settings) and arrive with the license check.
      const escapeText = (t) =>
        String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
      const headerLines = String(result.reportHeader || "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => `<br>\n    ${escapeText(line)}`)
        .join("");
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
    <p>Daily Task Report${headerLines}</p>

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
  noGit: "Git couldn't be found on this computer. Click \"Install Git\" to install it for your account (no admin rights needed), or install Git for Windows or GitHub Desktop yourself.",
  gitDownloadFailed: "Git couldn't be downloaded. Check your internet connection and try again.",
  gitUntrusted: "The Git download didn't pass its safety check, so it wasn't installed. Try again later, or install Git for Windows yourself.",
  gitInstallFailed: "Git couldn't be installed. Install Git for Windows or GitHub Desktop yourself, then try again.",
  badCommand: "The updater on this computer is older than this button. Update the project once by hand (git pull, or Pull in GitHub Desktop), then try again.",
  notClone: "Your copy was downloaded as a ZIP, so it can't update itself. Clone the repository with git instead.",
  localChanges: "Some files in your copy were changed by hand, so the update was stopped to keep them. Ask your admin for help.",
  diverged: "Your copy has its own commits that aren't on GitHub, so it can't update automatically. Ask your admin for help.",
};

function setUpUpdater() {
  const status = document.getElementById("updater-status");
  const nowBtn = document.getElementById("updater-now");
  const applyBtn = document.getElementById("updater-apply");
  const gitBtn = document.getElementById("updater-install-git");
  if (!status || !applyBtn) return;

  const running = chrome.runtime.getManifest().version;

  const show = (text, color = "#6c757d", notes = "") => {
    status.textContent = "";
    const line = document.createElement("div");
    line.textContent = text;
    line.style.color = color;
    status.appendChild(line);
    if (notes) {
      const extra = document.createElement("div");
      extra.className = "updater-notes";
      extra.textContent = notes;
      status.appendChild(extra);
    }
  };

  // Newer version published by an admin (background: checkLatestRelease).
  const aboutChip = document.querySelector('.nav-chip[data-panel="about"]');
  let available = null;
  const isNewer = (v) => {
    const a = String(v || "").split(".").map(Number);
    const b = running.split(".").map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const d = (a[i] || 0) - (b[i] || 0);
      if (d) return d > 0;
    }
    return false;
  };
  const setAvailable = (update) => {
    available = update && isNewer(update.version) ? update : null;
    aboutChip?.classList.toggle("has-update", Boolean(available));
    if (aboutChip) aboutChip.title = available ? `Version ${available.version} is available` : "";
  };

  const showError = (result) => {
    show(UPDATER_HELP[result?.code] || `Update failed: ${result?.error || "unknown error"}`, "#c0392b");
    if (gitBtn) gitBtn.style.display = result?.code === "noGit" ? "inline-flex" : "none";
  };

  const send = (action) =>
    new Promise((resolve) => {
      chrome.runtime.sendMessage({ action }, (result) => {
        resolve(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : result);
      });
    });

  // While an "Install Git" message is shown, the version line doesn't replace it.
  let gitMessageShown = false;
  const refresh = (pendingUpdate) => {
    if (gitMessageShown && !pendingUpdate) {
      applyBtn.style.display = "none";
      return;
    }
    if (pendingUpdate) {
      show(`Version ${pendingUpdate.version} is ready. Click Reload to finish updating.`, "#198754");
      applyBtn.style.display = "inline-block";
    } else if (available) {
      show(
        `Version ${available.version} is available (you have ${running}). Click "Update now" to install it.`,
        "#b26a00",
        available.notes,
      );
      applyBtn.style.display = "none";
    } else {
      show(`Version ${running}. Click "Update now" to get the latest version.`);
      applyBtn.style.display = "none";
    }
  };

  // Show whether a version was already pulled (so Reload can finish it).
  let pending = null;
  chrome.storage.local.get(["pendingUpdate", "availableUpdate", "openAboutTab"], (stored) => {
    pending = stored.pendingUpdate || null;
    setAvailable(stored.availableUpdate);
    refresh(pending);
    // Opened from the "new version" notification: go straight to About.
    if (stored.openAboutTab && Date.now() - stored.openAboutTab < 60 * 1000) {
      chrome.storage.local.remove("openAboutTab");
      // The tabs are wired after the saved settings load; try until it shows.
      const panel = document.getElementById("panel-about");
      let tries = 0;
      const openAbout = () => {
        if (!aboutChip || !panel || panel.classList.contains("is-active") || ++tries > 20) return;
        aboutChip.click();
        setTimeout(openAbout, 100);
      };
      openAbout();
    }
  });
  chrome.runtime.sendMessage({ action: "checkForUpdates" }, (result) => {
    void chrome.runtime.lastError;
    pending = result?.hasNewFiles ? { version: result.version } : null;
    refresh(pending);
  });
  chrome.runtime.sendMessage({ action: "checkLatestRelease" }, (result) => {
    void chrome.runtime.lastError;
    if (!result?.ok) return;
    setAvailable(result.availableUpdate);
    refresh(pending);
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

  // "Install Git": Portable Git into the user's folder (no admin), then the
  // user clicks Update now again.
  const installing = () => {
    gitMessageShown = true;
    gitBtn.disabled = true;
    nowBtn && (nowBtn.disabled = true);
    show("Installing Git… this can take a minute or two. You can close this popup; it keeps going.");
  };
  const installed = (result) => {
    gitMessageShown = true;
    gitBtn.disabled = false;
    nowBtn && (nowBtn.disabled = false);
    if (result?.ok) {
      gitBtn.style.display = "none";
      show(`${result.version || "Git"} is ready. Click "Update now".`, "#198754");
    } else {
      showError(result);
      if (result?.code !== "noGit") gitBtn.style.display = "inline-flex";
    }
  };
  gitBtn?.addEventListener("click", async () => {
    installing();
    installed(await send("installGitViaHelper"));
  });
  // Show an install that is still running, or one that just finished.
  chrome.storage.local.get("gitInstall", ({ gitInstall }) => {
    if (!gitBtn || !gitInstall || Date.now() - gitInstall.at > 10 * 60 * 1000) return;
    gitBtn.style.display = "inline-flex";
    if (gitInstall.state === "running") installing();
    else installed(gitInstall.result);
  });

  applyBtn.addEventListener("click", () => {
    applyBtn.disabled = true;
    chrome.runtime.sendMessage({ action: "applyUpdateNow" }, () => void chrome.runtime.lastError);
  });
}
