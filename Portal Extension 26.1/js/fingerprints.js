// ============================================================================
// fingerprints.js - OFFLINE FALLBACK (intentionally empty)
// The allowlist lives online, in Supabase (table allowed_fingerprints), and
// admins manage it only from the Admin Panel's Fingerprints tab (see
// background.js, FINGERPRINT ALLOWLIST SYNC).
//
// This list used to carry 24 hard-coded fingerprints from the old
// fingerprint formula. Shipping them meant they kept coming back after an
// admin had deleted them, so it is now empty on purpose: a machine is allowed
// only if it is enabled in the Admin Panel. Do not add fingerprints here.
//
// Effect: a brand-new install must download the online list once (it does
// so on start-up and when the setup page opens) before it can be activated.
// ============================================================================

const DEFAULT_ALLOWED_FINGERPRINTS = [];

// ============================================================================
// AUTO-VERSIONING — no manual bump needed anymore
// FINGERPRINT_LIST_VERSION is derived from the contents of the array above.
// Add, remove, or comment out ANY entry and this value changes on its own,
// which is what tells every already-activated device (via auth.js / setup.js)
// "the list changed, re-sync your local storage now." Nothing below this
// line needs to be touched when editing fingerprints.
// ============================================================================

function computeFingerprintListVersion(list) {
  const str = list.join("|");
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash * 33) ^ str.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

const FINGERPRINT_LIST_VERSION = computeFingerprintListVersion(
  DEFAULT_ALLOWED_FINGERPRINTS,
);
