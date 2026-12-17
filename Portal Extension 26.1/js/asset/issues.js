// ============================================================
// OUT OF SCOPE AND OUTDATED VULNERABILITY CHECKER
// On the Issues tab, fetches the scan's Overview page to pull
// the Dynamic Site URL / start date, then renders a status bar
// and hands off to checkurl() (defined in content.js) to
// compare the requested domain against the scan's response.
//
// FLAGGED: `divsection` (document.getElementsByClassName
// ("contextbar")[1]) is used directly with no null check
// before calling insertAdjacentElement() on it. Every other
// "find an element, then act on it" spot in this file
// (scrollbar(), stickCheckbox2()) guards against the element
// not being found; this one doesn't, so if that contextbar
// index isn't present on a given page render, this throws
// instead of failing gracefully. Left as-is — flagging only.
// ============================================================

// START Out of Scope and Outdated vulnerability Checker.
async function oosCheckbox() {
  chrome.storage.local.get(["oosCheckboxEnabled"], (data) => {
    if (data.oosCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Issues.*/;

      if (urlPattern.test(currentUrl)) {
        // Delay function execution by 3 seconds
        setTimeout(() => {
          const newUrl = currentUrl.replace(/\/Issues\//, "/Overview/");
          const xhttp = new XMLHttpRequest();

          xhttp.onreadystatechange = function () {
            if (this.readyState === 4 && this.status === 200) {
              // Parse HTML Content
              const parser = new DOMParser();
              const doc = parser.parseFromString(
                this.responseText,
                "text/html",
              );

              // Extract data from parsed content
              const dtElements = doc.getElementsByTagName("dt");
              let requestedurl = "";
              let requestdate = "";

              for (const dt of dtElements) {
                const innerText = dt.innerText;
                const nextSibling = dt.nextElementSibling?.innerText.trim();

                if (innerText === "Dynamic Site URL") {
                  requestedurl = nextSibling || "";
                } else if (innerText === "Started On (Local)") {
                  requestdate = nextSibling || "";
                }
              }

              // Extract domain from requested URL
              const anchor = document.createElement("a");
              anchor.href = requestedurl;
              const URLDomain = anchor.hostname;

              // Create and insert new UI elements
              const divsection =
                document.getElementsByClassName("contextbar")[1];
              const newDiv = document.createElement("div");
              newDiv.id = "divide3";
              newDiv.className = "row";
              divsection.insertAdjacentElement("afterend", newDiv);

              // Requested URL
              const div1 = document.createElement("div");
              div1.id = "div1";
              div1.className = "col-sm-3";
              newDiv.appendChild(div1);

              const requestedElement = document.createElement("h4");
              requestedElement.innerHTML = `Requested URL:<br><h4>${requestedurl}</h4>`;
              requestedElement.style.backgroundColor = "#17a2b8";
              div1.appendChild(requestedElement);

              // Domain URL
              const div2 = document.createElement("div");
              div2.id = "div2";
              div2.className = "col-sm-3";
              newDiv.appendChild(div2);

              const domainElement = document.createElement("h4");
              domainElement.id = "domainurldisplay";
              domainElement.innerHTML = `Domain URL:<br>${URLDomain}<br>Loading...`;
              domainElement.style.backgroundColor = "#17a2b8";
              div2.appendChild(domainElement);

              // Response date
              const div3 = document.createElement("div");
              div3.id = "div3";
              div3.className = "col-sm-3";
              newDiv.appendChild(div3);

              const dateElement = document.createElement("h4");
              dateElement.id = "displayd";
              dateElement.innerHTML = "Response date Status:<br>Loading...";
              dateElement.style.backgroundColor = "#17a2b8";
              div3.appendChild(dateElement);

              // Hidden elements
              const domainHidden = document.createElement("p");
              domainHidden.hidden = true;
              domainHidden.id = "domainurlgen";
              domainHidden.textContent = URLDomain;
              newDiv.appendChild(domainHidden);

              const dateHidden = document.createElement("p");
              dateHidden.hidden = true;
              dateHidden.id = "date1";
              dateHidden.textContent = requestdate;
              newDiv.appendChild(dateHidden);

              // Delay execution of checkurl function
              setTimeout(() => {
                checkurl(URLDomain);
              }, 3000);
            }
          };

          xhttp.open("GET", newUrl, true);
          xhttp.send();
        }, 3000);
      }
    }
  });
}
// END Out of Scope and Outdated vulnerability Checker.

// ============================================================
// HIGHLIGHT VULNERABILITY GROUP BY MANUAL MODULE TYPE
// Adds a dropdown next to the Issues filters that highlights
// group headers whose leading code matches one of the manual-
// module groups. The groups come from Supabase (table
// code_groups) via chrome.storage.local (codeGroupsList), with
// the bundled DEFAULT_CODE_GROUPS (js/code-groups.js) as an
// offline fallback. Admins edit the groups from the Admin Panel.
// ============================================================

// START Highlight Possible duplicate vulnerability
function vulnhighlight() {
  chrome.storage.local.get(["highlightvulnCheckboxEnabled"], (data) => {
    if (data.highlightvulnCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Issues.*/;

      if (urlPattern.test(currentUrl)) {
        // Delay function execution by 3 seconds
        setTimeout(() => {
          // =========================
          // Dropdown + Highlight Logic
          // =========================

          const target = document.querySelector(
            "#vue-container > div.col-sm-4.col-md-3 > div:nth-child(2) > label",
          );

          if (!target) return;

          // Create wrapper
          const wrapper = document.createElement("div");
          wrapper.style.margin = "0 0 10px 0";

          // Label
          const label = document.createElement("label");
          label.innerText = "Highlight";
          label.style.marginBottom = "4px";

          // Dropdown
          const select = document.createElement("select");
          select.className = "form-control";
          // The options are filled in from the code-group list once it
          // loads below (Supabase, with a bundled fallback).
          select.innerHTML = `<option value="">-- Select --</option>`;

          // Append elements
          wrapper.appendChild(label);
          wrapper.appendChild(select);

          // Insert dropdown after the target element
          target.insertAdjacentElement("afterend", wrapper);

          // =========================
          // Code Groups (manual-module vulnerability IDs)
          //
          // The live list lives in Supabase (table code_groups) and is kept in
          // chrome.storage.local (codeGroupsList) by background.js. Admins edit
          // it from the Admin Panel. Until the first sync — or offline — the
          // bundled DEFAULT_CODE_GROUPS (js/code-groups.js) is used, so the
          // dropdown always has something to highlight.
          // =========================
          let codeGroups = {};

          function buildCodeGroups(list) {
            const map = {};
            (Array.isArray(list) ? list : [])
              .filter((g) => g && g.key && g.active !== false)
              .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
              .forEach((g) => {
                map[g.key] = Array.isArray(g.codes)
                  ? g.codes.map((c) => String(c).trim()).filter(Boolean)
                  : [];
                const opt = document.createElement("option");
                opt.value = g.key;
                opt.textContent = g.label || g.key;
                select.appendChild(opt);
              });
            return map;
          }

          const fallbackCodeGroups =
            (typeof DEFAULT_CODE_GROUPS !== "undefined" && DEFAULT_CODE_GROUPS) ||
            (typeof globalThis !== "undefined" && globalThis.DEFAULT_CODE_GROUPS) ||
            [];

          chrome.storage.local.get(["codeGroupsList"], (data) => {
            const list =
              Array.isArray(data.codeGroupsList) && data.codeGroupsList.length
                ? data.codeGroupsList
                : fallbackCodeGroups;
            codeGroups = buildCodeGroups(list);
          });

          // =========================
          // Highlight Function
          // =========================
          function highlightCodes(codeList) {
            document.querySelectorAll(".group-head-text").forEach((span) => {
              const text = span.innerText.trim();
              const match = text.match(/^[A-Za-z0-9]+/); // extract first token (code)
              if (match && codeList.includes(match[0])) {
                span.style.color = "red";
                span.style.fontWeight = "bold";
              } else {
                span.style.color = "";
                span.style.fontWeight = "";
              }
            });
          }

          // =========================
          // Dropdown Change Event
          // =========================
          select.addEventListener("change", () => {
            const selected = select.value;
            highlightCodes(
              selected && codeGroups[selected] ? codeGroups[selected] : [],
            );
          });
        }, 3000); // 3-second delay
      }
    }
  });
}
// END Highlight Possible duplicate vulnerability

// ============================================================
// HIGHLIGHT POSSIBLE DUPLICATE VULNERABILITY
// Colors group badges red when their count isn't "1", and adds
// a Ctrl+Shift+Z shortcut to copy the current domain + page.
//
// FLAGGED: `badges[i].children[0]` is read with no check that
// the badge element actually has a child — if one doesn't,
// `.innerHTML` on undefined throws. Also worth noting:
// document.onkeydown is assigned directly rather than via
// addEventListener, which replaces (rather than adds to) any
// other keydown handler set elsewhere on the page — fine as
// long as nothing else does the same, but worth being aware of.
// Both left exactly as originally written.
// ============================================================

// START Highlight Possible duplicate vulnerability
function duplicateCheckbox() {
  chrome.storage.local.get(["duplicateCheckboxEnabled"], (data) => {
    if (data.duplicateCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Issues.*/;

      if (urlPattern.test(currentUrl)) {
        // Delay function execution by 3 seconds (3000 milliseconds)
        setTimeout(() => {
          // Handle keyboard shortcut for copying domain and page
          document.onkeydown = (evt) => {
            evt = evt || window.event;
            if (evt.ctrlKey && evt.shiftKey && evt.keyCode === 90) {
              const page =
                document.getElementsByClassName("cm-string-2")[0]?.textContent;
              const domain =
                document.getElementsByClassName("cm-string")[0]?.textContent;
              if (page && domain) {
                navigator.clipboard.writeText(domain + page);
              }
            }
          };

          // Apply background color to badges based on their content
          const badges = document.getElementsByClassName("group-head");
          for (let i = 0; i < badges.length; i++) {
            const badge = badges[i].children[0];
            if (badge.innerHTML !== "1") {
              badge.style.backgroundColor = "red";
            }
          }
        }, 3000); // 3000 milliseconds = 3 seconds
      }
    }
  });
}
// END Highlight Possible duplicate vulnerability

// ============================================================
// ADD SCROLLBAR ON VULNERABILITY LIST
//
// FLAGGED: unlike every other function in this file that's
// gated on the same /Issues URL pattern (oosCheckbox,
// vulnhighlight, duplicateCheckbox, issuevalidCheckbox — all of
// which wrap their DOM work in a 3-second setTimeout because
// the Issues page is a Vue app that renders asynchronously),
// this one queries `[data-role="list-panel"]` immediately with
// no delay. That means it can easily run before the element
// exists yet, hit the console.warn branch below, and silently
// do nothing — even though the element would exist a moment
// later. Left as originally written; flagging the
// inconsistency rather than adding the same delay pattern.
// ============================================================

//START Add Scrollbar on vulnerability list
function scrollbar() {
  chrome.storage.local.get(["scrollbarvEnabled"], (data) => {
    if (data.scrollbarvEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Issues.*/;

      if (urlPattern.test(currentUrl)) {
        const myDiv = document.querySelector('[data-role="list-panel"]');

        if (myDiv) {
          const sixtyPercent = window.innerHeight * 0.7;

          Object.assign(myDiv.style, {
            position: "sticky",
            top: "50px", // Sticky with 10px from top
            maxHeight: `${sixtyPercent}px`,
            overflowY: "auto",
            scrollBehavior: "smooth",
            width: "300px",
            background: "#fff",
            zIndex: "1000",
            padding: "10px",
            boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
            borderRadius: "6px",
          });
        } else {
          console.warn("Element not found: [data-role='list-panel']");
        }
      }
    }
  });
}
// END Add Scrollbar on vulnerability list

// ============================================================
// STICK ISSUES TAB NAVIGATIONS
// Pins the results panel to the bottom-right and widens the
// main column, retrying until the panel exists.
//
// FLAGGED: clearInterval(waitForElements) only happens inside
// the `if (myDiv)` branch. If myDiv never appears on a given
// page variant, this polls every 500ms indefinitely for the
// lifetime of the page — a real resource leak, not just a
// style nit. Left as-is; flagging only.
// ============================================================

// START Stick Issues Tab Navigations
function stickCheckbox2() {
  chrome.storage.local.get(["stickCheckbox2Enabled"], (data) => {
    if (data.stickCheckbox2Enabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Issues(\/.*|\?.*)?/;

      if (urlPattern.test(currentUrl)) {
        // Retry logic in case content is loaded late
        const waitForElements = setInterval(() => {
          const myDiv = document.querySelector(".results_dbox_inner");
          const targetColumn = document.querySelector(".col-sm-8.col-md-9");

          if (myDiv) {
            clearInterval(waitForElements); // Stop checking

            // Fix to bottom-right
            Object.assign(myDiv.style, {
              position: "fixed",
              bottom: "20px",
              right: "20px",
              maxHeight: "75vh",
              overflowY: "auto",
              scrollBehavior: "smooth",
              background: "#fff",
              zIndex: "1000",
              padding: "10px",
              borderRadius: "8px",
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.2)",
            });
          }

          // Change class to expand width
          if (targetColumn) {
            targetColumn.className = "col-sm-8 col-md-12";
          }
        }, 500); // Check every 0.5s
      }
    }
  });
}
// END Stick Issues Tab Navigations

