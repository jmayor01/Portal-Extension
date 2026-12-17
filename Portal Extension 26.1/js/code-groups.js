// ============================================================================
// Bundled offline fallback for the manual-module vulnerability groups.
//
// The live list lives in Supabase (table code_groups, see supabase/setup.sql)
// and is downloaded by background.js into chrome.storage.local (codeGroupsList).
// Until the first successful download — or if the network is unavailable —
// this bundled copy drives the Issues-tab "Highlight" dropdown that turns a
// manual module's vulnerabilities red. Keep it in step with the seed rows in
// supabase/setup.sql.
//
// Each entry:
//   key    stable id, also the dropdown's option value
//   label  text shown in the dropdown
//   codes  the vulnerability IDs (manual module) that belong to this group
// ============================================================================

const DEFAULT_CODE_GROUPS = [
  { key: "auth", label: "Auth & Session", codes: ["4720", "4722", "4728", "5153", "10512", "10543", "10595", "10963", "10965", "10977", "11201", "11278", "11279", "11288", "11289", "11303", "11304", "11365", "11367", "11500", "11637", "11638", "D90001", "D90002", "D90003", "D90005", "D90007", "D90008", "D90009", "D90019", "D90022", "D90023", "D90025", "D90035", "D90049", "D90050", "D90055", "D90056", "D90062", "D90063", "D90067", "D90070", "D90073", "D90074", "D90077", "D90080", "D90083", "D90084", "D90088", "D90079", "11661", "11496"], sort_order: 1, active: true },
  { key: "access", label: "Access Control", codes: ["746", "909", "3186", "10209", "10210", "10211", "10212", "10213", "10214", "10215", "10216", "10217", "10218", "10219", "10220", "10221", "10222", "10223", "10224", "10235", "10241", "10287", "10479", "10753", "10810", "10811", "10830", "10831", "10832", "11226", "11227", "11228", "11229", "11230", "11231", "11232", "11233", "11234", "11236", "11295", "11342", "D90003", "D90004", "D90008", "D90014", "D90018", "D90020", "D90029", "D90036", "D90039", "D90046", "D90047", "D90051", "D90064", "D90065", "D90066", "D90071", "D90078", "D90082", "D90084", "D90091", "D90079", "11293", "11294", "11392", "745", "10834", "1498", "3508", "10932", "10965", "10342", "10779", "11285", "5474", "D90098", "10423", "10763", "11312", "11389", "10227"], sort_order: 2, active: true },
  { key: "business", label: "Business Logic", codes: ["10287", "11202", "11385", "D90001", "D90003", "D90031", "D90039", "D90047", "D90048", "D90065", "D90066", "D90068", "D90069", "D90084", "D90091", "D90084", "D90096", "D90079", "909"], sort_order: 3, active: true },
  { key: "input", label: "Input Validation", codes: ["742", "3582", "3836", "4423", "5649", "5650", "5658", "10044", "10395", "10705", "10782", "10842", "10962", "11202", "11222", "10282", "11270", "11299", "11501", "11514", "11515", "11534", "D90013", "D90017", "D90026", "D90066", "D90085", "D90086", "D90089", "D90091", "D90092", "D90093", "D90097", "D90079", "10731"], sort_order: 4, active: true },
];

// Make it reachable from the service worker (importScripts) and the content
// scripts — both share this one file.
if (typeof globalThis !== "undefined" && !globalThis.DEFAULT_CODE_GROUPS) {
  globalThis.DEFAULT_CODE_GROUPS = DEFAULT_CODE_GROUPS;
}
