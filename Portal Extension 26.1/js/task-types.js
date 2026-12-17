// ============================================================================
// Bundled offline fallback for the task-type colour catalogue.
//
// The live list lives in Supabase (table task_types, see supabase/setup.sql)
// and is downloaded by background.js into chrome.storage.local (taskTypesList).
// Until the first successful download — or if the network is unavailable —
// this bundled copy is used so the colour picker and portal colour-coding
// keep working. Keep it in step with the seed rows in supabase/setup.sql.
//
// Each entry:
//   key           stable id, also used to store a user's own colour choice
//   label         name shown in the popup's colour picker
//   short_name    short badge drawn on the portal task tiles
//   icon          Font Awesome class for the picker row
//   default_color colour used until a user picks their own / admin changes it
//   portal_ids    portal task-type IDs this category paints (AMS/EU/EMEA/APAC)
//   sgp_ids       the same for the SGP portal (its IDs differ)
// ============================================================================

const DEFAULT_TASK_TYPES = [
  { key: "prep", label: "Preparation and Setup", short_name: "PS", icon: "fa-cog", default_color: "#ffb55a", portal_ids: [64, 9], sgp_ids: [9], sort_order: 1, active: true },
  { key: "monitor", label: "Monitoring Webinspect", short_name: "Monitor", icon: "fa-search", default_color: "#8CA4CC", portal_ids: [4], sgp_ids: [10], sort_order: 2, active: true },
  { key: "qa1", label: "Quality 1", short_name: "QA1", icon: "fa-star", default_color: "#7ad3c6", portal_ids: [5], sgp_ids: [11], sort_order: 3, active: true },
  { key: "auth", label: "Authentication and Session", short_name: "AS", icon: "fa-lock", default_color: "#beb9db", portal_ids: [84, 10, 11], sgp_ids: [84], sort_order: 4, active: true },
  { key: "business", label: "Business Logic", short_name: "BL", icon: "fa-code", default_color: "#90E0EF", portal_ids: [85], sgp_ids: [85], sort_order: 5, active: true },
  { key: "access", label: "Access Control", short_name: "AC", icon: "fa-key", default_color: "#9bdcde", portal_ids: [12], sgp_ids: [], sort_order: 6, active: true },
  { key: "input", label: "Input Validation", short_name: "IV", icon: "fa-check-square-o", default_color: "#D0ECE7", portal_ids: [13], sgp_ids: [], sort_order: 7, active: true },
  { key: "qa2", label: "Quality 2", short_name: "QA2", icon: "fa-star-o", default_color: "#eacec4", portal_ids: [14], sgp_ids: [], sort_order: 8, active: true },
  { key: "review", label: "Review", short_name: "RW", icon: "fa-comments", default_color: "#dccef7", portal_ids: [6], sgp_ids: [7], sort_order: 9, active: true },
  { key: "rem1", label: "Remediation 1", short_name: "Rem1", icon: "fa-wrench", default_color: "#E8DAEF", portal_ids: [49], sgp_ids: [], sort_order: 10, active: true },
  { key: "rem2", label: "Remediation 2", short_name: "Rem2", icon: "fa-wrench", default_color: "#F2D7D5", portal_ids: [50], sgp_ids: [], sort_order: 11, active: true },
  { key: "work", label: "Work", short_name: "Work", icon: "fa-briefcase", default_color: "#baf1e4", portal_ids: [46], sgp_ids: [], sort_order: 12, active: true },
  { key: "qw", label: "Quality", short_name: "QW", icon: "fa-check-circle", default_color: "#cf91b1", portal_ids: [21], sgp_ids: [21], sort_order: 13, active: true },
  { key: "da", label: "DA Quality", short_name: "DA Quality", icon: "fa-line-chart", default_color: "#91cfa1", portal_ids: [88], sgp_ids: [], sort_order: 14, active: true },
  { key: "vc", label: "Vulnerability Challenge", short_name: "VC", icon: "fa-shield", default_color: "#CFCD91", portal_ids: [20], sgp_ids: [], sort_order: 15, active: true },
  { key: "validate", label: "Validate", short_name: "Validate", icon: "fa-check", default_color: "#b8a9c9", portal_ids: [54], sgp_ids: [54], sort_order: 16, active: true },
  { key: "advance", label: "Advance", short_name: "Advance", icon: "fa-forward", default_color: "#e3b3ab", portal_ids: [16], sgp_ids: [], sort_order: 17, active: true },
];

// Make it reachable from the service worker (importScripts), the popup
// (script tag) and the content scripts — all three share this one file.
if (typeof globalThis !== "undefined" && !globalThis.DEFAULT_TASK_TYPES) {
  globalThis.DEFAULT_TASK_TYPES = DEFAULT_TASK_TYPES;
}
