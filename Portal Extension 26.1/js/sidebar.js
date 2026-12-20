// The portal rejects POSTs without an anti-forgery token that belongs to
// the current login session. A token copied from one person's session
// stops working for everyone else (and for that person after they log out),
// so read a fresh one from the Vulnerability Library page each time.
// The library is read from the "ams" portal site (Admin Panel, Portal
// Sites), or the first site when there is none with that key.
async function vulnLibrarySite() {
  const sites = await PortalSites.ready;
  const site = PortalSites.byKey("ams") || sites[0];
  if (!site) throw new Error("No portal sites are set up yet");
  return site;
}

async function getRequestVerificationToken(site) {
  const response = await fetch(`${site.origin}/VulnerabilityLibrary`, { credentials: "include" });
  if (!response.ok) throw new Error(`HTTP error: ${response.status}`);

  const html = await response.text();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const token = doc.querySelector('input[name="__RequestVerificationToken"]')?.value;
  if (!token) {
    throw new Error(`No request verification token found (are you logged in to ${site.label}?)`);
  }
  return token;
}

document.addEventListener("DOMContentLoaded", () => {
  const version = chrome.runtime.getManifest().version;
  document.querySelectorAll(".ext-version").forEach((el) => {
    el.textContent = version;
  });

  const searchBtn = document.getElementById("searchBtn");
  const searchInput = document.getElementById("searchInput");
  const tableContainer = document.getElementById("sidebarTableContainer");

  // Load default table on first view
  fetchVulnLibrary("");

  // Handle search button click
  searchBtn.addEventListener("click", () => {
    const query = searchInput.value.trim();
    fetchVulnLibrary(query);
  });

  async function fetchVulnLibrary(searchTerm) {
    tableContainer.innerHTML = "<p>Loading...</p>";

    try {
      const site = await vulnLibrarySite();
      const token = await getRequestVerificationToken(site);
      const response = await fetch(
        `${site.origin}/VulnerabilityLibrary/GetVulnLibraryTable`,
        {
          method: "POST",
          headers: {
            "__requestverificationtoken": token,
            accept: "application/json, text/javascript, */*; q=0.01",
            "content-type": "application/json; charset=UTF-8",
            "x-requested-with": "XMLHttpRequest",
          },
          body: JSON.stringify({
            RuleType: "Dynamic",
            Paging: {
              PageIndex: 1,
              RecordsPerPage: 10,
              Search: searchTerm, // 🔹 use the search box value
              SortBy: "",
              SortAsc: true,
            },
            LimitToCustom: false,
            LimitToFavorite: false,
          }),
          credentials: "include",
        }
      );

      if (!response.ok) throw new Error(`HTTP error: ${response.status}`);

      const result = await response.json();
      console.log("API Response:", result); // 🔹 See structure in console

      if (result.Success && result.Html) {
        // Directly insert the HTML from server
        tableContainer.innerHTML = result.Html;
      } else {
        tableContainer.innerHTML = "<p>No results found.</p>";
      }
    } catch (err) {
      console.error("Fetch failed:", err);
      tableContainer.innerHTML =
        '<p style="color:red;">❌ Failed to load data</p>';
    }
  }
});