// ============================================================
// ISSUE VALIDATION DETECTION
// Alerts and highlights the "ISSUEVALIDATION" filter red when
// it's present in the Issues tab's filter list.
// ============================================================

//START Issue Validation Detection
function issuevalidCheckbox() {
  chrome.storage.local.get(["issuevalidCheckboxEnabled"], (data) => {
    if (data.issuevalidCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/Issues.*/;
      if (urlPattern.test(currentUrl)) {
        // Delay function execution by 3 seconds (3000 milliseconds)
        setTimeout(() => {
          // Get the container element
          const resultsDboxInner = document.querySelector(
            ".results_dbox_inner",
          );

          if (!resultsDboxInner) {
            console.error('Element with class "results_dbox_inner" not found.');
            return;
          }

          // Get all children of the first child of resultsDboxInner
          const children = resultsDboxInner.children[0]?.children;

          // Check if children exist
          if (!children) {
            console.error(
              'No children found under the first child of "results_dbox_inner".',
            );
            return;
          }

          // Convert HTMLCollection to Array for better iteration
          Array.from(children).forEach((child) => {
            // Get inner text of each child and normalize it
            const filterName = child.innerText.replace(/\s/g, "");

            if (filterName === "ISSUEVALIDATION") {
              // Apply styling and alert if issue validation is detected
              const firstChild = child.children[0];
              if (firstChild) {
                firstChild.style.color = "red";
                alert(
                  "ISSUE VALIDATION DETECTED \n\nKindly try to reimport scan file",
                );
              }
            }
          });
        }, 3000); // 3000 milliseconds = 3 seconds
      }
    }
  });
}
//END Issue Validation Detection