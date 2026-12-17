// ============================================================================
// fingerprints.js - OFFLINE FALLBACK
// The real allowlist is online, in Supabase, and admins change it from the
// Admin Panel (see background.js, FINGERPRINT ALLOWLIST SYNC). This list is
// only used until an extension has downloaded the online one once.
// ============================================================================

// ⚠️ MIGRATION NOTICE: every entry below was computed from the OLD
// fingerprint formula (navigator.userAgent/language/hardwareConcurrency/
// platform), which silently changed on its own whenever a user's Chrome
// auto-updated — the cause of intermittent "Machine Not Authorized"
// lockouts days after activation. auth.js / setup.js now derive the
// fingerprint from a stable per-installation device ID instead (see
// getOrCreateDeviceId() in background.js), which never changes on its
// own. That means every hash below is now stale and won't match anyone
// — each person needs to reactivate once (via setup.html) to get their
// new fingerprint, which then needs to be added below to replace their
// old entry. Left in place rather than deleted so you have a record of
// who previously had access while everyone re-registers.

// ⚠️ All fingerprints live here
const DEFAULT_ALLOWED_FINGERPRINTS = [
  "ddbf05fe262f774297436f9b56c44192faaf16d20696ec9758b9c62967258cd9", // admin
  "92edad28ee00cf9c07961c36a642532d2b1f2c0a56854b5ec0f7ae348d404f4d",
  "33d60f9730fa1167295c7a147044e15315d14f190143dd79e51e1c97f0d4c747",
  "248ac5b148f9fc90df04d65cb9fb3d61712a1b710cce36dd5b53572e02978bdf",
  "a37654fa73c2e20bffbe548893d6820dee9e887c87ce3b03b61059391aa12778",
  "68b5ee027a1b8a4e10f143e0dc9378586b91bfb0182b087c117878854a5599f7",
  "5d07afd7b08aa854934c095522b65a91fb17b78a23349b571f8d0ceff33d4965",
  "b2423a0b3b1b8ec22fe9990f0f1fda76261d77a1e79d788041c1a929552275bd",
  "3296044a45c99f317cb2c17992074fd29f4c214ec74c51a7b7487806e4104d77",
  "05157f910c1e36bc70869cd92172ee98de80d2762bcb66d608ee6d9b481aa4cf",
  "bdf902f7a3e9da2a7cfc6fdad15810aa69e44f89fcb45d924f07ebacdc993148",
  "94b24fcab95d5fe84d6f03a83512fb1368fcfc68294515bfed6921cd9c4345c6",
  "1cae41978232cdf96cefaf6b907fe59d68bcc90d3d4e24bba779f0dac5701050",
  "ed338294eeb14899cd4cd79f3ab5c58b38755877e42b89d4f2a0f25d8b516163",
  "7d028e044ef564d72ab826919b9df7dac1f4e9749d42718d4f27ed5470b6a7af",
  "7634fe1d9fbc2e185056ba262f1af41b3886c50bb654a50ec488f4b21fdec1a2",
  "d5ea2e6492ad3f9c65666a055f0e64eaca1fb39589b2a8528b75f04dc318ce84",
  "d5c96afb42a1c094bed5ce0a22e0f86f95707fad3661cfd2fd12d2e5ab423160",
  "a4b9064bd244bb0f6d7f6f06ac00c12f815de2b11ff47bc6b0a180e668d3c3c1",
  "263ea9d9095aa7ff59268052fa835779184daee063a87895249b45a9ab671d9e",
  "5e1d640e3f1eceb84117515fa0885fb83fc58a1d2ffe7ea0fe7138c2ccf6ec76",
  "3a90b7c53ca6ed5c8f12b5a4b1662fd3ae85803eb9aef62488251c3c638d8207",
  "f3b580e94bb0c69db35ce107b550ad632894820ddcacda9e0982d13094315bac",
  "3cc467cd12c0f2160383c33f9d126aad19b95fe7952f70d414ce485b3fc7c136"
];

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
