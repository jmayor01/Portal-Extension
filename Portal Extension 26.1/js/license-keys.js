// ============================================================================
// Bundled offline fallback for the license-key allowlist.
//
// The live list lives in Supabase (table license_keys, see supabase/setup.sql)
// and is downloaded by background.js into chrome.storage.local
// (licenseKeyHashes). Superadmins manage it from the Admin Panel. Only the
// SHA-256 hash of each key is stored or shipped — never the plaintext — so the
// setup page hashes what the user types and compares it against this list.
// Until the first successful download, or offline, this bundled copy is used.
// Keep it in step with the seed rows in supabase/setup.sql.
// ============================================================================

const DEFAULT_LICENSE_KEY_HASHES = [
  "9aa94e31e90dced542f3e540f8390df17ffde60d92aeafcf4b58a9173d4009df",  // APJTEAM
  "a05e38e1e48ee2d80721d31777d46c9a83ab237295b839960608b033d642605b",  // APJ
  "7e3a78f9aa16d14453f363271db2973b903b3949684f0f4be5abba0d3f070460",  // EMEA
  "49d1b8b62184ec495253d77182ea0488b03dd6aa020db1d22aced7da02733f0c",  // NALA
  "20f5ef1259f6d3f7fe51b5bafac61af2082ad2e3321ac0919bf7ab8316c45e14",  // AVALON
  "3e5844bb153304013c902e36b8c9d19389e7266bd06be7f7f87b55a950936248",  // JMAYOR01
  "bdf902f7a3e9da2a7cfc6fdad15810aa69e44f89fcb45d924f07ebacdc993148",
  "1cae41978232cdf96cefaf6b907fe59d68bcc90d3d4e24bba779f0dac5701050",
];

// Reachable from the service worker (importScripts) and the setup page.
if (typeof globalThis !== "undefined" && !globalThis.DEFAULT_LICENSE_KEY_HASHES) {
  globalThis.DEFAULT_LICENSE_KEY_HASHES = DEFAULT_LICENSE_KEY_HASHES;
}
