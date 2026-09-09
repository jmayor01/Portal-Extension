document.addEventListener("DOMContentLoaded", () => {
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
      const response = await fetch(
        "https://admin.ams.fortify.com/VulnerabilityLibrary/GetVulnLibraryTable",
        {
          method: "POST",
          headers: {
            "__requestverificationtoken":
              "8vur20_r2PQ6_WLY3nZYvOA17Wk7JZSnoZx5FFrPv1dG71NaiHYN0ZRgWJnQrjja4iW_m-d3p4R0oE0eQsegoCUwB3A3PChxxddD35CVnLjE54kmkEmZHDAfvRY-qOiwvycVmw2",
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
