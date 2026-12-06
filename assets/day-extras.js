// A club drive's day link, for anyone with it (Chris, 11/10–11): the
// day's weather along the route at its meet time, the weather warnings and
// the apps' road-card rows within 7 days; seasonal closures and pavement
// from the catalog any day to come; the traffic check's detours and
// drivers' hazard reports today or tomorrow. Nothing applies, nothing
// shows. Plain route links (no club drive) get none of it.
// The rules and words are day-words.js's, the apps'.

import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9c9566882f";
import {
  alertRows, catalogRoads, catalogRows, clock, daysAhead, degrees, forecastChanges, fractionOf, hazardRows, hourlyRows,
  label, nearest, ordered, shows, stretches, units, zonedInstant,
} from "/assets/day-words.js?v=fa3c08a5f0";
import { dayHeadline } from "/assets/club-words.js?v=cb0b9e8cf0";
import { applyLook } from "/assets/club-look.js?v=410a150516";
import { dayLabel as dateChip, drivePath, routePage } from "/assets/drive-words.js?v=449171fdf9";
import { ALBUM_UI, ROUTE_APEX_UI } from "/plan/club-flags.js?v=6";

// The token as /r/ reads it (carve.run/<token>, /r/<token>, /r/?t=), or ?k=.
const segments = location.pathname.split("/").filter(Boolean);
const params = new URLSearchParams(location.search);
const token = [segments[0] === "r" ? segments[1] : segments.length === 1 ? segments[0] : null, params.get("t"), params.get("k")]
  .find((t) => /^[A-Za-z0-9]{10}$/.test(t || ""));
const imperial = /-US$|^en$/i.test(navigator.language || "en-US");
const U = units(imperial), T = degrees(imperial);
const MOST_POINTS = 12;

async function rpc(name, body) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
const json = (url) => fetch(url, { cache: "default" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

/// The route's row (route-view.js fetches it), as soon as there is one.
const routeRow = () => new Promise((done) => {
  if (window.carveRouteRow) return done(window.carveRouteRow);
  window.addEventListener("carve:row", (e) => done(e.detail || null), { once: true });
  setTimeout(() => done(window.carveRouteRow || null), 15000);
});

/// The country WeatherKit's warnings are asked for, roughly from where the
/// route starts; none outside these, and the function asks without.
function countryAt({ lat, lon }) {
  if (lat > 24 && lat < 49.4 && lon > -125 && lon < -66) return "US";
  if (lat > 51 && lat < 72 && lon > -170 && lon < -129) return "US";
  if (lat > 18.5 && lat < 22.5 && lon > -161 && lon < -154) return "US";
  if (lat > -44 && lat < -10 && lon > 112 && lon < 154) return "AU";
  if (lat > -48 && lat < -34 && lon > 166 && lon < 179) return "NZ";
  return null;
}

async function weather(list, at, zone) {
  // Up to twelve places along it, evenly; each stretch takes its area's.
  const step = Math.max(1, Math.ceil(list.length / MOST_POINTS));
  const points = list.filter((_, i) => i % step === 0).slice(0, MOST_POINTS - 1).concat(list[list.length - 1]).map((s) => ({ lat: s.at.lat, lon: s.at.lon }));
  const country = countryAt(points[0]);
  const response = await fetch(`${SUPABASE_URL}/functions/v1/weather`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ points, at: new Date(at).toISOString(), timeZone: zone || "UTC", ...(country ? { countryCode: country } : {}) }),
  });
  if (!response.ok) return null;
  const data = await response.json();
  const areas = (data?.areas || []).map((a) => ({ ...a, hours: (a.hours || []).map((h) => ({ ...h, date: Date.parse(h.date) })) }));
  if (!areas.length) return null;
  const areaOf = (p) => areas.reduce((best, a) => ((a.lat - p.lat) ** 2 + (a.lon - p.lon) ** 2 < (best.lat - p.lat) ** 2 + (best.lon - p.lon) ** 2 ? a : best));
  return { list: list.map((s) => ({ ...s, hours: areaOf(s.at).hours })), alerts: areas.flatMap((a) => a.alerts || []) };
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function draw({ when, forecast, rows }) {
  const card = document.querySelector(".rv .scroll");
  if (!card || (!forecast.length && !rows.length)) return;
  const section = el("section", "sect dx");
  section.id = "dx";
  section.append(el("h2", "", `On ${when}`));
  if (forecast.length) {
    const list = el("ul", "dx-weather");
    list.setAttribute("aria-label", "Weather along the way");
    for (const m of forecast) {
      const li = el("li");
      li.append(el("b", "", m.name), el("span", "", `${clock(m.passAt, m.zone)} · ${label(m.hour.condition)} · ${T(m.hour.temperatureCelsius)}${m.hour.precipitationChance >= 0.2 ? ` · ${Math.round(m.hour.precipitationChance * 100)}% rain` : ""}`));
      list.append(li);
    }
    section.append(list);
  }
  if (rows.length) {
    const list = el("ul", "dx-rows");
    list.setAttribute("aria-label", "Road conditions");
    for (const r of rows) {
      const li = el("li", `dx-row ${r.severity}`);
      li.append(el("b", "", r.title));
      if (r.detail) li.append(el("span", "", r.detail));
      if (r.url) { const a = el("a", "", "Read it"); a.href = r.url; a.rel = "noopener"; a.target = "_blank"; li.append(a); }
      list.append(li);
    }
    section.append(list);
  }
  // WeatherKit's attribution, wherever its data shows.
  if (forecast.length || rows.some((r) => r.fromWeather)) {
    const src = el("p", "dx-src", "Weather from ");
    const a = el("a", "", "Apple Weather");
    a.href = "https://weatherkit.apple.com/legal-attribution.html";
    a.rel = "noopener";
    src.append(a);
    section.append(src);
  }
  card.insertBefore(section, card.querySelector(".rv-links"));
  window.carveDayExtras = { forecast: forecast.length, rows: rows.map((r) => r.title) };
}

