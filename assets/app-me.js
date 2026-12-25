// Me, carve.run/profile/ (mockups Me, PhoneMe): your name, what you've
// driven, saved drives, garage, clubs and activity. ?u=<username>: someone
// you've been on a drive with, as profile_view (0047) shows them.
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { avatar, clubMark, draw, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { driveCard, lead, list, roadCard, row, wireCards } from "/assets/app-cards.js?v=2c6cf1135a";
import { pathOf, roads } from "/assets/app-data.js?v=e7a0bda6f4";
import { clubHref, clubsMine } from "/assets/app-shell.js?v=d61f8dbeff";
import { rpc, select, sessionUserId } from "/assets/club-api.js?v=7bd1db9778";
import { foldCopies } from "/assets/saved-words.js?v=051c975fdd";
import { feed, known } from "/assets/app-activity-words.js?v=f1784fc870";
import { cardOf, shareFor } from "/assets/app-saved-words.js?v=f1daffab90";
import { closedCard, closedOf, enter, none, signIn } from "/assets/app-saved-in.js?v=8eeeba4472";
import { carLead, carLine, loadGarage } from "/assets/app-settings-garage.js?v=03287079a6";
import { carName, GARAGE } from "/assets/app-settings-words.js?v=da60ada205";
import { figures, ME, nameOf, since, theirs } from "/assets/app-me-words.js?v=75dc194052";

const box = document.getElementById("me");
const failed = () => null;
const frame = (body) => draw(box, html`<div class="pg-in me">${body}</div>`);
const part = (cls, title, all, body) => html`<section class="part ${cls}"><div class="part-h"><h2 class="h2">${title}</h2>${all ? html`<a class="more" href="${all}" aria-label="${ME.all}: ${title}">${ME.all}</a>` : ""}</div>${body}</section>`;
const top = (p, sub, id) => html`<header class="me-top"><span class="me-av">${avatar({ name: nameOf(p), photo: p.avatar_url, id }, 84)}</span><div><h1 class="h1">${nameOf(p)}</h1>${sub ? html`<span class="sec">${sub}</span>` : ""}</div></header>`;
const cards = (all) => html`<div class="me-n">${all.map(([n, word]) => html`<div class="card"><span class="fig">${n}</span><span class="sec">${word}</span></div>`)}</div>`;
const still = (first, name, sub) => html`<div class="rw">${first}<span class="rw-m"><span class="rw-n">${name}</span>${sub ? html`<span class="rw-s">${sub}</span>` : ""}</span></div>`;
const line_ = (href, first, name, sub) => (href ? row(href, first, name, sub, "") : still(first, name, sub));

// ── Your own ──
const ROUTES = "select=id,name,distance_meters,duration_seconds,origin:origin_route_id,copied_from,photo:payload->photo,opened:payload->>shareToken,follows:payload->>followsShareToken,heights:payload->elevationProfile->metersAboveSea&deleted_at=is.null&order=updated_at.desc&limit=60";
const DRIVES = "select=id,route_id,ended_at,covered:record->covered,meters:record->routeMeters,joined:record->joinedMeters,furthest:record->furthestMeters,name:record->>routeName&order=ended_at.desc&limit=20";
const inside = (ids) => `in.(${ids.map(encodeURIComponent).join(",")})`;

/// The three newest drives and reviews, as Activity has them.
async function newest(drives, reviews, on, byToken, view) {
  const ids = [...new Set([...drives.slice(0, 6), ...reviews.slice(0, 6)].map((x) => x.route_id))];
  if (!ids.length) return [];
  const [rows, gone] = await Promise.all([
    select("routes", `select=id,name,origin_route_id,copied_from,photo:payload->photo,opened:payload->>shareToken,follows:payload->>followsShareToken&id=${inside(ids)}&deleted_at=is.null`).catch(() => []),
    rpc("activity_hidden", { p_limit: 500 }).catch(failed),
  ]);
  const { routes, closed } = known({ drives, reviews, rows, shut: await closedOf(rows, on), view, gone, byToken });
  const clubs = new Map();
  for (const x of on || []) clubs.set(x.route_id, [...(clubs.get(x.route_id) || []), x]);
  return feed({ drives: drives.slice(0, 6), reviews: reviews.slice(0, 6), routes, on: clubs, closed }).slice(0, 3);
}
const PICTURE = { drives: "car", love: "heartf", like: "upf", dislike: "upf" };
const thumb = (i) => html`<span class="me-p${i.rating === "dislike" ? " down" : ""}">${i.hidden ? icon("lock", 20) : url(i.photo) ? html`<img src="${url(i.photo)}" alt="" loading="lazy">` : icon(PICTURE[i.rating || i.kind], 20)}</span>`;

const points = (id) => () => select("routes", `select=line:payload->pathGeometry&id=eq.${encodeURIComponent(id)}`).then((rows) => pathOf({ path: rows?.[0]?.line }));
function savedCard(c) {
  if (c.words != null) return closedCard(c, 170);
  if (c.road) return roadCard({ ...c.road, name: c.name }, { small: true, h: 170 });
  return driveCard({ small: true, h: 170, href: c.href, name: c.name, photo: c.photo, save: c.save, facts: html`${c.place}${c.place ? html`<br>` : ""}${c.figures}`, route: c.drawn ? null : { key: c.id, points: points(c.id) }, share: c.share });
}

async function mine() {
  frame(html`<h1 class="h1">${ME.title}</h1>`);
  box.setAttribute("aria-busy", "true");
  const id = sessionUserId();
  let profile;
  try { profile = (await select("profiles", `id=eq.${encodeURIComponent(id)}&select=id,username,display_name,first_name,last_name,avatar_url,created_at`))?.[0]; } catch (failure) { return wrong(failure, mine); }
  if (!profile) profile = { id, username: "", display_name: "Me" };
  const [view, garage, clubs, rows, on, catalog, drives, reviews] = await Promise.all([
    profile.username ? rpc("profile_view", { p_username: profile.username }).catch(failed) : null, loadGarage().catch(failed), clubsMine().then((c) => c || rpc("clubs_mine").catch(failed)),
    select("routes", ROUTES).catch(failed), rpc("routes_drives").catch(failed), roads(), select("drive_activity", DRIVES).catch(failed),
    select("route_reviews", "select=route_id,rating,note,driven_at&order=driven_at.desc&limit=1000").catch(failed),
  ]);
  const { routes, drives: onDrives } = foldCopies(rows || [], on || []);
  const [items, closed] = await Promise.all([newest(drives || [], reviews || [], on, catalog.byToken, view), closedOf(routes.slice(0, 3), on)]);
  const saved = routes.slice(0, 3).map((r) => {
    if (closed.has(r.id)) return closed.get(r.id);
    const c = cardOf(r, catalog.byToken.get(r.follows) || catalog.byToken.get(r.opened) || null, null);
    return { ...c, share: shareFor(c, onDrives.get(r.id)) };
  });
  box.setAttribute("aria-busy", "false");
  document.title = `${nameOf(profile)} | Carve`;
  const none_ = (words) => html`<p class="me-none">${words}</p>`, LOST = "Couldn’t load this. Reload the page to try again.";
  frame(html`${top(profile, since(profile.created_at), id)}${view ? cards(figures(view.tally, reviews ? reviews.length : (view.reviews || []).length)) : ""}<div class="me-parts">
${part("me-saved", ME.saved, saved.length ? "/saved/" : "", rows === null ? none_(LOST) : saved.length ? html`<div class="g3 swipe">${saved.map(savedCard)}</div>` : list([row("/drives/", lead("heart"), ...ME.noSaved)]))}
<div class="me-two">${part("me-l", ME.garage, "", garage === null ? none_(LOST) : list(garage.length ? garage.map((c, i) => carLine(c, i)) : [row("/settings/#garage", lead("car"), GARAGE.none, GARAGE.noneLine)]))}
${part("me-l", ME.clubs, "", clubs === null ? none_(LOST) : list(clubs.length ? clubs.map((c) => row(clubHref(c), clubMark(c, 44), c.name, c.role === "organizer" ? "Organizer" : "Member", "")) : [row("/clubs/", lead("flag"), ...ME.noClubs)]))}</div>
${part("me-l", ME.activity, items.length ? "/activity/" : "", drives === null && reviews === null ? none_(LOST) : items.length ? list(items.map((i) => line_(i.href, thumb(i), i.title, i.sub))) : none_(ME.noActivity))}</div>`);
  wireCards(box);
}

// ── Someone you've driven with ──
/// Car photos are private: signed for this session.
async function signCars(cars) {
  const paths = cars.map((c) => c.photo_path).filter(Boolean), token = paths.length ? await accessToken().catch(() => null) : null;
  if (!token) return;
  const said = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/garage-photos`, { method: "POST", headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ paths, expiresIn: 3600 }) }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  for (const x of Array.isArray(said) ? said : []) for (const c of cars) if (c.photo_path === x?.path && x.signedURL) c.photo = `${SUPABASE_URL}/storage/v1${x.signedURL}`;
}
async function other(username) {
  frame(html`<h1 class="h1">Profile</h1>`);
  box.setAttribute("aria-busy", "true");
  let p;
  try { p = await rpc("profile_view", { p_username: username }); } catch (failure) { return wrong(failure, () => other(username)); }
  box.setAttribute("aria-busy", "false");
  if (!p) return frame(html`<h1 class="h1">Profile</h1>${none("", ME.hidden)}`);
  if (p.is_me) return mine();
  document.title = `${nameOf(p)} | Carve`;
  const cars = (p.garage || []).filter((v) => v?.make), clubs = (p.clubs || []).filter((c) => c?.name), ahead = p.events_upcoming || [], items = theirs(p);
  await signCars(cars);
  const when = (e) => new Date(e.starts_at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const two = [cars.length && part("me-l", ME.garage, "", list(cars.map((c) => still(carLead(c), carName(c), "")))), clubs.length && part("me-l", ME.clubs, "", list(clubs.map((c) => still(clubMark(c, 44), c.name, c.region_name))))].filter(Boolean);
  frame(html`${top(p, p.username && p.username !== nameOf(p) ? `@${p.username}` : "")}${cards(figures(p.tally, null))}<div class="me-parts">
${two.length ? html`<div class="me-two${two.length === 1 ? " one" : ""}">${two}</div>` : ""}
${ahead.length ? part("me-l", ME.ahead, "", list(ahead.map((e) => still(lead("cal"), e.name, [when(e), e.place].filter(Boolean).join(" · "))))) : ""}
${part("me-l", ME.theirs, "", items.length ? list(items.map((i) => line_(i.href, html`<span class="rw-i${i.down ? " down" : ""}">${icon(i.icon, 21)}</span>`, i.title, i.sub))) : html`<p class="me-none">${ME.nothing}</p>`)}</div>`);
}

function wrong(failure, again) {
  box.setAttribute("aria-busy", "false");
  if (failure?.code === "sign_in") { frame(html`<h1 class="h1">Profile</h1><div data-in></div>`); return signIn(box.querySelector("[data-in]"), { title: failure.message }); }
  frame(html`<h1 class="h1">Profile</h1>${none("", ME.failed, html`<button type="button" class="btn quiet" data-again>${ME.again}</button>`)}`);
  box.querySelector("[data-again]").addEventListener("click", again);
}

const asked = new URLSearchParams(location.search).get("u");
// The menu's Me is lit on your own page, not on someone else's.
if (enter(box, asked ? "" : "me", asked ? "Profile" : ME.title, asked ? ME.signInOther : ME.signIn)) { if (asked) other(asked); else mine(); }
