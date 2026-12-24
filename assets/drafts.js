// carve.run/drafts/ (board N6, Chris 11/11): the account's drafts, the
// routes being planned and not yet saved, newest first. Open goes back to
// the planner with it; Delete asks twice.
import { DRAFT_CSS, drawDrafts, draftsAll, routesCopyOk } from "/assets/drafts-list.js?v=4210e86134";
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { WORDS, countText } from "/assets/drafts-words.js?v=8a9e34de7b";
import { SESSION_KEY, store } from "/assets/carve-session.js?v=9a2cb34985";

const $ = (id) => document.getElementById(id);
const style = document.createElement("style");
style.textContent = DRAFT_CSS;
document.head.append(style);

function status(text) {
  $("drafts-status").textContent = text;
  $("drafts-status").hidden = !text;
}
function empty(html) {
  $("drafts-empty").innerHTML = html;
  $("drafts-empty").hidden = false;
  $("drafts-list").hidden = true;
  status("");
}
function count(n) {
  $("drafts-count").textContent = countText(n);
  $("drafts-count").hidden = false;
  if (!n) empty(`<p>${WORDS.empty}</p><a class="new" href="/plan/">Plan a drive</a>`);
}

/// The account's clubs by id → name (orgs_mine), for the club tag.
async function clubNames() {
  try {
    const token = await accessToken();
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/orgs_mine`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" });
    const rows = r.ok ? await r.json() : [];
    return new Map((rows || []).map((o) => [o.id, o.name || ""]));
  } catch {
    return new Map();
  }
}

/// The club drafts' routes a drive can't use (routes_copy_ok, 0239): a day with one needs a route.
async function unusableRoutes(clubDrafts) {
  const ids = [...new Set(clubDrafts.flatMap((d) => (d.plan?.days || []).map((x) => x?.route_id)).filter(Boolean).map((x) => String(x).toLowerCase()))];
  if (!ids.length) return new Set();
  const ok = await routesCopyOk(ids);
  return ok ? new Set(ids.filter((id) => !ok.has(id))) : new Set();
}

async function main() {
  if (!store.get(SESSION_KEY)?.user) return empty(`<p>${WORDS.signedOut}</p><a class="new" href="/plan/#sign-in">Sign in</a>`);
  let drafts;
  try {
    drafts = await draftsAll();
  } catch (failure) {
    if (failure.code === "sign_in") return empty(`<p>${WORDS.signedOut}</p><a class="new" href="/plan/#sign-in">Sign in</a>`);
    return status(WORDS.failed);
  }
  status("");
  $("drafts-list").hidden = false;
  let left = drafts.length;
  // Club drives' drafts (board 34): their clubs' names, and the routes a drive can't use.
  const clubDrafts = drafts.filter((d) => d.org_id);
  const [clubs, unusable] = clubDrafts.length ? await Promise.all([clubNames(), unusableRoutes(clubDrafts)]) : [new Map(), new Set()];
  drawDrafts($("drafts-list"), drafts, { onDeleted: () => count(--left), clubs, unusable });
  count(left);
}

main();
