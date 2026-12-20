// ============================================================================
// DEFAULT SCAN SETTINGS
// The settings the Scan Overview "Highlight all not default settings" feature
// checks. On a Dynamic / DAST Automated Overview page, each setting whose
// value differs from the expected default is shown in bold red.
//
// The live list lives in Supabase (table default_settings, see
// supabase/setup.sql); admins and superadmins edit it in the Admin Panel's
// "Default Settings" tab. background.js downloads it into chrome.storage.local
// (defaultSettingsList). Until the first download, or when offline, this
// bundled copy is used. Keep it in step with the seed rows in setup.sql.
//
// Each entry:
//   key       stable id
//   label     the setting name exactly as the Overview page shows it
//   expected  the default value; "" means the field should be empty
//   active    false = not checked
// ============================================================================

const DEFAULT_SCAN_SETTINGS = [
  { key: "environment_facing", label: "Environment Facing", expected: "External", sort_order: 1, active: true },
  { key: "restrict_to_directory_and_subdirectories", label: "Restrict to directory and subdirectories", expected: "No", sort_order: 2, active: true },
  { key: "allow_form_submissions_during_crawl", label: "Allow form submissions during crawl", expected: "Yes", sort_order: 3, active: true },
  { key: "exclude_urls_which_contain", label: "Exclude URLs which contain", expected: "(not specified)", sort_order: 4, active: true },
  { key: "include_urls", label: "Include URLs", expected: "(not specified)", sort_order: 5, active: true },
  { key: "use_fortify_on_demand_connect", label: "Use Fortify on Demand Connect", expected: "No", sort_order: 6, active: true },
  { key: "proxy_ip_address", label: "Proxy IP Address", expected: "", sort_order: 7, active: true },
  { key: "proxy_account", label: "Proxy Account", expected: "", sort_order: 8, active: true },
  { key: "password", label: "Password", expected: "", sort_order: 9, active: true },
  { key: "connection_timestamp", label: "Connection Timestamp", expected: "", sort_order: 10, active: true },
  { key: "generate_unique_authentication", label: "Generate unique authentication", expected: "No", sort_order: 11, active: true },
  { key: "additional_authentication_instructions", label: "Additional Authentication Instructions", expected: "(not required)", sort_order: 12, active: true },
  { key: "concurrent_request_threads", label: "Concurrent Request Threads", expected: "Standard", sort_order: 13, active: true },
  { key: "generate_waf_virtual_patch", label: "Generate WAF Virtual Patch", expected: "No", sort_order: 14, active: true },
  { key: "pre_assessment_call", label: "Pre-Assessment Call", expected: "No", sort_order: 15, active: true },
  { key: "additional_notes", label: "Additional Notes", expected: "(none)", sort_order: 16, active: true },
  { key: "apis_manifest_path", label: "APIs Manifest Path", expected: "", sort_order: 17, active: true },
  { key: "additional_instructions", label: "Additional Instructions", expected: "(no details)", sort_order: 18, active: true },
  { key: "user_agent", label: "User Agent", expected: "Desktop browser", sort_order: 19, active: true },
];

if (typeof globalThis !== "undefined" && !globalThis.DEFAULT_SCAN_SETTINGS) {
  globalThis.DEFAULT_SCAN_SETTINGS = DEFAULT_SCAN_SETTINGS;
}
