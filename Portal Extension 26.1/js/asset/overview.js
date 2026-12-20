// ============================================================
// COPY TABLE DETAILS FOR AUTHENTICATION
// Makes Username/Password table cells click-to-copy on the
// Overview page, and adds a combined "copy both" column.
//
// FLAGGED: the width-reset on the first <table> on the page
// (right below) is unrelated to credential-copying — it's
// bundled into this function rather than being its own thing.
// Not necessarily wrong, just worth knowing it's here.
// ============================================================

// START COPY TABLE DETAILS FOR AUTHENTICATION
function copycreds() {
  chrome.storage.local.get(["formauthCheckboxEnabled"], (data) => {
    if (data.formauthCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Overview.*/;

      if (urlPattern.test(currentUrl)) {
        const allowedHeaderSets = [
          ["Username", "Password", "Role"],
          ["Username", "Password"],
        ];

        const firstTable = document.getElementsByTagName("table")[0];
        if (firstTable && firstTable.style.width === "auto") {
          firstTable.style.removeProperty("width");
        }

        const validTables = Array.from(
          document.querySelectorAll("table"),
        ).filter((table) => {
          if (table.closest(".table-responsive")) return false;

          const thTexts = Array.from(table.querySelectorAll("th")).map((th) =>
            th.innerText.trim(),
          );

          return allowedHeaderSets.some((headerSet) =>
            headerSet.every((header) => thTexts.includes(header)),
          );
        });

        if (!validTables.length) return;

        validTables.forEach((table) => {
          const headers = Array.from(table.querySelectorAll("th")).map((th) =>
            th.innerText.trim(),
          );

          const usernameIndex = headers.indexOf("Username");
          const passwordIndex = headers.indexOf("Password");

          if (usernameIndex === -1 || passwordIndex === -1) return;

          const theadRow = table.querySelector("thead tr");

          // Add last header column only once
          if (theadRow && !theadRow.querySelector(".copy-both-header")) {
            const copyHeader = document.createElement("th");
            copyHeader.className = "copy-both-header";
            copyHeader.innerText = "Copy";
            theadRow.appendChild(copyHeader);
          }

          const rows = Array.from(table.querySelectorAll("tbody tr"));

          rows.forEach((tr) => {
            const tds = Array.from(tr.querySelectorAll("td"));
            if (!tds.length) return;

            const usernameTD = tds[usernameIndex];
            const passwordTD = tds[passwordIndex];

            const username = usernameTD?.innerText.trim();
            const password = passwordTD?.innerText.trim();

            [usernameIndex, passwordIndex].forEach((index) => {
              const td = tds[index];
              if (!td) return;

              const textToCopy = td.innerText.trim();
              if (!textToCopy || td.dataset.copyBound) return;

              td.dataset.copyBound = "true";
              td.style.cursor = "pointer";
              td.style.userSelect = "none";

              td.title =
                index === usernameIndex ? "Copy Username" : "Copy Password";

              td.addEventListener("mouseenter", () => {
                td.style.color = "#1668C1";
              });

              td.addEventListener("mouseleave", () => {
                td.style.color = "";
              });

              td.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();

                navigator.clipboard
                  .writeText(textToCopy)
                  .then(() => {
                    showAgentToast(
                      `${td.title.replace("Copy ", "")} copied to clipboard.`,
                      "success",
                    );
                  })
                  .catch((err) => {
                    console.error("Failed to copy text: ", err);
                    showAgentToast(
                      "Failed to copy. Please try again.",
                      "error",
                    );
                  });
              });
            });

            // Add last column for Username + Password copy
            if (!tr.querySelector(".copy-both-cell") && username && password) {
              const copyTd = document.createElement("td");
              copyTd.className = "copy-both-cell";
              copyTd.title = "Copy Username and Password";
              copyTd.style.cursor = "pointer";
              copyTd.style.userSelect = "none";
              copyTd.style.textAlign = "center";

              const copyIcon = document.createElement("i");
              copyIcon.className = "fa fa-copy";

              copyTd.addEventListener("mouseenter", () => {
                copyIcon.style.color = "#1668C1";
              });

              copyTd.addEventListener("mouseleave", () => {
                copyIcon.style.color = "";
              });

              copyTd.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();

                navigator.clipboard
                  .writeText(`${username}\t${password}`)
                  .then(() => {
                    showAgentToast(
                      "Username and password copied to clipboard.",
                      "success",
                    );
                  })
                  .catch((err) => {
                    console.error("Failed to copy Username and Password:", err);
                    showAgentToast(
                      "Failed to copy. Please try again.",
                      "error",
                    );
                  });
              });

              copyTd.appendChild(copyIcon);
              tr.appendChild(copyTd);
            }
          });
        });
      }
    }
  });
}

