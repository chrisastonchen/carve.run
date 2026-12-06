// PAST DRIVES (Chris via DevOps, 12/01, as the app's): one section on Club
// home (organizers) and the club's page (members and guests), in place of
// Past and From the Library. Newest first, each a card in the app's
// Explore card's shape, from the web's own parts: the picture (the drive's
// photo, else its album's first, else the route's map; Chris, as the app),
// the first route's map in its corner (the Worker's /map/<token>.png, as the
// library's thumbnails), share and the heart (hearts.js) over it, the name,
// a grey line and miles · time · climb (0184's climb_meters when there).
//   - A past drive is one card: its name, "Month Year" (its first day's),
//     its routes' figures summed. More than one route: its drive page;
//     one: that route's page.
//   - A library route on no drive is its own card (its page); its grey line
//     empty, as it has no drive date (added_at only orders it, DevOps).
//   - A route on a drive shows only in its drive's card.

import { el, rpc } from "/assets/club-api.js?v=155cf57240";
import { heartButton, wireHearts } from "/assets/hearts.js?v=483a176e86";
import { shareSheet } from "/assets/share-unit.js?v=650f92a055";
import { drivePath, routePage } from "/assets/drive-words.js?v=449171fdf9";
import { signAlbum } from "/assets/photo-upload.js?v=5235892381";
import { monthYear, pastItems, statsLine, totals } from "/assets/club-words.js?v=cb0b9e8cf0";

const TOKEN = /^[A-Za-z0-9]{10}$/;
const SHARE_PATH = "M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7";

/// Where a drive's card goes: its drive page with more than one route, the
/// route's page with one, the drive page with none.
export function driveHref(drive, routes) {
  const tokenOf = (r) => r?.share_token && TOKEN.test(r.share_token) ? r.share_token : null;
  if ((routes || []).length === 1 && tokenOf(routes[0])) return routePage(routes[0].share_token);
  return drive.share_token || drive.token ? drivePath(drive.share_token || drive.token) : `/club/drive/?id=${encodeURIComponent(drive.id)}`;
}

const mapOf = (token) => (token && TOKEN.test(token) ? `/map/${token}.png` : "");

/// The section: `drives` the past drives ({ id?, token|share_token, name,
/// photo_url, first_day }), `routes` the library (club_routes), `sheet` the
/// page's share dialog. Each drive's routes from club_drive (members and
/// organizers; a guest's cards have no figures), its album's first photo
/// where it has no photo of its own.
/// remove(route, button): an organizer's Remove on a route added by link
/// (asked twice, as the library's was), or none.
export function renderPast(list, { drives, routes, sheet, miles = true, member = true, remove = null }) {
  const items = pastItems(drives, routes);
  list.replaceChildren(...items.map((item) => (item.kind === "drive" ? driveCard(item.drive, { sheet, miles, member }) : routeCard(item.route, { sheet, miles, remove }))));
  wireHearts(list);
  return items.length;
}

function card({ href, name, line, stats, picture, inset, heartToken, share }) {
  const li = el("li", "pd-card");
  const a = el("a", "pd-link");
  a.href = href;
  const pic = el("span", "pd-pic");
  pic.setAttribute("aria-hidden", "true");
  const words = el("span", "pd-words");
  words.append(el("b", "pd-name", name), el("span", "pd-line", line || ""), el("span", "pd-stats", stats || ""));
  a.append(pic, words);
  const acts = el("span", "pd-acts");
  const shareBtn = el("button", "heart pd-share");
  shareBtn.type = "button";
  shareBtn.setAttribute("aria-label", `Share ${name}`);
  shareBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SHARE_PATH}"/></svg>`;
  shareBtn.addEventListener("click", (e) => { e.preventDefault(); share(); });
  acts.append(shareBtn);
  if (heartToken) acts.insertAdjacentHTML("beforeend", heartButton(heartToken, name));
  li.append(a, acts);
  paint(pic, picture, inset);
  return { li, pic, words, a };
}

