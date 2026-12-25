// A club drive's day in the planner (club v2's O5; Chris, 11/9 night):
// /plan/?drive=<id>&day=<n>. The planner as it is, with a dark drive bar
// on top (back to the drive, a day switch on drives of more than one day)
// and Done where "Save and get the link" is: Done saves the day's route
// (in place, so its link stays: saveGroupRoute and 0071) and goes back to
// the drive page.
//
// What it opens on: the day's own route; else, with nothing saved for it
// yet, Day N-1's end as its start (Product's prefill, 11/9), or the day's
// meeting place. Unsaved changes are kept in the browser per day.

/// Where a day starts before it has a route: the day before's end (its
/// start again on a loop), else the day's meeting place. → spot or null
export function dayStart(prevPlan, day, n) {
  if (prevPlan) {
    const loops = prevPlan.trip === "roundTrip" || prevPlan.trip === "outAndBack";
    const end = loops ? prevPlan.start : prevPlan.end || prevPlan.waypoints?.[prevPlan.waypoints.length - 1];
    // Its name as the route has it; none, the planner names it (nameSpot),
    // since it becomes the drive link's "meet at" (startName).
    if (end && Number.isFinite(end.lat) && Number.isFinite(end.lon)) return { lat: end.lat, lon: end.lon, label: end.label || "" };
  }
  const p = day?.place;
  if (p && Number.isFinite(p.lat) && Number.isFinite(p.lon)) return { lat: p.lat, lon: p.lon, label: p.name || "Meeting place" };
  return null;
}

/// The club's area for a day with no start: where another day of the drive
/// starts, its first with a route. → { lat, lon } or null
export function nearOf(plans) {
  for (const p of plans) {
    const s = p?.start;
    if (s && Number.isFinite(s.lat) && Number.isFinite(s.lon)) return { lat: s.lat, lon: s.lon };
  }
  return null;
}

/// The day's leave time as the planner's leaveAt (ms, the browser's zone),
/// for the forecast and closures; null when it's gone by or not set.
export function leaveAtOf(day, now = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day?.date || "");
  if (!m) return null;
  const [h, min] = /^\d{1,2}:\d{2}/.test(day.leave || "") ? day.leave.split(":").map(Number) : [9, 0];
  const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), h, min).getTime();
  return at > now ? at : null;
}

/// The bar's day label: "Day 1 · Sat, Dec 12".
/// The bar's line after the drive's name: "· Sat, Dec 12 · meet 8:00 AM, leave 8:30 AM".
export function dayWhen(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day?.date || "");
  const date = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
  const t = (hhmm) => { const x = /^(\d{1,2}):(\d{2})/.exec(hhmm || ""); return x ? `${Number(x[1]) % 12 || 12}:${x[2]} ${Number(x[1]) < 12 ? "AM" : "PM"}` : ""; };
  const times = [t(day?.meet) && `meet ${t(day.meet)}`, t(day?.leave) && `leave ${t(day.leave)}`].filter(Boolean).join(", ");
  return [date, times].filter(Boolean).map((x) => `· ${x}`).join(" ");
}

/// The phone's drive bar (Chris, 11/16, the mock's screen 7): "Sat, Dec 12
/// · meet 8:00 · leave 8:30", the times without AM or PM, in nodes so the
/// times are figures and the date can go when it won't fit.
export function dayWhenShort(day, el) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day?.date || "");
  const date = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
  const t = (hhmm) => { const x = /^(\d{1,2}):(\d{2})/.exec(hhmm || ""); return x ? `${Number(x[1]) % 12 || 12}:${x[2]}` : ""; };
  const parts = [];
  if (date) parts.push(el("span", "dw-date", date));
  for (const [word, at] of [["meet", t(day?.meet)], ["leave", t(day?.leave)]]) {
    if (!at) continue;
    const s = el("span", "dw-time", `${word} `);
    s.append(el("b", "num", at));
    parts.push(s);
  }
  return parts;
}

export function dayChip(day, i) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day?.date || "");
  const date = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
  return date ? `Day ${i + 1} · ${date}` : `Day ${i + 1}`;
}

