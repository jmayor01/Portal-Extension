// ============================================================================
// portal-sites.js - THE PORTAL ADDRESSES THE EXTENSION WORKS ON
// ============================================================================
// The addresses are not written anywhere in the source code. An admin keeps
// them in the Admin Panel (Supabase table portal_sites); the server gives
// them only to an activated, enabled machine (check_device), and
// background.js stores them in chrome.storage.local.portalSites as
// [{ key, label, origin }], e.g. { key: "abc", label: "ABC",
// origin: "https://portal.example.com" }.
//
// The content scripts only ever run on those sites (background.js registers
// them there, once the user has allowed access), so a page check only needs
// the path. Cross-site links (region tabs, queue counts) come from this list.
// Loaded first by the content scripts, the popup, the setup page and the
// service worker (importScripts).
// ============================================================================

const PortalSites = (() => {
  const KEY_RE = /^[a-z0-9][a-z0-9-]{0,19}$/;
  const ORIGIN_RE = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/;

  // Keep only well-formed entries, in the order given, without duplicates.
  function normalize(raw) {
    if (!Array.isArray(raw)) return [];
    const seenKeys = new Set();
    const seenOrigins = new Set();
    const out = [];
    raw.forEach((s) => {
      if (!s || typeof s !== "object") return;
      const key = String(s.key || "").trim().toLowerCase();
      const origin = String(s.origin || "").trim().toLowerCase().replace(/\/+$/, "");
      const label = String(s.label || "").trim().slice(0, 40) || key.toUpperCase();
      if (!KEY_RE.test(key) || !ORIGIN_RE.test(origin)) return;
      if (seenKeys.has(key) || seenOrigins.has(origin)) return;
      seenKeys.add(key);
      seenOrigins.add(origin);
      out.push({ key, label, origin });
    });
    return out;
  }

  // "https://portal.example.com" -> "https://portal.example.com/*"
  const matchPattern = (origin) => `${origin}/*`;

  let list = [];

  const ready = new Promise((resolve) => {
    try {
      chrome.storage.local.get(["portalSites"], (data) => {
        list = normalize(data && data.portalSites);
        resolve(list);
      });
    } catch {
      resolve(list);
    }
  });

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.portalSites) list = normalize(changes.portalSites.newValue);
    });
  } catch {
    /* no storage events in this context */
  }

  const here = () =>
    typeof location !== "undefined" && location && location.origin ? location.origin.toLowerCase() : "";

  return {
    ready,
    normalize,
    matchPattern,
    all: () => list.slice(),
    byKey: (key) => list.find((s) => s.key === key) || null,
    byOrigin: (origin) => list.find((s) => s.origin === String(origin || "").toLowerCase()) || null,
    // The site of the page this script runs on (content scripts only).
    current: () => list.find((s) => s.origin === here()) || null,
  };
})();

if (typeof globalThis !== "undefined") globalThis.PortalSites = PortalSites;