// END
// ============================================================
// DISPLAY ADDITIONAL NOTES WITH PROPER SPACING
// Reformats the "Additional Authentication Instructions" /
// similar note fields on the Overview page so multi-line
// content keeps its original line breaks.
// ============================================================

//START note check box Button
function noteCheckbox() {
  chrome.storage.local.get(["noteCheckboxEnabled"], (data) => {
    if (data.noteCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/Dynamic\/Overview.*/;

      if (urlPattern.test(currentUrl)) {
        try {
          //
          [...document.querySelectorAll("dt")]
            .filter((dt) => dt.textContent.includes("Additional"))
            .forEach((dt) => {
              const span = dt.nextElementSibling?.querySelector("span");

              // Only process if the span exists, is not empty, and does NOT contain "(not required)"
              if (
                span &&
                span.textContent.trim() &&
                !span.textContent.includes("(not required)")
              ) {
                // Remove leading/trailing whitespace and compress multiple newlines into one
                span.textContent = span.textContent
                  .trim()
                  .replace(/\n\s*\n+/g, "\n");

                // Apply inline styles
                Object.assign(span.style, {
                  display: "block",
                  whiteSpace: "pre-wrap",
                });

                // Add class to <dd> if exists
                const dd = dt.nextElementSibling;
                if (dd && dd.tagName.toLowerCase() === "dd") {
                  dd.classList.add("note-text");
                }
              }
            });
          //
        } catch (error) {
          // FIXED: this previously logged "...machineCheckbox
          // function..." — copy-pasted from a different function.
          // Log text only; no functional change.
          console.error("Error processing noteCheckbox function:", error);
        }
      }
    }
  });
}
//END note check box Button

// ============================================================
// SCANNER ASSIGNMENT BUTTON
// Adds a shortcut to the Scanner Farm (either to claim a
// machine when Unassigned, or to view/copy the assigned one).
//
// FLAGGED: `document.querySelector("#scan-overview > ...a")`
// below is used directly with no null check before reading
// `.innerText` — if that selector doesn't match, this throws.
// Normally that would be caught below, but the catch block's
// console.error is commented out, so a failure here currently
// produces zero console output — a genuinely silent failure.
// Left exactly as originally written; flagging only.
// ============================================================

