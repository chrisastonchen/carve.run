// New Drive's routes on the server: the organizer's saved ones, which a drive
// may use, a route made ready for a day (itself, or the organizer's copy), and
// the names of the ones planned for a drive.
import { insert, myOrgs, rpc, select, sessionUserId, update } from "/assets/club-api.js?v=7bd1db9778";
import { closedOf } from "/assets/app-saved-in.js?v=8eeeba4472";
import { appleDate, newShareToken, routeCopy, routeRow } from "/plan/route-wire.js?v=11";
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { sameRoad, timeAsks, withTime } from "/assets/route-retime.js?v=74343aa4fc";
import { WORDS, copyReason, renames } from "/assets/new-drive-words.js?v=af1bb2bad8";

export const idOf = (v) => String(v || "").toLowerCase();
const PICK = "id,name,origin_route_id,payload";
const pickOf = (r) => ({ id: idOf(r.id), name: r.name || r.payload?.name || "", origin_route_id: r.origin_route_id || null, payload: r.payload || null });

/// These routes of theirs, read in: id → pick. One that's gone isn't there.
export async function readRoutes(ids) {
  const want = [...new Set(ids.map(idOf))].filter(Boolean);
  if (!want.length) return new Map();
  const rows = await select("routes", `select=${PICK}&id=in.(${want.join(",")})&deleted_at=is.null`);
  return new Map((rows || []).map((r) => [idOf(r.id), pickOf(r)]));
}
/// A route's line, for its small map.
export async function lineFor(id) {
  const rows = await select("routes", `select=line:payload->pathGeometry&id=eq.${encodeURIComponent(id)}`);
  return (rows?.[0]?.line || []).map((p) => [Number(p.longitude), Number(p.latitude)]);
}
/// Their saved routes, for Choose a Route; not another club's that's closed to them, or may be (Carve didn't say).
export async function savedRows() {
  const [rows, on] = await Promise.all([select("routes", `select=id,name,distance_meters,duration_seconds,created_at,origin_route_id,copied_from,follows:payload->>followsShareToken&owner_id=eq.${encodeURIComponent(sessionUserId())}&deleted_at=is.null&order=created_at.desc&limit=500`), rpc("routes_drives").catch(() => null)]);
  const closed = await closedOf(rows, on), open = (rows || []).filter((r) => !closed.has(r.id));
  if (!open.length && [...closed.values()].some((x) => !x.words)) throw new Error(WORDS.routesFailed);
  return open;
}

/// The routes on a day of any drive of the clubs they organize; `but`: a drive
/// left out. A failed answer is thrown, never read as none: a route taken for
/// free puts its link on two drives. Only a drive just deleted has none.
export async function routesOnDrives(but = null) {
  const ids = new Set();
  const drives = (await Promise.all((await myOrgs()).map((o) => rpc("org_drives", { p_org_id: o.id })))).flat().filter(Boolean);
  const live = drives.filter((d) => d.id !== but && d.status !== "cancelled" && (d.days || []).some((x) => x.routed));
  for (const list of await Promise.all(live.map((d) => rpc("drive_routes", { p_drive_id: d.id }).catch((failure) => { if (failure.code !== "not_found") throw failure; })))) for (const r of list || []) ids.add(idOf(r.route_id));
  return ids;
}
/// Of these, the ones a drive may use (routes_copy_ok, 0239): the rest are
/// from another club. Null when the server can't say.
export async function copyOk(ids) {
  if (!ids.length) return new Set();
  const got = await rpc("routes_copy_ok", { p_routes: ids.slice(0, 500) }).catch(() => null);
  return Array.isArray(got) ? new Set(got.map(idOf)) : null;
}

/// A day's route made ready for the drive: itself with its live link (one is
/// made if it has none), or, when it's on another drive, was saved from a
/// link or comes from the drive being duplicated, the organizer's copy with
/// its own link. `name`: what a copy of a route Carve named is called.
/// → { rid, token, copy }.
export async function makeReady(pick, onDrives, name) {
  const id = idOf(pick.id);
  const token = newShareToken((n) => crypto.getRandomValues(new Uint8Array(n)));
  if (!pick.from && !copyReason(pick, onDrives)) {
    const live = await select("shares", `select=token&route_id=eq.${encodeURIComponent(id)}&revoked_at=is.null&limit=1`);
    if (live?.[0]?.token) return { rid: id, token: live[0].token, copy: false };
    await insert("shares", [{ token, route_id: id }]);
    return { rid: id, token, copy: false };
  }
  const rid = crypto.randomUUID();
  const made = routeCopy(pick.payload, { id: rid, token, ownerId: sessionUserId(), copiedFrom: id });
  if (!made) throw Object.assign(new Error(WORDS.noRoad), { code: "no_road" });
  const p = made.row.payload;
  if (name && p.autoName && p.autoName === p.name && !p.followsShareToken) made.row.name = p.name = p.autoName = name;
  // A copy is the club's: its maker's leave time and the link it follows stay theirs.
  delete p.leaveAt;
  delete p.followsShareToken;
  delete p.originRouteId;
  await insert("routes", [made.row]);
  try {
    await insert("shares", [{ token, route_id: rid }]);
  } catch (failure) {
    await dropRoute(rid);
    throw failure;
  }
  return { rid, token, copy: true };
}
export const dropRoute = (rid) => update("routes", `id=eq.${rid}`, { deleted_at: new Date().toISOString() }).catch(() => null);
/// The marker notes of a copy (the organizer wrote them); the copy's there whatever they do.
export const copyNotes = (from, to, voice = false) => rpc("route_notes_copy", { p_from: from, p_to: to, p_sources: voice ? ["marker", "voice"] : ["marker"] }).catch(() => null);

