// START Align history logs table for better visibility.
function alignCheckbox() {
  chrome.storage.local.get(["alignCheckboxEnabled"], (data) => {
    if (data.alignCheckboxEnabled) {
      const currentUrl = window.location.href;
      const urlPattern =
        /^https:\/\/admin\..*\.fortify\.com\/(Dynamic|DastAutomated)\/EventLog.*/;

      if (urlPattern.test(currentUrl)) {
        // Apply styles to the table element with a 3-second delay
        setTimeout(() => {
          const prettygrid = document.getElementsByClassName("prettygrid")[0];
          if (prettygrid) {
            prettygrid.setAttribute("style", "table-layout:fixed;");

            const tds = document.getElementsByTagName("td");
            for (let i = tds.length - 1; i >= 0; i--) {
              tds[i].classList.add("wrap-enabled");
            }
          } else {
            console.error('Element with class "prettygrid" not found.');
          }
        }, 1000); // 3000 milliseconds = 3 seconds
      }
    }
  });
}
// END Align history logs table for better visibility.