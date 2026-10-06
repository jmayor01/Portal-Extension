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
// group headers whose leading code matches one of the
// hardcoded category lists below (auth/access/business/input).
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
          select.innerHTML = `
            <option value="">-- Select --</option>
            <option value="auth">Auth & Session</option>
            <option value="access">Access Control</option>
            <option value="business">Business Logic</option>
            <option value="input">Input Validation</option>
          `;

          // Append elements
          wrapper.appendChild(label);
          wrapper.appendChild(select);

          // Insert dropdown after the target element
          target.insertAdjacentElement("afterend", wrapper);

          // =========================
          // Code Groups
          // =========================
          const codeGroups = {
            auth: [
              "4720",
              "4722",
              "4728",
              "5153",
              "10512",
              "10543",
              "10595",
              "10963",
              "10965",
              "10977",
              "11201",
              "11278",
              "11279",
              "11288",
              "11289",
              "11303",
              "11304",
              "11365",
              "11367",
              "11500",
              "11637",
              "11638",
              "D90001",
              "D90002",
              "D90003",
              "D90005",
              "D90007",
              "D90008",
              "D90009",
              "D90019",
              "D90022",
              "D90023",
              "D90025",
              "D90035",
              "D90049",
              "D90050",
              "D90055",
              "D90056",
              "D90062",
              "D90063",
              "D90067",
              "D90070",
              "D90073",
              "D90074",
              "D90077",
              "D90080",
              "D90083",
              "D90084",
              "D90088",
              "D90079",
              "11661",
              "11496",
            ],
            access: [
              "746",
              "909",
              "3186",
              "10209",
              "10210",
              "10211",
              "10212",
              "10213",
              "10214",
              "10215",
              "10216",
              "10217",
              "10218",
              "10219",
              "10220",
              "10221",
              "10222",
              "10223",
              "10224",
              "10235",
              "10241",
              "10287",
              "10479",
              "10753",
              "10810",
              "10811",
              "10830",
              "10831",
              "10832",
              "11226",
              "11227",
              "11228",
              "11229",
              "11230",
              "11231",
              "11232",
              "11233",
              "11234",
              "11236",
              "11295",
              "11342",
              "D90003",
              "D90004",
              "D90008",
              "D90014",
              "D90018",
              "D90020",
              "D90029",
              "D90036",
              "D90039",
              "D90046",
              "D90047",
              "D90051",
              "D90064",
              "D90065",
              "D90066",
              "D90071",
              "D90078",
              "D90082",
              "D90084",
              "D90091",
              "D90079",
              "11293",
              "11294",
              "11392",
              "745",
              "10834",
              "1498",
              "3508",
              "10932",
              "10965",
              "10342",
              "10779",
              "11285",
              "5474",
              "D90098",
              "10423",
              "10763",
              "11312",
              "11389",
              "10227",
            ],
            business: [
              "10287",
              "11202",
              "11385",
              "D90001",
              "D90003",
              "D90031",
              "D90039",
              "D90047",
              "D90048",
              "D90065",
              "D90066",
              "D90068",
              "D90069",
              "D90084",
              "D90091",
              "D90084",
              "D90096",
              "D90079",
              "909",
            ],
            input: [
              "742",
              "3582",
              "3836",
              "4423",
              "5649",
              "5650",
              "5658",
              "10044",
              "10395",
              "10705",
              "10782",
              "10842",
              "10962",
              "11202",
              "11222",
              "10282",
              "11270",
              "11299",
              "11501",
              "11514",
              "11515",
              "11534",
              "D90013",
              "D90017",
              "D90026",
              "D90066",
              "D90085",
              "D90086",
              "D90089",
              "D90091",
              "D90092",
              "D90093",
              "D90097",
              "D90079",
              "10731",
            ],
          };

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