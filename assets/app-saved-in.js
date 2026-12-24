// The top of a page that's only for someone signed in (Saved, Activity,
// Notifications): signed out, today's bar and what to sign in for. And what
// Saved, Me, Activity and New Drive's routes share: which kept club routes are closed.
import { SESSION_KEY, store } from "/assets/carve-session.js?v=9a2cb34985";
import { draw, html } from "/assets/app-ui.js?v=2f69c64595";
import { driveCard } from "/assets/app-cards.js?v=2c6cf1135a";
import { daySpan, dayWords, isoToday, line, roads } from "/assets/app-data.js?v=e7a0bda6f4";
import { mountShell } from "/assets/app-shell.js?v=d61f8dbeff";
import { rpc } from "/assets/club-api.js?v=7bd1db9778";

/// The sign-in's own words, over `box`'s list or in the page's place.
export function signIn(box, { title, line }) {
  draw(box, html`<div class="lst-none"><h2 class="h2">${title}</h2>${line ? html`<p>${line}</p>` : ""}<button type="button" class="btn" data-sign-in>Sign in</button></div>`);
  box.querySelector("[data-sign-in]").addEventListener("click", () => { if (!window.carveSignIn?.({ returnTo: location.pathname + location.search + location.hash })) location.href = "/plan/#sign-in"; });
}
/// → true with the menu on the page; false signed out, with `say` shown under the title.
export function enter(box, key, name, say) {
  if (store.get(SESSION_KEY)?.refresh_token) { mountShell({ key }); return true; }
  import("/assets/site-bar.js?v=c14147a8ac");
  draw(box, html`<div class="pg-in lst"><h1 class="h1">${name}</h1><div data-in></div></div>`);
  signIn(box.querySelector("[data-in]"), say);
  // Signed in from another tab: the page itself.
  window.addEventListener("storage", (e) => { if (e.key === SESSION_KEY && store.get(SESSION_KEY)?.refresh_token) location.reload(); });
  return false;
}
/// Nothing to show, or it didn't load: a heading, a line, one thing to press.
export const none = (title, line = "", act = "") => html`<div class="lst-none">${title ? html`<h2 class="h2">${title}</h2>` : ""}${line ? html`<p>${line}</p>` : ""}${act}</div>`;

// ── A kept club route that's locked or hidden (Route-Access, "The heart on a club route") ──
/// Of these `routes` rows ({ id, follows, origin or origin_route_id, copied_from }), the ones
/// kept or copied from a club drive's route that isn't open to this account:
/// id → { name, drive, href, club, sub, words }, the drive's name, never the
/// route's (`drive`: "" when it isn't known). `on`: what routes_drives said, null when it failed. An
/// organizer's are all open (the server says). No answer for one: its card
/// with no `words`, never its map.
export async function closedOf(rows, on) {
  const drives = new Map((on || []).filter((x) => x.via === "follow").map((x) => [x.route_id, x]));
  // Any copy may be of a club's route, one from a friend's link too.
  const asked = (rows || []).filter((r) => r.follows || r.origin || r.origin_route_id || r.copied_from), out = new Map();
  if (!asked.length) return out;
  // Only a drive still ahead can be locked: route_drive once for each. The rest is routes_hidden's, 100 at a time.
  const since = isoToday("UTC", Date.now() - 864e5), days = new Map();
  for (const r of asked) {
    const d = drives.get(r.id)?.drive;
    if (d && !(d.first_day < since) && !days.has(d.id)) days.set(d.id, rpc("route_drive", { p_share_token: r.follows }).then((a) => a || {}, () => null));
  }
  const lists = Array.from({ length: Math.ceil(asked.length / 100) }, (_, i) => rpc("routes_hidden", { p_ids: asked.slice(i * 100, i * 100 + 100).map((r) => r.id) }));
  const hidden = await Promise.all(lists).then((all) => new Map(all.flat().filter(Boolean).map((h) => [h.id, h])), () => null);
  // Something wasn't said: Carve's own roads at least are open.
  const { byToken } = hidden && on ? { byToken: new Map() } : await roads();
  for (const r of asked) {
    const x = drives.get(r.id), h = hidden?.get(r.id), day = await days.get(x?.drive.id), state = day?.access?.state || "open";
    let words = "";
    if (h || !["open", "locked"].includes(state)) words = "Route Hidden";
    else if (state === "locked") words = day.access.unlocks_at ? `Unlocks ${dayWords(isoToday(day.time_zone, Date.parse(day.access.unlocks_at)))}` : "Route unlocks soon";
    else if (day || (day === undefined && hidden && (on || !r.follows)) || (!x && !h && byToken.has(r.follows))) continue;
    const drive = h?.drive || x?.drive, club = (h?.club || x?.club)?.name || "";
    // Hidden, and not kept from the drive's own link: no page to open.
    const href = h && !x ? "" : r.follows ? `/${encodeURIComponent(r.follows)}` : `/plan/?route=${encodeURIComponent(r.id)}`;
    out.set(r.id, { name: drive?.name || "Saved route", drive: drive?.name || "", href, club, sub: line(club, daySpan(drive?.first_day, drive?.last_day)), words });
  }
  return out;
}
/// Its card: the lock over the blurred map, as on the club's page; no figures, heart or Share.
export const closedCard = (x, h) => driveCard({ small: true, h, href: x.href, name: x.name, facts: x.sub, locked: x.words });
