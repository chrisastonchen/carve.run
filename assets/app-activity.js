// Activity, carve.run/activity/ (board Activity): your own drives and your
// reviews, newest first, as the apps' Activity. No maps, and the line that
// was driven is never asked for.
import { draw, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { list, pills, row } from "/assets/app-cards.js?v=5e60585eac";
import { roads } from "/assets/app-data.js?v=e7a0bda6f4";
import { rpc, select, sessionUserId } from "/assets/club-api.js?v=7bd1db9778";
import { closedOf, enter, none, signIn } from "/assets/app-saved-in.js?v=5a04824947";
import { ACTIVITY, PICKS, feed, known, picked } from "/assets/app-activity-words.js?v=f1784fc870";

const box = document.getElementById("activity");
const PAGE = 50;
const state = { items: [], pick: "all", shown: PAGE };
const at = (sel) => box.querySelector(sel);

const PICTURE = { drives: "car", love: "heartf", like: "upf", dislike: "upf" };
const picture = (i) => html`<span class="ac-p ${i.rating || ""}">${i.hidden ? icon("lock", 20) : url(i.photo) ? html`<img src="${url(i.photo)}" alt="" loading="lazy">` : icon(PICTURE[i.rating || i.kind], 20)}</span>`;
const item = (i) => (i.href ? row(i.href, picture(i), i.title, i.sub, "") : html`<div class="rw">${picture(i)}<span class="rw-m"><span class="rw-n">${i.title}</span><span class="rw-s">${i.sub}</span></span></div>`);

function paint() {
  const all = picked(state.items, state.pick);
  draw(at("#ac-list"), all.length
    ? html`${list(all.slice(0, state.shown).map(item))}${all.length > state.shown ? html`<button type="button" class="btn line" data-more>${ACTIVITY.more}</button>` : ""}`
    : none("", state.pick === "reviews" ? ACTIVITY.reviews : ACTIVITY.drives));
}

const inside = (ids) => `in.(${ids.map(encodeURIComponent).join(",")})`;
/// What's known of the routes driven or reviewed: this account's own rows,
/// and for one that was never saved, its name and link as the profile has them.
async function routesOf(drives, reviews, on, gone, byToken) {
  const ids = [...new Set([...drives, ...reviews].map((x) => x.route_id))];
  const batches = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
  const rows = (await Promise.all(batches.map((some) => select("routes", `select=id,name,origin_route_id,copied_from,photo:payload->photo,opened:payload->>shareToken,follows:payload->>followsShareToken&id=${inside(some)}&deleted_at=is.null`).catch(() => [])))).flat().filter(Boolean);
  const own = new Set(rows.map((r) => r.id));
  const profile = async () => {
    const me = await select("profiles", `id=eq.${encodeURIComponent(sessionUserId())}&select=username`);
    return me?.[0]?.username ? rpc("profile_view", { p_username: me[0].username }) : null;
  };
  const [shut, view] = await Promise.all([closedOf(rows, on), ids.some((id) => !own.has(id)) ? profile().catch(() => null) : null]);
  return known({ drives, reviews, rows, shut, view, gone, byToken });
}

const DRIVES = "select=id,route_id,ended_at,covered:record->covered,meters:record->routeMeters,joined:record->joinedMeters,furthest:record->furthestMeters,name:record->>routeName&order=ended_at.desc&limit=1000";
async function load() {
  const list_ = at("#ac-list");
  draw(list_, html``);
  box.setAttribute("aria-busy", "true");
  const failed = (failure) => failure;
  const [drives, reviews, on, gone, catalog] = await Promise.all([
    select("drive_activity", DRIVES).catch(failed), select("route_reviews", "select=route_id,rating,note,driven_at&order=driven_at.desc&limit=1000").catch(failed),
    rpc("routes_drives").catch(() => null), rpc("activity_hidden", { p_limit: 500 }).catch(() => null), roads(),
  ]);
  const wrong = [drives, reviews].find((x) => x instanceof Error);
  if (wrong) {
    box.setAttribute("aria-busy", "false");
    if (wrong.code === "sign_in") return signIn(list_, { title: wrong.message });
    draw(list_, none("", ACTIVITY.failed, html`<button type="button" class="btn quiet" data-again>${ACTIVITY.again}</button>`));
    return;
  }
  const { routes, closed } = await routesOf(drives || [], reviews || [], on, gone, catalog.byToken);
  const clubs = new Map();
  for (const x of on || []) clubs.set(x.route_id, [...(clubs.get(x.route_id) || []), x]);
  state.items = feed({ drives: drives || [], reviews: reviews || [], routes, on: clubs, closed });
  box.setAttribute("aria-busy", "false");
  at("#ac-picks").hidden = !state.items.length;
  if (!state.items.length) return draw(list_, none(ACTIVITY.planFirst, ACTIVITY.empty, html`<a class="btn" href="/plan/">${ACTIVITY.plan}</a>`));
  paint();
}

function start() {
  if (!enter(box, "activity", ACTIVITY.title, ACTIVITY.signIn)) return;
  draw(box, html`<div class="pg-in lst"><h1 class="h1">${ACTIVITY.title}</h1><div id="ac-picks">${pills(PICKS, "all", "Show")}</div><div id="ac-list"></div></div>`);
  box.addEventListener("click", (e) => {
    const pill = e.target.closest("[data-pick]");
    if (pill) {
      state.pick = pill.dataset.pick;
      state.shown = PAGE;
      for (const b of box.querySelectorAll("[data-pick]")) b.setAttribute("aria-pressed", String(b === pill));
      paint();
    } else if (e.target.closest("[data-again]")) load();
    else if (e.target.closest("[data-more]")) {
      const from = state.shown;
      state.shown += PAGE;
      paint();
      box.querySelectorAll(".li")[from]?.querySelector("a")?.focus({ preventScroll: true });
    }
  });
  load();
}
start();