/// The routes Carve named for this drive follow its name ("<drive> · Day 2"),
/// once it's saved: only theirs, on no other drive or draft. Nothing's said:
/// the drive is saved either way. `drive`, `draft`: the one being saved.
export async function nameRoutes(form, { drive = null, draft = null } = {}) {
  if (!renames(form).length) return;
  try {
    const [used, drafts] = await Promise.all([routesOnDrives(drive), rpc("drafts_mine", { p_clubs: true })]);
    for (const d of drafts || []) if (d.id !== draft) for (const x of d.plan?.days || []) used.add(idOf(x?.route_id));
    for (const { id, day, name } of renames(form, used)) {
      const route = form.days[day].route;
      const payload = { ...route.payload, name, autoName: name, updatedAt: appleDate() };
      await update("routes", `id=eq.${id}&owner_id=eq.${encodeURIComponent(sessionUserId())}`, { name, payload });
      Object.assign(route, { name, payload });
    }
  } catch { /* its old name stays */ }
}

/// The planner's road and time for an ask (route-retime.js timeAsks); null when it has none.
async function plannedRoad(ask, signal) {
  const token = await accessToken().catch(() => null);
  if (!token) return null;
  const r = await fetch(`${SUPABASE_URL}/functions/v1/planner`, {
    method: "POST", headers: { "content-type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action: "route", ...ask }), signal,
  });
  return r.ok ? (await r.json()).path || null : null;
}

/// A saved drive's routes timed again at their day's date and leave time (Chris, 12/23), as the planner times a
/// day's route (v49). `days`: the ids of the days to do; null, all of them. The road never changes: with no answer
/// on the route's own road, or none in RETIME_MS, the time stays as it was. Nothing's said: the drive is saved
/// either way, and the page goes on after RETIME_MS whatever's still out. Last of a save, so its answer isn't written over (nameRoutes sends the whole route).
const RETIME_MS = 12_000;
export const retimeRoutes = (drive, days = null) => (days && !days.size ? null : Promise.race([askTimes(drive, days), new Promise((done) => setTimeout(done, RETIME_MS + 1000))]));
async function askTimes(drive, days) {
  try {
    const routes = () => rpc("drive_routes", { p_drive_id: drive });
    const [d, rows] = await Promise.all([rpc("drive_get", { p_drive_id: drive }), routes()]);
    const signal = AbortSignal.timeout(RETIME_MS);
    const key = (r) => `${r.day_id} ${idOf(r.route_id)}`;
    const times = new Map();
    await Promise.all((rows || []).map(async (r) => {
      const day = (d?.days || []).find((x) => x.id === r.day_id);
      if (!day?.date || !day.leave || (days && !days.has(day.id))) return;
      for (const ask of timeAsks(r.payload, { date: day.date, time: String(day.leave).slice(0, 5), zone: d.time_zone || null })) {
        const path = await plannedRoad(ask, signal).catch(() => null);
        if (signal.aborted) return;
        if (sameRoad(r.payload, path)) { if (withTime(r.payload, path.durationSeconds)) times.set(key(r), { seconds: path.durationSeconds, was: r.payload.updatedAt }); return; }
      }
    }));
    if (!times.size) return;
    // As each route is now: one changed meanwhile keeps the time that came with its change, up to the write itself for
    // a route of their own (updated_at, set by the server at every change).
    await Promise.all((await routes()).map(async (r) => {
      const time = times.get(key(r)), id = idOf(r.route_id), me = sessionUserId();
      if (!time) return;
      const row = r.yours === false ? r : (await select("routes", `select=payload,updated_at&id=eq.${id}&deleted_at=is.null`))?.[0];
      const payload = row?.payload?.updatedAt === time.was ? withTime(row.payload, time.seconds) : null;
      if (!payload) return;
      // Another organizer's route on the drive: its row is theirs to keep (drive_route_update, 0071).
      if (r.yours === false) return rpc("drive_route_update", { p_route_id: id, p_row: routeRow({ id }, me, payload) }).catch(() => null);
      return update("routes", `id=eq.${id}&owner_id=eq.${encodeURIComponent(me)}&updated_at=eq.${encodeURIComponent(row.updated_at)}`, { duration_seconds: payload.pathDurationSeconds, payload }).catch(() => null);
    }));
  } catch { /* its old time stays */ }
}
