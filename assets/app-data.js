// What the 2.0 pages share besides drawing: figures and dates as the
// mockups write them, the road catalog, and this browser's own lists
// (recently viewed, recent searches). Node-safe: nothing here touches the
// page until it's called (scripts/plan-tests/app-data.test.mjs).
import { APPS_2_0 } from "/plan/club-flags.js?v=8";

const lang = () => (typeof navigator === "undefined" ? "en-US" : navigator.language || "en-US");
/// Miles for the US, UK, Liberia and Myanmar, as route-wire.js usesMiles.
export function inMiles(locale = lang()) {
  const region = String(locale).split(/[-_]/)[1]?.toUpperCase();
  return region ? ["US", "GB", "LR", "MM"].includes(region) : /^en/i.test(locale);
}

// ── Reviews ──
/// Whether someone sees other people's reviews: everyone once the 2.0 apps are
/// out, a club's organizers their club's before that too. Their own, always.
export const othersShown = (organizer = false, apps = APPS_2_0) => apps || organizer;

// ── Figures ──
/// "28 mi" (whole; under one, a tenth).
export function distance(meters, miles = inMiles()) {
  const n = (Number(meters) || 0) / (miles ? 1609.344 : 1000);
  return `${n > 0 && n < 1 ? n.toFixed(1) : Math.round(n).toLocaleString("en-US")} ${miles ? "mi" : "km"}`;
}
/// "1h 17m", "42 min" (time-words.js driveTime).
export function duration(seconds) {
  const m = Math.max(1, Math.round((Number(seconds) || 0) / 60));
  return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
}
/// "3.4K ft", "4.0K ft", "850 ft": from 1,000 down to the 100, one decimal
/// always (the mockups; time-words.js climbText drops the ".0").
export function climb(feet, miles = inMiles()) {
  const n = Math.max(0, Math.round(miles ? Number(feet) || 0 : (Number(feet) || 0) * 0.3048));
  const unit = miles ? "ft" : "m";
  return n < 1000 ? `${n} ${unit}` : `${(Math.floor(n / 100) / 10).toFixed(1)}K ${unit}`;
}