/// `hooks` from plan.js: { $, el, rpc, userId, planFromPayload, loadPlan,
/// hasDraft, done(href) }. A new drive (1.7.10, /plan/?club=<org>&new;
/// `fresh`: { org, details(), onBack() }): no drive yet, its details from the
/// dialog (drive-details.js); Day 1's Save makes the drive, its days and the
/// route's link at once (drive_create_with_route, 0200), then its route page.
/// → { load, setRoute, back, saved, day, refresh, fresh }
export function initDriveDay({ ids, $, el, rpc, userId, planFromPayload, loadPlan, hasDraft, done, fresh = null }) {
  let drive = null;
  let routes = [];
  let token = null; // the drive's own link (0162), for after Save
  let made = null; // the saved day's route link (a new drive's Day 1), once saved
  const n = ids.day;
  /// A day's club route page (carve.run/<code>), or null with no route yet.
  const dayLink = (k) => {
    const d = (drive?.days || [])[k - 1];
    const r = d && routeOf(d.id);
    return r?.share_token ? `/${encodeURIComponent(r.share_token)}` : null;
  };
  /// ‹ Back: this day's route page, else Day 1's, else the club's home (the
  /// drive page is gone, Chris 12/08).
  const back = () => (fresh ? `/club/?org=${encodeURIComponent(fresh.org)}`
    : dayLink(n) || dayLink(1) || (drive?.org_id ? `/club/?org=${encodeURIComponent(drive.org_id)}` : "/club/"));
  /// Where Save goes (Route-First 12/07, "Done to the day"): the saved day's
  /// route page, the organizer's view, its day pills there; a new drive's is Day 1's.
  const saved = () => (made ? `/${encodeURIComponent(made)}` : back());
  const url = (k) => `/plan/?drive=${encodeURIComponent(ids.id)}&day=${k}`;
  const routeOf = (dayId) => routes.filter((r) => r.day_id === dayId).sort((a, b) => a.position - b.position)[0] || null;

  const dayNo = (r) => (drive.days || []).findIndex((d) => d.id === r.day_id);
  /// Before this day's shared route changes: later days on it get their own copy, notes and all.
  async function apart() {
    const mine = fresh ? null : routeOf(drive.days[n - 1].id);
    const others = mine ? routes.filter((x) => dayNo(x) > n - 1 && x.route_id === mine.route_id) : [];
    if (!others.length) return;
    const { copyNotes, makeReady } = await import("/assets/app-new-drive-routes.js?v=0fe48cd55e");
    for (const x of others) {
      const one = await makeReady({ id: x.route_id, payload: x.payload, from: true }, new Set(), "");
      await rpc("drive_day_routes_set", { p_day_id: x.day_id, p_routes: routes.filter((y) => y.day_id === x.day_id).sort((a, b) => a.position - b.position).map((y) => (y === x ? { route_id: one.rid, share_token: one.token, label: x.label || "" } : { route_id: y.route_id, share_token: y.share_token, label: y.label || "" })) });
      Object.assign(x, { route_id: one.rid, share_token: one.token });
      await copyNotes(mine.route_id, one.rid, true);
    }
  }

  /// The saved route as the planner edits it: yours keeps its id and link;
  /// another organizer's goes through drive_route_update (driveRoute).
  function planOf(r) {
    // Its elevation too: the day's link draws the climb from it.
    const plan = { ...planFromPayload(r.payload || {}), elevationProfile: r.payload?.elevationProfile || null };
    // On another day of this drive too (one link for both, from the 2.0 apps): saving gives this day its own route
    // and link, so the other day stays as it is. Its marker notes come across (notesFrom).
    // The first of them keeps the link people have (apart()).
    if (routes.some((x) => dayNo(x) < dayNo(r) && x.route_id === r.route_id)) return { ...plan, id: null, token: null, ownerId: null, createdAt: null, notesFrom: r.share_token, notesRoute: String(r.route_id).toLowerCase() };
    return r.yours
      ? { ...plan, id: String(r.route_id).toUpperCase(), token: r.share_token, createdAt: r.payload?.createdAt ?? null, ownerId: userId() }
      : { ...plan, id: null, token: null, ownerId: null, createdAt: r.payload?.createdAt ?? null, driveRoute: { id: String(r.route_id).toLowerCase(), token: r.share_token } };
  }

  /// A new drive as its details have it (no ids yet).
  const fromDetails = () => {
    const v = fresh.details();
    return { name: v.name, days: v.days.map((d) => ({ date: d.date, meet: d.meet, leave: d.leave })) };
  };

  async function load() {
    if (fresh) {
      drive = fromDetails();
      routes = [];
      renderBar();
      const leaveAt = leaveAtOf(drive.days[0]);
      if (hasDraft()) return { kept: true };
      loadPlan({ name: "", start: null, leaveAt });
      return { start: false, near: null };
    }
    let face;
    [drive, routes, face] = await Promise.all([rpc("drive_get", { p_drive_id: ids.id }), rpc("drive_routes", { p_drive_id: ids.id }).then((x) => x || []),
      rpc("club_drive", { p_drive_id: ids.id }).catch(() => null)]);
    token = face?.share_token || null;
    const days = drive.days || [];
    const day = days[n - 1];
    if (!day) throw Object.assign(new Error(`This drive has ${days.length === 1 ? "one day" : `${days.length} days`}.`), { code: "no_day" });
    renderBar();
    const leaveAt = leaveAtOf(day);
    // Changes not yet Done stay (the browser's draft for this day).
    if (hasDraft()) return { kept: true };
    const mine = routeOf(day.id);
    if (mine) {
      loadPlan({ ...planOf(mine), leaveAt });
      return { route: true };
    }
    const prev = n > 1 ? routeOf(days[n - 2].id) : null;
    const start = dayStart(prev ? planFromPayload(prev.payload || {}) : null, day, n);
    // Named at Save, start → end (E6-8), not after the drive.
    loadPlan({ name: "", start, leaveAt });
    return { start: !!start, near: start ? null : nearOf(days.map((d) => routeOf(d.id)).filter(Boolean).map((r) => planFromPayload(r.payload || {}))) };
  }

  function renderBar() {
    $("drive-bar").hidden = false;
    document.body.classList.add("drive-day");
    document.title = `${drive.name || "Drive"} | Carve`;
    $("db-back").setAttribute("href", back());
    $("db-name").textContent = drive.name || "Your drive";
    const days = drive.days || [];
    $("db-when").textContent = dayWhen(days[n - 1]);
    const short = $("db-when-short");
    short.classList.remove("no-date");
    short.replaceChildren(...dayWhenShort(days[n - 1], el));
    // Too long for the phone's bar (360 px): the date goes first (Chris, 11/16).
    requestAnimationFrame(() => short.classList.toggle("no-date", short.scrollWidth > short.clientWidth + 1));
    $("route-eyebrow").textContent = `Day ${n} schedule`;
    // A new drive: back to its details (App-Club-Planning §1b, "‹ Details");
    // only Day 1 until it's made, its other days from the route page after.
    if (fresh) {
      $("db-back").textContent = "‹ Details";
      $("db-back").setAttribute("href", "#details");
      $("db-days").hidden = true;
      if (!$("db-back").dataset.fresh) {
        $("db-back").dataset.fresh = "1";
        $("db-back").addEventListener("click", (e) => { e.preventDefault(); fresh.onBack(); });
      }
      return;
    }
    // The day switch as pills above Plan / Import, not in the bar's corner
    // (Chris's E2E 11/30, E3-11: easy to miss there).
    const pills = $("db-days");
    if (!pills.classList.contains("in-panel")) { pills.classList.add("in-panel"); $("intro").before(pills); }
    pills.hidden = days.length < 2;
    $("db-days").replaceChildren(...days.map((d, i) => {
      // "Day 1" (mock v11), its date said to a screen reader and on hover.
      const b = el("button", "db-day");
      // The day's number in Oxanium, "Day" in Figtree (E6-12).
      b.append(`Day ${i + 1}`); // one font (E7-8)
      b.setAttribute("aria-label", dayChip(d, i));
      b.title = dayChip(d, i);
      b.type = "button";
      b.setAttribute("aria-pressed", String(i + 1 === n));
      if (i + 1 !== n) b.addEventListener("click", () => done(url(i + 1)));
      return b;
    }));
    // Once: the bar may be drawn again.
    if (!$("db-back").dataset.wired) {
      $("db-back").dataset.wired = "1";
      $("db-back").addEventListener("click", (e) => { e.preventDefault(); done(back()); });
    }
  }

  /// The day's route name, from the drive (Chris, 11/10: no Name field
  /// here, the drive is named already): the drive's name, "· Day N" with
  /// several days. Set when the route is new; a renamed drive leaves
  /// saved routes' names alone (still open with Chris).
  function routeName() {
    const days = drive?.days || [];
    return days.length > 1 ? `${drive.name || "Drive"} · Day ${n}` : drive?.name || "Drive";
  }

  /// The day's route, set on the drive (its one route a day). A new drive:
  /// made now, with Day 1's route and link, in one call.
  async function setRoute({ route_id, share_token }) {
    if (fresh) {
      const v = fresh.details();
      const p_drive = {
        name: v.name.trim(),
        time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        days: v.days.map((d) => ({ date: d.date, meet: d.meet, leave: d.leave })),
        ...(v.about?.trim() ? { description: v.about.trim() } : {}),
        ...(v.photoUrl ? { photo_url: v.photoUrl } : {}),
        ...(v.regUrl?.trim() ? { registration_url: v.regUrl.trim() } : {}),
      };
      drive = await rpc("drive_create_with_route", { p_org_id: fresh.org, p_drive, p_route_id: route_id, p_share_token: share_token });
      made = share_token;
      return;
    }
    const day = drive.days[n - 1];
    await rpc("drive_day_routes_set", { p_day_id: day.id, p_routes: [{ route_id, share_token, label: "" }] });
    made = share_token;
  }

  /// A name the drive gave its day's route before E6-8 (the drive's, or
  /// "<drive> · Day N"): never typed, so it's renamed at the next save.
  const isDayName = (name) => {
    const d = String(drive?.name || "Drive");
    return name === d || (name.startsWith(`${d} · Day `) && /^\d+$/.test(name.slice(d.length + 7)));
  };

  /// A new drive's details changed (Edit Details, ‹ Details): its bar again.
  function refresh() {
    if (!fresh) return;
    drive = fromDetails();
    renderBar();
  }

  return { load, apart, setRoute, back, saved, routeName, isDayName, refresh, fresh: !!fresh, day: () => drive?.days?.[n - 1] || null,
    drive: () => drive };
}