/// Whose drive and which day, above the route's name (Chris, 11/11); a
/// tap to the drive's page (Chris, 11/30: a drive's route says so, its
/// drive a tap away; day-link.js has the drive's link).
async function drawHeadline(drive) {
  const line = dayHeadline(drive);
  if (!line) return;
  const title = document.querySelector(".rv .rv-head h1");
  if (!title || document.getElementById("dx-day")) return;
  const p = el("p", "dx-day");
  p.id = "dx-day";
  const link = await (window.carveDayLink || Promise.resolve(null)).catch(() => null);
  if (link?.token) {
    const a = el("a", "dx-day-link", line);
    a.href = drivePath(link.token, link.day);
    p.append(a);
  } else p.textContent = line;
  title.before(p);
}

/// A drive's day opened from the drive page (Open route, &route=1; Product's
/// E3-17, Chris's E2E 11/30): "‹ <drive>" back to the drive page on this day,
/// and the days' pills, each to its own route page (one with no route yet
/// greyed, not a link), this one picked. In the headline's place.
async function drawDayNav(link) {
  const title = document.querySelector(".rv .rv-head h1");
  if (!title || document.getElementById("dx-nav")) return;
  let view = null;
  try { view = await rpc("drive_view", { p_token: link.token }); } catch {}
  // The club's colours, as its drive and club pages (Chris's E2E 11/30, E7-2).
  if (view?.club) applyLook(view.club);
  // One edit, Edit route at the foot (E7-4): no ✎ Edit by the name.
  document.documentElement.classList.add("club-day-route");
  // The drive's organizers edit this day in the drive's planner, its bar and
  // days with it (QA's S3, 12/01: it opened the plain route editor). Marked,
  // so route-view.js's owner foot leaves it, whichever runs first.
  const foot = document.querySelector(".foot.quiet a");
  if (foot && view?.role === "organizer" && view.drive?.id) {
    foot.textContent = "Edit route";
    foot.href = `/plan/?drive=${encodeURIComponent(view.drive.id)}&day=${link.day || 1}`;
    foot.dataset.clubDay = "1";
  }
  const nav = el("nav", "dx-nav");
  nav.id = "dx-nav";
  nav.setAttribute("aria-label", "The drive's days");
  const back = el("a", "dx-back", `‹ ${view?.drive?.name || "The drive"}`);
  back.href = drivePath(link.token, link.day);
  nav.append(back);
  const days = view?.days || [];
  if (days.length > 1) {
    const pills = el("div", "dx-days");
    days.forEach((d, i) => {
      const text = `Day ${i + 1}${d.date ? ` · ${dateChip(d.date)}` : ""}`;
      const t = d.routes?.[0]?.share_token;
      const pill = t && i + 1 !== link.day ? el("a", "dx-pill") : el("span", `dx-pill${t ? " on" : " off"}`);
      // "Day N" only, in Figtree (E7-8/E7-9).
      pill.append(`Day ${i + 1}`);
      if (d.date) pill.title = dateChip(d.date);
      if (t && i + 1 !== link.day) pill.href = routePage(t);
      if (i + 1 === link.day) pill.setAttribute("aria-current", "page");
      if (!t) pill.setAttribute("aria-label", `${text}, no route yet`);
      pills.append(pill);
    });
    nav.append(pills);
  }
  (title.closest(".rv-head") || title).before(nav);
}