//START Scanner Assignment Button
function machineCheckbox() {
  chrome.storage.local.get(["machineCheckboxEnabled"], (data) => {
    if (data.machineCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/Dynamic\/Overview.*/;

      if (urlPattern.test(currentUrl)) {
        try {
          // Get portal base URL
          const portal = window.location.origin;

          // Find the status element
          const statusElement =
            document.getElementsByTagName("dt")[8]?.nextElementSibling;
          if (!statusElement) {
            console.warn("Status element not found.");
            return;
          }

          // Get the status text
          const status = statusElement.innerText.trim();
          let btn = document.createElement("a");
          let btn1 = document.createElement("a");

          // Create button based on status
          if (status === "Unassigned") {
            btn.setAttribute(
              "href",
              `${portal}/Dynamic/ScannerFarm?sg=6&dyss=1`,
            );
            btn.setAttribute(
              "title",
              "Dynamic Scanner Farm (Claiming Machine)",
            );
            btn.innerHTML = '&nbsp;&nbsp;<i class="fa fa-search"></i>';
            statusElement.appendChild(btn);
          } else {
            const btnposition = document.getElementsByTagName("dt")[8];
            let vmname = document.querySelector(
              "#scan-overview > div.col-md-12.content-container > div > div:nth-child(2) > dl > a",
            ).innerText;
            let vmurl = `${portal}/Dynamic/ScannerFarm?srch=${encodeURIComponent(
              vmname,
            )}`;

            btn.setAttribute(
              "href",
              `${portal}/Dynamic/ScannerFarm?srch=${encodeURIComponent(vmname)}`,
            );
            btn.setAttribute("title", "Dynamic Scanner Farm");
            btn.innerHTML = '&nbsp;<i class="ff ff-fw ff ff-vm"></i>';

            let ScannerVMcall = new XMLHttpRequest();

            ScannerVMcall.open("GET", vmurl, true);
            ScannerVMcall.send();

            function ScannerVm() {
              if (this.readyState == 4 && this.status == 200) {
                // Parse HTML Content
                const parser = new DOMParser();

                const htmlDoc1 = parser.parseFromString(
                  ScannerVMcall.responseText,
                  "text/html",
                );
                const scannerDetails =
                  htmlDoc1.getElementsByClassName("scanner-details");

                let vm = "";
                if (
                  scannerDetails.length > 0 &&
                  scannerDetails[0].children[1]
                ) {
                  vm = scannerDetails[0].children[1].innerText.replace(
                    /\s+/g,
                    "",
                  );
                } else {
                  //console.error("VM element not found.");
                }

                console.log(vm);
                btn1.setAttribute("id", `copyscanner`);
                btn1.setAttribute("href", `#`);
                btn1.setAttribute("title", "Copy Scanner Assignment");
                btn1.innerHTML = '&nbsp;<i class="fa fa-clipboard"></i>';
                btnposition.appendChild(btn);
                btnposition.appendChild(btn1);
                document.getElementById("copyscanner").onclick = () => {
                  copyToClipboard(vmname + " - " + vm);
                  showAgentToast(
                    "Scanner assignment copied to clipboard.",
                    "success",
                  );
                };
              }
            }
            ScannerVMcall.onreadystatechange = ScannerVm;
          }

          // Append the button to the status element
        } catch (error) {
          //console.error("Error processing machineCheckbox function:", error);
        }
      }
    }
  });
}
function defaultsetCheckbox() {
  chrome.storage.local.get(["defaultsetCheckboxEnabled"], function (data) {
    if (!data.defaultsetCheckboxEnabled) return;

    var currentUrl = window.location.href;

    var urlPattern =
      /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Overview.*/;

    if (!urlPattern.test(currentUrl)) return;

    // Setting name -> expected default value. The list is edited by admins in
    // the Admin Panel (Default Settings tab) and synced by background.js into
    // chrome.storage.local (defaultSettingsList); the bundled
    // DEFAULT_SCAN_SETTINGS (js/default-settings.js) is the fallback.
    var rules = {};

    function buildRules(list) {
      var next = {};
      (Array.isArray(list) ? list : []).forEach(function (row) {
        if (!row || row.active === false || typeof row.label !== "string") return;
        var label = normalize(row.label);
        if (label) next[label] = row.expected == null ? "" : String(row.expected);
      });
      return next;
    }

    function loadRules(done) {
      chrome.storage.local.get(["defaultSettingsList"], function (stored) {
        var list =
          Array.isArray(stored.defaultSettingsList) && stored.defaultSettingsList.length
            ? stored.defaultSettingsList
            : typeof DEFAULT_SCAN_SETTINGS !== "undefined"
              ? DEFAULT_SCAN_SETTINGS
              : [];
        rules = buildRules(list);
        if (done) done();
      });
    }

    function normalize(text) {
      return String(text || "")
        .replace(/\u00a0/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    function checkSettings() {
      var dts = document.getElementsByTagName("dt");

      for (var i = 0; i < dts.length; i++) {
        var dt = dts[i];
        var dtText = normalize(dt.textContent);

        if (!Object.prototype.hasOwnProperty.call(rules, dtText)) {
          // No longer checked (removed or turned off by an admin): clear an
          // earlier highlight.
          if (dt.dataset.peDefaultCheck) {
            dt.style.color = "";
            dt.style.fontWeight = "";
            delete dt.dataset.peDefaultCheck;
          }
          continue;
        }

        var dd = dt.nextElementSibling;

        if (!dd || dd.tagName.toLowerCase() !== "dd") {
          continue;
        }

        var valueElement = dd.querySelector("span") || dd;

        var actualValue = normalize(valueElement.textContent);
        var expectedValue = normalize(rules[dtText]);

        // Reset
        dt.style.color = "";
        dt.style.fontWeight = "";
        dt.dataset.peDefaultCheck = "1";

        // Highlight mismatch
        if (actualValue !== expectedValue) {
          dt.style.color = "red";
          dt.style.fontWeight = "bold";
          dt.title = `Default: ${expectedValue || "(empty)"}`;
        } else {
          dt.removeAttribute("title");
        }
      }
    }

    // Initial check, once the list is loaded
    loadRules(checkSettings);

    // An admin's change arrives within minutes: apply it without a reload.
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === "local" && changes.defaultSettingsList) loadRules(checkSettings);
    });

    // Re-check whenever Fortify modifies the page
    var observer = new MutationObserver(function () {
      checkSettings();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  });
}

//END Highlight all not default settings.

// ============================================================
// DYNAMIC SITE URL BUTTON
// Adds copy-URL / copy-domain / generate-regex buttons next to
// the "Dynamic Site URL" field.
//
// FLAGGED: `buttons` (the three <a> elements) is built once
// and then moved — not cloned — into whichever "Dynamic Site
// URL" dt the forEach below finds. appendChild() relocates an
// existing node rather than copying it, so if more than one
// matching dt ever exists on a page, only the last match keeps
// the buttons. In practice there's normally exactly one such
// dt, so this likely never surfaces — but it's fragile. Also,
// unlike sibling button-creating functions elsewhere (e.g.
// agent.js's createButton), there's no
// `if (document.getElementById(id)) return` guard here, so
// re-running this on an already-processed page would create
// duplicate-ID buttons rather than skipping. Left as
// originally written; flagging only.
// ============================================================

//START Dynamic Site URL Button
function urlCheckbox() {
  chrome.storage.local.get(["urlCheckboxEnabled"], (data) => {
    if (data.urlCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Overview.*/;

      if (urlPattern.test(currentUrl)) {
        // Create buttons
        const buttons = [
          {
            id: "requesturl",
            title: "Copy Requested URL",
            icon: "fa-clipboard",
          },
          {
            id: "domainurl",
            title: "Copy Domain",
            icon: "fa-file-o",
          },
          {
            id: "RegAllowedhost",
            title: "Generate Regex Allowed Host",
            icon: "fa-bolt",
          },
        ].map(({ id, title, icon }) => {
          const btn = document.createElement("a");
          btn.setAttribute("href", "#");
          btn.setAttribute("id", id);
          btn.setAttribute("title", title);
          btn.innerHTML = `&nbsp;&nbsp;<i class="fa ${icon}"></i>`;
          return btn;
        });

        // Find the element containing "Dynamic Site URL"
        const dtElements = document.getElementsByTagName("dt");
        Array.from(dtElements).forEach((dt) => {
          if (dt.innerText === "Dynamic Site URL") {
            const nextSibling = dt.nextElementSibling;
            if (nextSibling) {
              const requestedUrl = nextSibling.innerText.trim();
              const anchor = document.createElement("a");
              anchor.href = requestedUrl;
              const urlDomain = anchor.hostname;

              // Append buttons to the element
              buttons.forEach((btn) => dt.appendChild(btn));

              // Attach click handlers
              document.getElementById("requesturl").onclick = () => {
                copyToClipboard(requestedUrl);
                showAgentToast("Requested URL copied to clipboard.", "success");
              };
              document.getElementById("domainurl").onclick = () => {
                copyToClipboard(urlDomain);
                showAgentToast("Domain copied to clipboard.", "success");
              };
              document.getElementById("RegAllowedhost").onclick = () => {
                const regex = `^${urlDomain.replace(/\./g, "\\.")}:\\d+`;
                copyToClipboard(regex);
                showAgentToast(
                  "Regex allowed host copied to clipboard.",
                  "success",
                );
              };
            }
          }
        });
      }
    }
  });
}
//END Dynamic Site URL Button
