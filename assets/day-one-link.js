// Where a club drive's link goes (1.7.10; Route-First "Deprecating /drive
// pages", DevOps 12/07: Club home first): Day 1's route link, carve.run/<code>,
// the club route page; never the drive page, which is going.

import { linkRpc } from "/assets/club-api.js?v=7bd1db9778";

const TOKEN = /^[A-Za-z0-9]{10}$/;

/// Day 1's route link from a drive's days (club_drive's: each day's
/// position, date and routes), or null when Day 1 has no route (or it's
/// hidden from this viewer).
export function dayOneFromDays(days) {
  const first = (days || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || String(a.date || "").localeCompare(String(b.date || "")))[0];
  const r = (first?.routes || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0];
  return r?.share_token && TOKEN.test(r.share_token) ? `/${r.share_token}` : null;
}

/// The same from Club home's own data: drive_get's days and drive_routes'
/// rows (each with its day_id). → the link, or null.
export function dayOneFromRoutes(drive, routes) {
  const first = (drive?.days || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || String(a.date || "").localeCompare(String(b.date || "")))[0];
  const r = (routes || []).filter((x) => first && x.day_id === first.id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0];
  return r?.share_token && TOKEN.test(r.share_token) ? `/${r.share_token}` : null;
}

/// A link that has only the drive's own token: its href as it is now (the
/// Worker sends /drive/<token> on from release day), then Day 1's route link
/// once Carve says (drive_link_route, 0202; anyone may ask).
export function toDayOne(a, driveToken) {
  if (!a || !driveToken) return;
  linkRpc("drive_link_route", { p_token: driveToken })
    .then((r) => { if (r?.share_token && TOKEN.test(r.share_token)) a.href = `/${r.share_token}`; })
    .catch(() => {});
}

/// The drive's route link for a day (Day 1 unless `day`; that day if it has a
/// route, else Day 1, else the first day that has one: drive_link_route), from
/// the drive's id or its own token; null when no day has a route, or on any
/// failure. For the old drive pages' redirects (Chris 12/08: deprecated).
export async function dayLinkOf(driveIdOrToken, day = null) {
  if (!driveIdOrToken) return null;
  const r = await linkRpc("drive_link_route", day ? { p_token: driveIdOrToken, p_day: day } : { p_token: driveIdOrToken }).catch(() => null);
  return r?.share_token && TOKEN.test(r.share_token) ? `/${r.share_token}` : null;
}