/// The drive's words and its album, for anyone with the link (Chris via
/// Product, 11/25-26; 0141's drive_album by the day's token): About this
/// drive under the headline when the organizer wrote one; the Album at the
/// panel's foot, with + Add photos for anyone signed in (0142), Sign in to
/// add photos for a visitor. A server without 0141: neither shows.
async function drawAlbum() {
  const scroll = document.querySelector(".rv .scroll");
  if (!scroll || document.getElementById("dx-album")) return;
  if (!document.querySelector('link[href^="/assets/club-refresh.css?v=94d0f546eb"]')) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/assets/club-refresh.css?v=94d0f546eb";
    document.head.append(css);
  }
  // Albums off (phase 1): About this drive only, from drive_album's read.
  if (!ALBUM_UI) return drawAbout(await rpc("drive_album", { p_drive_id: null, p_token: token }));
  const sec = el("section", "dx-album dv-album-sec");
  sec.id = "dx-album";
  const head = el("div", "dv-head");
  head.append(el("h2", "dv-lbl", "Album"));
  const add = el("button", "go dv-add", "+ Add photos");
  add.type = "button";
  add.hidden = true;
  head.append(add);
  const body = el("div");
  const file = el("input");
  file.type = "file";
  file.accept = "image/*";
  file.multiple = true;
  file.hidden = true;
  sec.append(head, body, file);
  const links = scroll.querySelector(".rv-links");
  if (links) links.before(sec); else scroll.append(sec);
  const { renderAlbum } = await import("/assets/drive-album.js?v=138e26112c");
  // Read only for the club (0160): a non-member's not_found leaves no section.
  let read = false;
  await renderAlbum({ box: body, add, file, where: { token }, onState: (album) => { read = true; drawAbout(album); } });
  if (!read || !body.childElementCount) sec.remove();
}

/// About this drive under the headline, when the organizer wrote one.
function drawAbout(album) {
  const text = String(album?.description || "").trim();
  if (!text || document.getElementById("dx-about")) return;
  const about = el("section", "dx-about");
  about.id = "dx-about";
  about.append(el("h2", "dv-lbl", "About this drive"), ...text.split(/\n\s*\n/).map((para) => el("p", "", para.trim())));
  const title = document.getElementById("dx-day") || document.querySelector(".rv .rv-head h1");
  (title?.closest(".rv-head") || title)?.after(about);
}

async function start() {
  if (!token) return;
  let drive = null;
  try { drive = await rpc("route_drive", { p_share_token: token }); } catch { return; }
  if (!drive?.day_date) return;
  // Opened from the drive page (&route=1): the day's own only, with the
  // days to move between (E3-17); the drive's (About, the album, the Apex
  // card) are on the drive page.
  const link = params.has("route") ? await (window.carveDayLink || Promise.resolve(null)).catch(() => null) : null;
  if (link?.token) drawDayNav(link).catch(() => {});
  else {
    drawHeadline(drive);
    // The album is the club's (0160: members only): signed out, not asked.
    if (await accessToken().catch(() => null)) drawAlbum().catch(() => {});
    // No join step here (Chris, 11/30): the drive page's cover, once per
    // drive, is the only join prompt; Open route comes from there.
    // Apex on this route, free from the club (board A1), when it's switched on.
    if (ROUTE_APEX_UI) import("/assets/apex-card.js?v=a43e09e78f").then((m) => m.drawApexCard(token, drive.time_zone)).catch(() => {});
  }
  const zone = drive.time_zone || "UTC";
  const ahead = daysAhead(drive.day_date, zone);
  const what = shows(ahead);
  if (!what.season) return;
  const row = await routeRow();
  const p = row?.payload || {};
  const path = (p.pathGeometry || []).map((q) => ({ lat: q.latitude, lon: q.longitude }));
  if (path.length < 2) return;
  const leave = zonedInstant(drive.day_date, drive.leave || drive.meet || "09:00", zone);
  const seconds = row.duration_seconds || p.pathDurationSeconds || 0;
  const list = stretches(path, (f) => leave + f * seconds * 1000);
  const places = [
    { fraction: 0, name: drive.start_name || p.startName || "" },
    ...(p.waypoints || []).filter((w) => w.type === "stop" && w.location && (w.label || "").trim())
      .map((w) => ({ fraction: fractionOf({ lat: w.location.latitude, lon: w.location.longitude }, path), name: w.label.trim() })),
    { fraction: 1, name: p.endName || "" },
  ].filter((x) => x.name);
  const month = Number(String(drive.day_date).slice(5, 7));

  const [catalog, traffic, hazards, sky] = await Promise.all([
    json("/drives/area.json"),
    what.live ? json("/drives/traffic.json") : null,
    what.live ? rpc("hazards_on_route", { p_share_token: token }).catch(() => []) : [],
    what.weather ? weather(list, Math.max(leave, Date.now()), zone).catch(() => null) : null,
  ]);
  const rows = [];
  if (sky) rows.push(...[...alertRows(sky.alerts), ...hourlyRows(sky.list, places, U, T, zone)].map((r) => ({ ...r, fromWeather: true })));
  rows.push(...catalogRows(catalogRoads(path, catalog?.drives || []), { month, live: what.live, flagged: traffic?.flagged || {} }));
  if (what.live) rows.push(...hazardRows(Array.isArray(hazards) ? hazards : [], path, places, zone));

  let forecast = [];
  if (sky) {
    const markers = places.map((pl) => {
      const s = sky.list.reduce((a, b) => (Math.abs(b.fraction - pl.fraction) < Math.abs(a.fraction - pl.fraction) ? b : a));
      return { name: pl.name, passAt: s.passAt, zone, hour: nearest(s.hours, s.passAt) };
    }).filter((m) => m.hour);
    forecast = forecastChanges(markers);
  }
  const when = new Date(zonedInstant(drive.day_date, "12:00", zone)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: zone });
  draw({ when, forecast, rows: ordered(rows) });
}

start();
