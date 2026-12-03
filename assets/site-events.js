// The website's counted steps for clubs (Plausible, through carve-site.js's
// carveTrack; Chris's go via DevOps, 12/01; Legal's P-31). Each is a name and
// a few fixed words: never an id, a name, an email or anything typed. Not
// counted with Do Not Track / Global Privacy Control or off carve.run
// (carve-site.js decides). carve-site.js is a defer script before the
// page's modules; if it isn't there yet, the step waits for the page's load.

export function count(name, props = {}) {
  try {
    if (window.carveTrack) return void window.carveTrack(name, props);
    window.addEventListener("load", () => { try { window.carveTrack?.(name, props); } catch {} }, { once: true });
  } catch {
    // Counting never gets in the way.
  }
}

/// Opened from the app (?app=1, kept for the tab by club/index.html's first script) or the website.
export function from() {
  try { return sessionStorage.getItem("carve.club.from-app") === "1" ? "app" : "web"; } catch { return "web"; }
}
