// ============================================================================
// NOTE TEMPLATES
// Text of the four notes the "Generate Preparation / Handover / Monitor
// Completion / QA notes" buttons copy on an Agent Detail page.
//
// The live text lives in Supabase (table note_templates, see
// supabase/setup.sql); admins and superadmins edit it in the Admin Panel's
// "Note Templates" tab. background.js downloads it into chrome.storage.local
// (noteTemplatesList). Until the first download, or when offline, this
// bundled copy is used. Keep it in step with the seed rows in setup.sql.
//
// A template is plain text. {placeholder} tokens (see NOTE_PLACEHOLDERS) are
// replaced with values read from the scan; an unknown token is left as typed,
// so a typo shows up in the copied note instead of silently disappearing.
// ============================================================================

const DEFAULT_NOTE_TEMPLATES = [
  {
    key: "prep",
    name: "Preparation Notes",
    body: [
      "Preparation and Setup",
      "[{username} | {shift} Shift | {currentDate}]",
      "Status (Running/Paused/Complete): {stat}",
      "{vmname}",
      "Machine: {vm}",
      "Scan Policy used (Standard/Passive): {policy} Policy",
      "FOD Elapsed Time: {SLA}",
      "WI Duration: {duration}",
      "Scan ID:",
      "Tree Restricted to Directory (Y/N): {restrictToDirectory}",
      "Allow form submission during crawl (Y/N): {allowFormSubmissions}",
      "Generate unique authentication (Y/N): {generateunique}",
      "Added custom 404's or 500's: N/A",
      "Added Exclusion/Sampling Regex: N/A",
      "Network Authentication:, Proxy or VPN (Y/N): N",
      "Credential used: ",
      "Login Macro(Y/N): {loginmacro}",
      "Does the application allow concurrent sessions (Y/N): ",
      "Scan effecting Scan Log Errors: ",
      "{crawlc}",
      "{auditc}",
      "{smartc}",
      "Attacks Sent: {attacksent}",
      "Total Requests: {totalrequest}",
      "Failed Requests: {failedreq}",
      "Logouts: {logout}",
      "Macro Playbacks: {macro}",
      "Others:"
    ].join("\n"),
    sort_order: 1,
  },
  {
    key: "handover",
    name: "Handover Notes",
    body: [
      "HANDOVER",
      "[{username} | {shift} Shift | {currentDate}]",
      "Status (Running/Paused/Complete): {stat}",
      "{vmname}",
      "Machine: {vm}",
      "Scan Policy used (Standard/Passive): {policy} Policy",
      "FOD Elapsed Time: {SLA}",
      "WI Duration: {duration}",
      "Scan ID: {scanid}",
      "Tree Restricted to Directory (Y/N): {restrictToDirectory}",
      "Allow form submission during crawl (Y/N): {allowFormSubmissions}",
      "Generate unique authentication (Y/N): {generateunique}",
      "Added custom 404's or 500's: N/A",
      "Added Exclusion/Sampling Regex: N/A",
      "Account locked out (Traffic Monitor)(Y/N): N",
      "Protected Pages in tree (Y/N): ",
      "Scan effecting Scan Log Errors: ",
      "{crawlc}",
      "{auditc}",
      "{smartc}",
      "Attacks Sent: {attacksent}",
      "Total Requests: {totalrequest}",
      "Failed Requests: {failedreq}",
      "Logouts: {logout}",
      "Macro Playbacks: {macro}"
    ].join("\n"),
    sort_order: 2,
  },
  {
    key: "complete",
    name: "Monitor Completion Notes",
    body: [
      "COMPLETED",
      "[{username} | {shift} Shift | {currentDate}]",
      "Status (Running/Paused/Complete): {stat}",
      "{vmname}",
      "Machine: {vm}",
      "Scan Policy used (Standard/Passive): {policy} Policy",
      "FOD Elapsed Time: {SLA}",
      "WI Duration: {duration}",
      "Scan ID:{scanid}",
      "Tree Restricted to Directory (Y/N): {restrictToDirectory}",
      "Allow form submission during crawl (Y/N): {allowFormSubmissions}",
      "Generate unique authentication (Y/N): {generateunique}",
      "Added custom 404's or 500's: N/A",
      "Added Exclusion/Sampling Regex: N/A",
      "Credentials:",
      "Account locked out (Traffic Monitor)(Y/N): N",
      "Protected Pages in tree (Y/N): ",
      "Scan effecting Scan Log Errors: ",
      "{crawlc}",
      "{auditc}",
      "{smartc}",
      "Attacks Sent: {attacksent}",
      "Total Requests: {totalrequest}",
      "Failed Requests: {failedreq}",
      "Logouts: {logout}",
      "Macro Playbacks: {macro}",
      "Backup Scan file Location: ",
      "{location}",
      "Reminders:",
      "-completed"
    ].join("\n"),
    sort_order: 3,
  },
  {
    key: "qa1",
    name: "QA1 Notes",
    body: [
      "QA1",
      "[{username} | {shift} Shift | {currentDate}]",
      "WI Scan Owner : ",
      "Wi Scan Owner Shift : ",
      "Status: QA 1 COMPLETED",
      "SLA Timer Elapsed: {SLA}",
      "Vuln Count:",
      "Critical - {critical}",
      "High - {high}",
      "Medium - {medium}",
      "Low - {low}",
      "Info - {info}",
      "BP - {bestpractice}",
      "FP - 0"
    ].join("\n"),
    sort_order: 4,
  },
];