// ── Dates and times (a drive's day is the day where it is) ──
const utc = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3])) : null; };
const words = (date, options) => date.toLocaleDateString("en-US", { timeZone: "UTC", ...options });
/// "Sat, Dec 26" for "2026-12-26".
export function dayWords(iso) { const d = utc(iso); return d ? words(d, { weekday: "short", month: "short", day: "numeric" }) : ""; }
/// "Dec 26".
export function shortDay(iso) { const d = utc(iso); return d ? words(d, { month: "short", day: "numeric" }) : ""; }
/// "Sat, Dec 26 – Sun, Dec 27", or the one day.
export function daySpan(from, to) { return !to || to === from ? dayWords(from) : `${dayWords(from)} – ${dayWords(to)}`; }
/// "8:00 AM" for "08:00".
export function clock(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  if (!m) return "";
  const h = +m[1];
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}
/// Today as "2026-12-21", in a time zone (this browser's without one).
export function isoToday(zone, now = Date.now()) {
  const f = (timeZone) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  try { return f(zone || undefined); } catch { return f(undefined); }
}
const daysFrom = (from, to) => Math.round((utc(to) - utc(from)) / 86400000);
/// A day looking back: "today", "yesterday", "Saturday" within the week, "Dec 5".
export function drivenDay(date, today = isoToday()) {
  if (!utc(date)) return "";
  const back = daysFrom(date, today);
  if (back <= 0) return "today";
  if (back === 1) return "yesterday";
  return back < 7 ? words(utc(date), { weekday: "long" }) : shortDay(date);
}
/// "just now", "5m ago", "3h ago", "2d ago", then the date.
export function ago(iso, now = Date.now()) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  if (m < 10080) return `${Math.floor(m / 1440)}d ago`;
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
/// "11d 21h", "3h 20m", "12m", "0m" at the reveal (the app's countdown).
export function countdown(until, now = Date.now()) {
  const m = Math.max(0, Math.ceil((Date.parse(until) - now) / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m % 60}m`;
}
/// "28 mi · Sat, Dec 26 · Meet 8:00 AM", without what isn't known.
export const line = (...parts) => parts.filter(Boolean).join(" · ");

// ── The road catalog (roads.json: Explore's list), by link and by address ──
let catalog = null;
/// { list, byToken, bySlug }; each { token, slug, name, place, miles, minutes, bends, feet, road, photo }.
export function roads() {
  catalog ||= fetch("/drives/roads.json").then((r) => (r.ok ? r.json() : [])).catch(() => []).then((list) => {
    const all = (Array.isArray(list) ? list : []).map((r) => ({ token: r.t, slug: r.s, name: r.n, place: r.p || "", miles: r.m || 0, minutes: r.min || 0, bends: r.b || 0, feet: r.c || 0, road: r.r || "", photo: r.i || "", ends: r.e || [] }));
    if (!all.length) catalog = null;
    return { list: all, byToken: new Map(all.map((r) => [r.token, r])), bySlug: new Map(all.map((r) => [r.slug, r])) };
  });
  return catalog;
}
export const meters = (miles) => miles * 1609.344;

/// A line of points from its encoded form: [lon, lat] each.
export function decode(text) {
  const out = [];
  let i = 0, lat = 0, lon = 0;
  const next = () => { let shift = 0, value = 0, byte; do { byte = text.charCodeAt(i++) - 63; value |= (byte & 31) << shift; shift += 5; } while (byte >= 32); return value & 1 ? ~(value >> 1) : value >> 1; };
  while (i < (text || "").length) { lat += next(); lon += next(); out.push([lon / 1e5, lat / 1e5]); }
  return out;
}
/// A route's saved line (payload.pathGeometry) or its stops (each at its `location`), as [lon, lat] points.
export function pathOf(payload) {
  const at = (w) => { const p = w?.location ?? w; return [Number(p?.longitude ?? p?.lon), Number(p?.latitude ?? p?.lat)]; };
  const good = ([x, y]) => Number.isFinite(x) && Number.isFinite(y);
  const path = (payload?.path || payload?.pathGeometry || []).map(at).filter(good);
  return path.length > 1 ? path : (payload?.allWaypoints || payload?.waypoints || []).map(at).filter(good);
}

/// A route's climb in feet, as the apps count it: a rise once it's 3 m.
export function climbOf(payload) {
  const heights = (payload?.elevationProfile?.metersAboveSea || []).filter((h) => typeof h === "number");
  let from = heights[0], up = 0;
  for (const h of heights) { if (h - from >= 3) { up += h - from; from = h; } else if (h - from <= -3) from = h; }
  return up * 3.28084;
}

/// A picture as the server gives one (a drive's `picture`, club_card_picture 0253; a route's `photo`) → { src, path, inset }.
/// `src`: its address, one of this site's without the domain. `path`: a private album photo, to sign first
/// (photo-upload.js signAlbum), with no src. `inset`: the route's small map goes in its corner; not over the map itself.
export function pictureFrom(picture) {
  const p = typeof picture === "string" ? { url: picture } : picture || {};
  const inset = p.inset !== false;
  if (p.source === "album" && p.path) return { src: "", path: p.path, inset };
  if (p.source === "map" && p.map_token) return { src: `/map/${encodeURIComponent(p.map_token)}.png`, path: "", inset };
  return { src: typeof p.url === "string" ? p.url.replace(/^https:\/\/carve\.run(?=\/)/, "") : "", path: "", inset };
}

// ── This browser's own lists, for the account signed in; cleared on sign-out (carve-site.js) ──
export const RECENT_KEY = "carve.recent"; // { for: account, viewed: [...], searched: [...] }
const kept = (key) => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } };
const account = () => kept("carve.plan.session")?.user?.id || "";
const read = () => { const all = kept(RECENT_KEY) || {}; return all.for && all.for !== account() ? {} : all; };
const write = (value) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify({ ...value, for: account() })); } catch { /* private mode */ } };
export const viewed = () => (Array.isArray(read().viewed) ? read().viewed : []);
/// A drive or road page opened: { href, name, photo, meters, feet }, with `path` for an album photo (its address lasts an hour); the newest 20.
export function sawPage(item) {
  if (!item?.href || !item.name) return;
  const all = read();
  write({ ...all, viewed: [item, ...viewed().filter((v) => v.href !== item.href)].slice(0, 20) });
}
export const searched = () => (Array.isArray(read().searched) ? read().searched : []);
export function keepSearch(words_) {
  const q = String(words_ || "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (q.length < 2) return;
  write({ ...read(), searched: [q, ...searched().filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, 10) });
}
export function dropSearch(q) { write({ ...read(), searched: q == null ? [] : searched().filter((s) => s !== q) }); }
