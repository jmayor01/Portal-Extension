// ============================================================================
// "Update now" page (opened from the popup)
// Opens a portal-extension-update:// link, which Windows hands to the
// updater registered by updater\setup-auto-update.bat. That runs git pull
// and writes update-status.json; this page waits for the new status, then
// asks the background to reload the extension onto the new files (which
// also closes this page).
// ============================================================================

const UPDATER_LINK = "portal-extension-update://run";
const WAIT_MS = 90 * 1000;
const POLL_MS = 2000;

const stepEl = document.getElementById("step");
const hintEl = document.getElementById("hint");
const retryBtn = document.getElementById("retry");
const closeBtn = document.getElementById("close");

function show(text, className = "") {
  stepEl.textContent = text;
  stepEl.className = className;
}

function finish(text, className) {
  show(text, className);
  hintEl.hidden = true;
  closeBtn.hidden = false;
}

function checkFiles() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action: "checkForUpdates" }, (result) => {
      void chrome.runtime.lastError;
      resolve(result || {});
    });
  });
}

let pollTimer = null;

function startUpdate() {
  clearInterval(pollTimer);
  retryBtn.hidden = true;
  closeBtn.hidden = true;
  hintEl.hidden = false;
  show("Starting the updater…");

  // A couple of seconds of slack, in case the clocks used differ slightly.
  const requestedAt = Date.now() - 2000;
  const startedAt = Date.now();

  // Navigating to the link doesn't leave this page: the browser hands it to
  // Windows (after asking the first time).
  window.location.href = UPDATER_LINK;

  pollTimer = setInterval(async () => {
    const result = await checkFiles();
    const status = result.status;
    const ran = status?.lastRun && new Date(status.lastRun).getTime() >= requestedAt;

    if (ran) {
      clearInterval(pollTimer);
      if (result.hasNewFiles) {
        show(`Installing version ${result.version}…`, "ok");
        hintEl.hidden = true;
        // Reloads the extension, which closes this page.
        chrome.runtime.sendMessage({ action: "applyUpdateNow" }, () => void chrome.runtime.lastError);
      } else if (status.result === "upToDate") {
        finish(`You already have the latest version (${chrome.runtime.getManifest().version}).`, "ok");
      } else {
        finish(`The update didn't work: ${status.message || status.result}`, "error");
        retryBtn.hidden = false;
      }
      return;
    }

    if (Date.now() - startedAt > 5000) {
      show("Downloading the update…");
    }

    if (Date.now() - startedAt > WAIT_MS) {
      clearInterval(pollTimer);
      finish(
        "The updater didn't start. If you haven't yet, run updater\\setup-auto-update.bat once " +
          "(run it again if you set it up before the Update now button existed), then try again. " +
          "If the browser asked to open Portal Extension Updater, choose Open.",
        "error",
      );
      retryBtn.hidden = false;
    }
  }, POLL_MS);
}

retryBtn.addEventListener("click", startUpdate);
closeBtn.addEventListener("click", () => window.close());

startUpdate();