// Every value a template can use, with a short description for the Admin Panel.
const NOTE_PLACEHOLDERS = [
  { key: "username", label: "Your name (popup User tab)" },
  { key: "shift", label: "Your shift (popup User tab)" },
  { key: "location", label: "Backup scan file location (popup User tab)" },
  { key: "currentDate", label: "Today's date, e.g. 12/20/2026" },
  { key: "stat", label: "Scan status (Running / Paused / Complete)" },
  { key: "vmname", label: "Scan title line from the Agent page" },
  { key: "vm", label: "Scanner machine (VM) name" },
  { key: "policy", label: "Scan policy, e.g. Standard" },
  { key: "SLA", label: "FoD elapsed time (SLA timer)" },
  { key: "duration", label: "WebInspect scan duration" },
  { key: "scanid", label: "WebInspect scan ID (GUID from the event log)" },
  { key: "restrictToDirectory", label: "Tree restricted to directory (Y/N)" },
  { key: "allowFormSubmissions", label: "Allow form submission during crawl (Y/N)" },
  { key: "generateunique", label: "Generate unique authentication (Y/N)" },
  { key: "loginmacro", label: "Login macro used (Y/N)" },
  { key: "crawlc", label: "Crawl status text" },
  { key: "auditc", label: "Audit status text" },
  { key: "smartc", label: "Smart audit status text" },
  { key: "attacksent", label: "Attacks sent" },
  { key: "totalrequest", label: "Total requests" },
  { key: "failedreq", label: "Failed requests" },
  { key: "logout", label: "Logouts" },
  { key: "macro", label: "Macro playbacks" },
  { key: "critical", label: "Critical count" },
  { key: "high", label: "High count" },
  { key: "medium", label: "Medium count" },
  { key: "low", label: "Low count" },
  { key: "info", label: "Info count" },
  { key: "bestpractice", label: "Best practice count" },
];

// Fills a template's {placeholders} from data. Known placeholders with no
// value become "", unknown ones stay as typed.
function renderNoteTemplate(body, data) {
  const values = data || {};
  return String(body || "")
    .replace(/\r\n?/g, "\n")
    .replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (token, name) => {
      if (!Object.prototype.hasOwnProperty.call(values, name)) return token;
      const value = values[name];
      return value == null ? "" : String(value);
    });
}

// Shared by the content scripts, the service worker and the Admin Panel.
if (typeof globalThis !== "undefined") {
  globalThis.DEFAULT_NOTE_TEMPLATES = DEFAULT_NOTE_TEMPLATES;
  globalThis.NOTE_PLACEHOLDERS = NOTE_PLACEHOLDERS;
  globalThis.renderNoteTemplate = renderNoteTemplate;
}