/// The picture, and the route's map in the corner unless the map is the picture.
function paint(box, picture, inset) {
  box.replaceChildren();
  box.classList.toggle("none", !picture);
  if (picture) {
    const img = el("img", "pd-img");
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.src = picture;
    img.addEventListener("error", () => { img.remove(); box.classList.add("none"); }, { once: true });
    box.append(img);
  }
  // The map in the corner's address, on the box too (a map that fails to load takes its picture away).
  if (inset && inset !== picture) box.dataset.inset = inset; else delete box.dataset.inset;
  if (inset && inset !== picture) {
    const small = el("img", "pd-inset");
    small.alt = "";
    small.loading = "lazy";
    small.src = inset;
    small.addEventListener("error", () => small.remove(), { once: true });
    box.append(small);
  }
}

function driveCard(d, { sheet, miles, member }) {
  const name = d.name || "A club drive";
  const link = drivePath(d.share_token || d.token || "");
  const c = card({
    href: d.share_token || d.token ? link : `/club/drive/?id=${encodeURIComponent(d.id)}`,
    name, line: monthYear(d.first_day), stats: "",
    picture: d.photo_url || "", inset: "", heartToken: null,
    share: () => shareSheet(sheet, { title: name, line: monthYear(d.first_day), link: new URL(link, location.origin).href, label: "Drive link", name }),
  });
  c.li.dataset.drive = d.id || d.share_token || d.token || "";
  if (member && d.id) fill(c, d, miles);
  return c.li;
}

/// A drive's routes and album, once asked: the figures, the link, the
/// picture in the app's order, the first route's map and heart.
async function fill(c, d, miles) {
  const full = await rpc("club_drive", { p_drive_id: d.id }).catch(() => null);
  const routes = (full?.days || []).slice().sort((a, b) => a.position - b.position).flatMap((x) => (x.routes || []));
  c.words.querySelector(".pd-stats").textContent = statsLine(totals(routes), miles);
  c.a.href = driveHref({ ...d, share_token: full?.share_token || d.share_token || d.token }, routes);
  const firstMap = mapOf(routes[0]?.share_token);
  let picture = d.photo_url || full?.photo_url || "";
  if (!picture) picture = await albumFirst(d.id).catch(() => "");
  paint(c.pic, picture || firstMap, firstMap);
  if (routes[0]?.share_token && TOKEN.test(routes[0].share_token)) {
    c.li.querySelector(".pd-acts").insertAdjacentHTML("beforeend", heartButton(routes[0].share_token, c.words.querySelector(".pd-name").textContent));
    wireHearts(c.li);
  }
}

async function albumFirst(driveId) {
  const album = await rpc("drive_album", { p_drive_id: driveId, p_token: null });
  const first = (album?.photos || []).find((p) => p.url || p.path);
  if (!first) return "";
  if (first.url) return first.url;
  const signed = await signAlbum([first.path]);
  return signed[first.path] || "";
}

function routeCard(r, { sheet, miles, remove }) {
  const name = r.name || "A route";
  const token = r.share_token && TOKEN.test(r.share_token) ? r.share_token : null;
  const map = mapOf(token);
  // Its own photo or its Wikimedia one, else its map (as the library's).
  const picture = (r.photo?.url && r.photo.source !== "drive" ? r.photo.url : "") || map;
  const href = token ? routePage(token) : "#";
  const c = card({
    href, name, line: "", stats: statsLine(totals([r]), miles), picture, inset: map, heartToken: token,
    share: () => token && shareSheet(sheet, { title: name, line: "", link: new URL(href, location.origin).href, label: "Route link", name }),
  });
  c.li.dataset.route = String(r.route_id || "").toLowerCase();
  if (remove && r.added === "link") {
    const b = el("button", "textlink cv-remove pd-remove", "Remove");
    b.type = "button";
    remove(r, b);
    c.li.append(b);
  }
  return c.li;
}
