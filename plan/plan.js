// carve.run/plan: plan a drive on a big screen, save it to your Carve
// account, and open it on your phone by link or QR code (2026-10-29, for
// car clubs whose planners plan tours on computers).
//
// Planning needs no account. Everything that costs money (places, roads,
// map matching, elevation) goes through Carve's `planner` function, which
// holds the Mapbox key and a daily budget, so no key ever lives in web/.
// The map itself is MapLibre on OpenFreeMap's tiles, which need no key.
// Saving writes the `routes` row and its `shares` row straight to the
// backend with the planner's own sign-in, exactly as the apps' sync does,
// so carve.run/<token> opens the same road in every live build.
//
// Built to work with content blockers and with storage switched off: no
// analytics or third-party scripts (MapLibre and the QR code are served
// from carve.run), and anything kept in browser storage falls back to
// memory for the tab.
import {
  MAX_WAYPOINTS, MAX_STOPS, MOST_NAME_CHARACTERS, MOST_LABEL_CHARACTERS,
  appleDate, newShareToken, newUUID, routePayload, routeRow, markerLabels,
  usesMiles, formatDistance, formatDuration, stayDuration, linkKind, readGPX, turnKind, clip,
} from "./route-wire.js?v=11";
import { fitRoad, isOnRoute, level, lineOf, roadPoints, routedVerdict, wholeRoad } from "./good-roads.js?v=11";
import { addPins } from "/assets/events.js?v=875a2cf41c";
import { closures, closureTitle, closureWords } from "./closures.js?v=6";
import { initGroup } from "./group.js?v=17";
import { initDraftsEntry } from "./drives-list.js?v=2";
import { initDriveDay } from "./drive-day.js?v=21";
import { mountDayPick } from "./day-pick.js?v=2";
import { blankDetails, detailsCard, detailsOf, lockAt, openDetails, unlockAt } from "./drive-details.js?v=14";
import { ACCESS_WORDS, bannerText } from "/assets/route-access-words.js?v=31b567a799";
import { FREE_DRIVE_WORDS } from "/assets/club-words.js?v=e72691bedb";
import { breakLine, clock, legLine, scheduleOf, stayChoices } from "./schedule.js?v=5";
import { figureNodes } from "./figures.js?v=1";
import { CLUB_V2 } from "./club-flags.js?v=8";
import { ALONG_TABS, alongCard } from "./stops.js?v=3";
import { initSuggest } from "./suggest.js?v=22";
import { WORDS as NOTE_WORDS, editNote, markerKey, markerNotesOf, mergeNotes, notesToSend, presentKeys, reversedNotes } from "./marker-notes.js?v=4";
import { clearOf, fitTo } from "./fit.js?v=2";
import { drawRoadNames, stretches } from "/assets/road-names.js?v=40bfb5a67b";
import { foldCopies, partOf } from "/assets/saved-words.js?v=051c975fdd";
import { driveOfPlan as driveInDraft, newDriveHref, routeNameFor, visibilityOf, visibilityOfDrive } from "/assets/new-drive-words.js?v=437b907757";
import { dayLinkOf } from "/assets/day-one-link.js?v=a104e5f826";
import { initPills } from "./place-pills.js?v=20";
import { initLayers } from "./layers.js?v=2";
import { addArrows, asideAt, drawLine, sideBy } from "./route-direction.js?v=1";
import { lookedAt, spokenTurns } from "/assets/spoken-turns.js?v=1250fdb9f3";
import { printRows } from "/assets/print-rows.js?v=7d27d9a249";
import { initDraftsSync } from "./drafts-sync.js?v=9";
import { addedWords, gapWords, inOrder, likeliest, meters, placeWords, shortName, slotsFor, waysToAdd, waysWords } from "./slots.js?v=5";
import { gapNow, icon, initGapPlus, initLineDot, metresPerPixel, wayChoice } from "./add-points.js?v=2";
import { lockOf } from "/assets/club-lock-words.js?v=1550b22aff";
import { climbText } from "/assets/time-words.js?v=051422b3e1";
import { PHONE, actionSheet, initPhoneChoice, initPhoneSheet, initRowDrag } from "./phone.js?v=10";
import { CLUB_STEPS, STEPS, TOUR_KEY, showTips, tipKey, unseen } from "./tour.js?v=6";
import { climbOf, isHouse, isOnlyTown, movedOnto, placed, shortAddress, townOf, underLine, wantsLookup } from "./exact-places.js?v=3";

// The route, impossible to miss (Chris, 11/15: thin white and blue melted
// into the tan roads near Saratoga): a vivid blue core in a dark casing,
// both wider as the map zooms in; under the labels, over every road.
const ROUTE_BLUE = "#2F8CFF";
const ROUTE_CASING = "#0A2B5C";
const ROUTE_WIDTH = ["interpolate", ["exponential", 1.4], ["zoom"], 5, 3.5, 10, 5.5, 13, 7.5, 16, 11, 19, 16];
const ROUTE_CASING_WIDTH = ["interpolate", ["exponential", 1.4], ["zoom"], 5, 6.5, 10, 9, 13, 12, 16, 16.5, 19, 23];

// Your own route's, as the 2.0 board draws it: a white edge, and a little
// wider close in, where the arrows are (Preview Turns' board, 12/23).
const OWN_WIDTH = (far, near) => ["interpolate", ["linear"], ["zoom"], 11, far, 14, near];
const OWN_LINE = { color: "#2F6FE0", width: OWN_WIDTH(6, 8), casing: "#fff", casingWidth: OWN_WIDTH(9.5, 11.5) };

// The arrows along each, and how far apart a road driven both ways is drawn:
// the club day's line is wider, and widens as the map zooms in.
const OWN_DIRECTION = { factor: 1, sizes: [[10, 0.75], [14, 1]] };
const DAY_DIRECTION = { factor: 1.35, sizes: [[5, 0.6], [10, 0.85], [13, 1.15], [16, 1.6], [19, 2.2]] };

/// Where the route goes in a map style: over every road, bridge, rail and
/// building, under the first label after them (our dark style starts its
/// labels before its roads; Liberty draws its bridges after its first label).
function overRoads(layers) {
  let last = -1;
  layers.forEach((l, i) => { if (l.type !== "symbol" && /road|highway|bridge|tunnel|rail|aeroway|building|transportation|pier/.test(l.id)) last = i; });
  return layers.slice(last + 1).find((l) => l.type === "symbol")?.id;
}

// A local preview may point at a test backend (a Supabase branch):
// localStorage "carve.dev.backend" = {"url": "https://<ref>.supabase.co",
// "key": "<publishable key>"}. Only on localhost, never on carve.run.
const DEV_BACKEND = (() => {
  try {
    return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? JSON.parse(localStorage.getItem("carve.dev.backend") || "null") : null;
  } catch {
    return null;
  }
})();
const SUPABASE_URL = DEV_BACKEND?.url || "https://uvaabajzkzupecemzsug.supabase.co";
const SUPABASE_KEY = DEV_BACKEND?.key || "sb_publishable_06nXswMcxyIj4PwTOb_0pg_3_IB5r0U";
// Cloudflare Turnstile's public site key: guests prove they're a browser
// once an hour before the planner spends anything on them. Empty, no check.
const TURNSTILE_SITE_KEY = "0x4AAAAAAFqn1SkCkqJfDpRa";
/// On a local preview (scripts/plan-tests/dev-server.mjs) the functions are
/// served next to the page, so it can be tried before they're deployed.
/// With a test backend set, they're that backend's: the planner too, not a
/// page server that has none (the user's UX pass, 11/9: every search said "no").
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const FUNCTIONS = LOCAL && !DEV_BACKEND ? `${location.origin}/functions/v1` : `${SUPABASE_URL}/functions/v1`;
// The map follows the device's theme, light unless it's set to dark (the
// user, 2026-11-02); map-dark.json is scripts/map_dark_style.py's.
// A club drive's day too (Chris 12/11: one theme with the route page it opens; it was dark either way).
const LIGHT_DEVICE = !window.matchMedia("(prefers-color-scheme: dark)").matches;
const MAP_STYLE = LIGHT_DEVICE ? "https://tiles.openfreemap.org/styles/liberty" : "/assets/map-dark.json?v=a36458fffd";
const SITE = "https://carve.run";
const APP_STORE = "https://apps.apple.com/app/carve-route-planner/id6808087716";

/// Typing pauses this long before a search goes out, and three letters
/// come first: a lookup per keystroke would spend the day's budget.
const SEARCH_DELAY_MS = 300;
const SEARCH_MIN_CHARS = 3;
/// Edits settle this long before the road is asked for again.
const ROUTE_DELAY_MS = 350;
const HISTORY_LIMIT = 60;
/// Road chips keep this far from pins and from each other, in pixels.
const CHIP_CLEARANCE = 44;

const $ = (id) => document.getElementById(id);
const miles = usesMiles(navigator.language);
const isAndroid = /android/i.test(navigator.userAgent || "");

// ── storage that may be switched off ─────────────────────────────────

const memory = new Map();
let storageWorks = true;
const store = {
  get(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      storageWorks = false;
      return memory.get(key) ?? null;
    }
  },
  set(key, value) {
    memory.set(key, value);
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      storageWorks = false;
    }
  },
  remove(key) {
    memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      storageWorks = false;
    }
  },
};
/// Plan a group drive (/plan/?group): the planner with group.js's steps. Its
/// route is kept apart from the planner's own draft.
const GROUP = new URLSearchParams(location.search).has("group");
/// A club drive's day (club v2's O5, /plan/?drive=<id>&day=<n>; drive-day.js):
/// its own draft per day, Done in place of Save and get the link.
/// A new club drive (1.7.10; Chris 12/07; /plan/?club=<org>&new): the
/// details dialog over the map, then Day 1 (drive-details.js); nothing is made
/// until Day 1's route is saved (App-Club-Planning 12/07).
const DRIVE = (() => {
  const q = new URLSearchParams(location.search);
  const id = q.get("drive");
  const club = q.get("club");
  if (!GROUP && !id && q.has("new") && club && /^[0-9a-f-]{36}$/i.test(club)) return { id: null, org: club.toLowerCase(), day: 1, fresh: true };
  return !GROUP && id && /^[0-9a-f-]{36}$/i.test(id) ? { id, day: Math.max(1, parseInt(q.get("day"), 10) || 1) } : null;
})();
/// An older route for a club's library (0146, phase 2): /plan/?library=<club>
/// opens on Import; saved, it's added to the club's routes and back to the club.
const LIBRARY = (() => {
  const id = new URLSearchParams(location.search).get("library");
  return !GROUP && !DRIVE && id && /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
})();
/// New Drive's Plan a New Route (ND-2, ND-3; /plan/?newdrive=<draft>&org=<club>
/// &day=<n>[&copy=<drive>]): the same planner on a fresh route for that day of
/// a drive not made yet. Continue saves the route and takes it back to New
/// Drive (Duplicate Drive, with `copy`).
const NEWDRIVE = (() => {
  const q = new URLSearchParams(location.search);
  const uuid = (k) => (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(q.get(k) || "") ? q.get(k).toLowerCase() : null);
  const draft = uuid("newdrive"), org = uuid("org");
  return !GROUP && !DRIVE && !LIBRARY && draft && org ? { draft, org, copy: uuid("copy"), day: Math.max(1, parseInt(q.get("day"), 10) || 1) } : null;
})();
const newDriveBack = () => newDriveHref(NEWDRIVE.org, NEWDRIVE.draft, NEWDRIVE.copy);
/// A new route was pressed for (New Drive's; a club day's &new and &import):
/// it starts empty. What's kept in the browser is for this same visit: a
/// reload, the browser's Back or Forward to it, a sign-in.
const ASKED_NEW = !!NEWDRIVE || (!!DRIVE && !DRIVE.fresh && ["new", "import"].some((k) => new URLSearchParams(location.search).has(k)));
/// Your own route (Save Route, a library's too): the 2.0 Planner board (Chris
/// 12/21; plan-app.css). A club drive's day keeps its bar and its schedule.
const OWN = !GROUP && !DRIVE;
document.documentElement.classList.toggle("plan2", OWN);
document.documentElement.classList.toggle("newdrive", !!NEWDRIVE);
const DRAFT_KEY = GROUP ? "carve.group.plan" : DRIVE?.fresh ? `carve.newdrive.${DRIVE.org}` : DRIVE ? `carve.drive.${DRIVE.id}.${DRIVE.day}` : LIBRARY ? `carve.library.${LIBRARY}` : NEWDRIVE ? `carve.plan.newdrive.${NEWDRIVE.draft}.${NEWDRIVE.day}` : "carve.plan.draft";
const SESSION_KEY = "carve.plan.session";
const PENDING_SAVE_KEY = "carve.plan.pending-save";
const PENDING_EDIT_KEY = "carve.plan.pending-edit";
const OAUTH_STATE_KEY = "carve.plan.oauth-state";
/// Apple and Google come back to /plan/ itself: the address they left from,
/// when it was a club drive's day, a club's library or New Drive's.
const MODE_RETURN_KEY = "carve.plan.mode-return";
const VIEW_KEY = "carve.plan.view";
/// Where a drive's day opens with nothing nearer: the US West, where the
/// clubs are so far.
const US_WEST = { center: [-119.5, 37.5], zoom: 5 };
/// The guest's hour-long pass, kept so a reload doesn't run the bot check
/// again (the user, 2026-10-29: Safari showed it on every refresh).
const PASS_KEY = "carve.plan.pass";

// ── state ────────────────────────────────────────────────────────────

/// One place on the route: { id, lat, lon, label, type?, stayMinutes? }.
function blankPlan() {
  return {
    id: null, token: null, createdAt: null, ownerId: null,
    name: "", start: null, end: null, waypoints: [],
    trip: "oneWay", style: "balanced", avoids: [], leaveAt: null, note: "",
    path: null, roads: [], frozen: false, imported: null,
    turnaroundId: null, oneWayEnd: null,
    elevationProfile: null, blurb: null, profile: null,
    // Each marker's note by its key (marker-notes.js), sent after a save.
    markerNotes: {},
    // Preview Turns: the possible issues someone said Looks Good to, by key.
    turnsOk: [],
  };
}
let plan = blankPlan();
let session = null;
let profile = null;
let saved = false;
const history = { back: [], forward: [] };

/// Everything an undo puts back (not the route's identity: undoing an
/// edit of a saved route still saves over that route).
function snapshot() {
  const { name, nameMade, madeName, start, end, waypoints, trip, style, avoids, leaveAt, note, path, roads, frozen, imported, turnaroundId, oneWayEnd, markerNotes } = plan;
  return JSON.stringify({ name, nameMade, madeName, start, end, waypoints, trip, style, avoids, leaveAt, note, path, roads, frozen, imported, turnaroundId, oneWayEnd, markerNotes });
}

/// Bumped whenever the plan is replaced or put back: an answer that set
/// off for an earlier plan (a road, an import, a profile) is dropped.
let planEpoch = 0;
function settle() {
  planEpoch++;
  clearTimeout(routeTimer);
  routeAsk++;
  routing = null;
  closeClickMenu();
  closeGap();
}

/// One way, round trip or out and back, as the app does it
/// (RouteAuthoringModel.setTripType): a one-way drive made a loop keeps
/// its destination as the last stop, so it still runs the whole road
/// before turning for home; made one-way again, that stop is the
/// destination once more.
function setTrip(next) {
  if (next === plan.trip) return;
  const wasLoop = loops();
  edit(() => {
    plan.trip = next;
    const isLoop = loops();
    if (!wasLoop && isLoop) {
      plan.oneWayEnd = plan.end;
      plan.turnaroundId = null;
      const end = plan.end;
      const same = end && plan.start && end.lat === plan.start.lat && end.lon === plan.start.lon;
      if (end && plan.start && !same && plan.waypoints.length < MAX_WAYPOINTS) {
        const type = stopCount() < MAX_STOPS ? "stop" : "marker";
        const kept = { ...end, id: newUUID(() => crypto.randomUUID()), type };
        plan.waypoints.push(kept);
        plan.turnaroundId = kept.id;
      }
      plan.end = null;
    } else if (wasLoop && !isLoop) {
      const last = plan.waypoints[plan.waypoints.length - 1];
      if (plan.turnaroundId && last?.id === plan.turnaroundId) {
        plan.waypoints.pop();
        const { stayMinutes, type, road, ...place } = last;
        plan.end = place;
      } else if (plan.oneWayEnd) {
        plan.end = plan.oneWayEnd;
      }
      plan.turnaroundId = null;
      plan.oneWayEnd = null;
    }
  });
}
/// Plan Started, for the site's counting (carve-site.js): the first change
/// someone makes to a new route on this visit to the page (an edit, an
/// import, the home page's hand-off), never a page load, a draft coming
/// back or an edit to a saved route.
/// A goal for the site's counting. carve-site.js loads after this module, so
/// one sent while the page is still loading (a hand-off placed at once) waits for it.
function track(name, props) {
  if (window.carveTrack || document.readyState === "complete") return window.carveTrack?.(name, props);
  window.addEventListener("load", () => window.carveTrack?.(name, props), { once: true });
}
let planStarted = false;
let openingSaved = false;
function countPlanStart() {
  if (planStarted || openingSaved || plan.id) return;
  planStarted = true;
  track("Plan Started");
}
function remember() {
  countPlanStart();
  history.back.push(snapshot());
  if (history.back.length > HISTORY_LIMIT) history.back.shift();
  history.forward.length = 0;
}
function restore(json) {
  settle();
  if (saidWords && $("toast").textContent === saidWords) $("toast").hidden = true;
  doneFixing();
  Object.assign(plan, JSON.parse(json));
  plan.elevationProfile = null;
  plan.profile = null;
  plan.blurb = null;
  // The road came back with the snapshot; ask again only if it didn't.
  changed({ reroute: !plan.path });
}
function undo() {
  if (!history.back.length) return;
  history.forward.push(snapshot());
  restore(history.back.pop());
}
function redo() {
  if (!history.forward.length) return;
  history.back.push(snapshot());
  restore(history.forward.pop());
}

const loops = () => plan.trip === "roundTrip" || plan.trip === "outAndBack";
const stopCount = () => plan.waypoints.filter((w) => w.type === "stop").length;
/// One way with no destination yet: the road runs from the start through
/// the stops and waypoints and ends at the last of them (the user, 11/1).
const openEnded = () => !loops() && !plan.end && plan.waypoints.length > 0;
const routable = () => plan.start && (plan.waypoints.length > 0 || (!loops() && plan.end));

/// Every edit goes through here: remembered for undo, the frozen road let
/// go when the geometry moved (FR-7: an edit re-routes), the draft kept.
function edit(fn, { geometry = true } = {}) {
  // What the menu says is for the route as it was.
  closeClickMenu();
  remember();
  const before = plan.waypoints.length;
  slotGuess = null;
  fn();
  orderTip(before);
  if (geometry) {
    // Elevation, curves and the summary were the old road's.
    plan.frozen = false;
    plan.elevationProfile = null;
    plan.profile = null;
    plan.blurb = null;
  }
  changed({ reroute: geometry });
}
function changed({ reroute = false, record = true, keepTyping = false } = {}) {
  if (record) saveDraft();
  render({ keepTyping });
  if (reroute) scheduleRoute();
}

/// The order tip (Product's E3-6): the first time a point added here lands
/// where its order is a guess (over 500 m off the route, by least added
/// distance), once per browser, everyone; the way to fix it is the list.
function orderTip(before) {
  // One point more, made here (not a road's or an import's many at once).
  if (plan.waypoints.length !== before + 1 || slotGuess !== true || !plan.start || !plan.end || GROUP) return;
  const phone = document.documentElement.classList.contains("phone");
  // Shown at the next quiet moment (the tips' 3 seconds, E3-2).
  if (!unseen("order")) return;
  orderDue = {
    title: "Check the order",
    body: `Carve puts each new point where it falls along the route. ${phone ? "Press and hold a row to move it." : "Drag a row to put it where you want."}`,
    target: () => $("rows"),
  };
}

/// Someone is typing in a row: an answer arriving (a road, a place's name)
/// waits to redraw the rows until they leave it, or the field, its text and
/// its suggestions would vanish under them (the QA pass, 2026-10-29).
let rowsWaiting = false;
/// (Not in a gap's field: that one stays as it is through a redraw.)
const typingInRows = () => document.activeElement?.tagName === "INPUT" && !!document.activeElement.closest("#rows") && !document.activeElement.closest(".between");
function rowsAfterTyping() {
  if (!rowsWaiting || typingInRows()) return;
  rowsWaiting = false;
  renderRows();
}

let draftTimer = 0;
/// New Drive's route saved or let go (or a day's, for Edit Details): nothing more is kept for it.
let newDriveLeft = false;
function saveDraft() {
  clearTimeout(draftTimer);
  if (newDriveLeft) return;
  draftTimer = setTimeout(() => store.set(DRAFT_KEY, { plan, saved, draftId, changed: ownChanged() }), 250);
  routeDrafts?.changed();
}

// ── Drafts on Carve (0089, board N6; drafts-sync.js): signed in, the plan
// planner's route is kept as a draft until it's saved ──
let draftId = null;
let routeDrafts = null;
function startRouteDrafts() {
  routeDrafts = initDraftsSync({
    rest, el, toast,
    plan: () => plan,
    saved: () => saved,
    signedIn: () => !!session,
    // A road from its guide, as it came (QA, 11/11): Save takes it back to
    // the guide, so it's a draft only once it's changed.
    untouched: () => !!plan.fromRoad && plan.fromRoad.shape === roadShape(),
    id: () => draftId,
    setId: (id) => {
      draftId = id;
      store.set(DRAFT_KEY, { plan, saved, draftId, changed: ownChanged() });
    },
    // A draft needs the account's profile, as a route does (route_drafts.owner_id → profiles; prod 12/12): made
    // as Save makes it, no question asked (ensureProfile, E3-0; Product 12/12); the name form only if that
    // couldn't be done, as "Keep planning" (askName); once named, the draft goes (draftAfterName).
    ensureProfile: async () => profile || (await ensureProfile().catch(() => null)),
    askName: () => askNameWhenReady(),
    failed: (failure) => toast(saveFailureText(failure), true),
  });
}
/// The name step opened by a draft (drafts-sync.js): once named, the draft is kept, nothing saved.
let draftAfterName = false;
/// When a draft's name form may open, if naming the account itself couldn't be done (Product's gate 2 on
/// 2d39c0f42b, S2: it opened as the start was picked and a
/// destination typed behind it was lost): only with a drawn route (start and destination), never while a planner
/// field has focus, its suggestions are open, or it holds text not yet picked (then when the field's done); once a
/// page (closed with ×, it's asked again only by Save Route). Nothing on the planner is touched.
let draftNameAsked = false;
let draftNameWaiting = false;
function plannerBusy() {
  const a = document.activeElement;
  if (a && a !== document.body && !a.closest("dialog") && a.matches("input, textarea, select, [contenteditable='true']")) return true;
  if (document.querySelector(".searching")) return true;
  return [...document.querySelectorAll("input[data-committed]")].some((i) => i.value !== i.dataset.committed);
}
function askNameWhenReady() {
  if (draftNameAsked || profile || !session) return;
  if (!plan.path?.geometry?.length || !plan.start || !plan.end || plannerBusy()) {
    if (!draftNameWaiting) {
      draftNameWaiting = true;
      // A field done (blur, or a place chosen and the row redrawn): look again.
      document.addEventListener("focusout", () => {
        draftNameWaiting = false;
        setTimeout(askNameWhenReady, 400);
      }, { once: true });
    }
    return;
  }
  draftNameAsked = true;
  draftAfterName = true;
  openAccount(nameStep(), { saving: false });
}

// ── network ──────────────────────────────────────────────────────────

class Failure extends Error {}

/// The planner, as this planner: their account when signed in, otherwise
/// a guest with this hour's pass (fetched again once if it's turned down).
/// `quiet`: asked for on the side: it only fails, and never asks them to sign in.
async function planner(action, body = {}, { retried = false, quiet = false } = {}) {
  const token = await accessToken().catch(() => null);
  const pass = token ? null : currentPass();
  let response;
  try {
    response = await fetch(`${FUNCTIONS}/planner`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${token || SUPABASE_KEY}` },
      body: JSON.stringify({ action, ...body, ...(pass ? { pass } : {}) }),
    });
  } catch {
    throw new Failure("Couldn't reach Carve. Check the connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (quiet) throw new Failure(data.error || "");
  if (data.needsPass && !retried) {
    guestPass = null;
    store.remove(PASS_KEY);
    if (await fetchPass()) return planner(action, body, { retried: true });
    openAccount("choose", { saving: false });
    throw new Failure("Couldn't check this browser. Sign in to keep planning. It's free.");
  }
  // Turned away while signed in: refresh once and ask again before asking
  // them to sign in.
  if (data.signIn && token && response.status === 401 && !retried) {
    if (await accessToken({ force: true })) return planner(action, body, { retried: true });
  }
  if (data.signIn && !data.upgrade) openAccount("choose", { saving: false });
  // `upgrade`: on Individual (the planner's smart actions, gate.ts).
  throw Object.assign(new Failure(data.error || "Something went wrong. Try again."), { upgrade: !!data.upgrade });
}

// ── the guest's pass ─────────────────────────────────────────────────

let guestPass = (() => {
  const kept = store.get(PASS_KEY);
  return kept && typeof kept.pass === "string" && Number.isFinite(kept.expires) ? kept : null;
})();
let passOnItsWay = null;
let turnstileWidget = null;

const currentPass = () => (guestPass && guestPass.expires - 60 > Date.now() / 1000 ? guestPass.pass : null);

/// Turnstile's check, then the planner's pass for it. Most people never
/// see a thing; a doubtful browser gets one checkbox. False when the check
/// can't run here at all.
function fetchPass() {
  if (!TURNSTILE_SITE_KEY || LOCAL) return Promise.resolve(false);
  if (currentPass()) return Promise.resolve(true);
  passOnItsWay ??= (async () => {
    try {
      const token = await turnstileToken();
      if (!token) return false;
      const response = await fetch(`${FUNCTIONS}/planner`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
        body: JSON.stringify({ action: "pass", token }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.pass) return false;
      guestPass = { pass: data.pass, expires: data.expires };
      store.set(PASS_KEY, guestPass);
      return true;
    } catch {
      return false;
    } finally {
      passOnItsWay = null;
    }
  })();
  return passOnItsWay;
}

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => resolve(!!window.turnstile);
    script.onerror = () => resolve(false);
    document.head.append(script);
    setTimeout(() => resolve(!!window.turnstile), 10000);
  });
}

async function turnstileToken() {
  if (!(await loadTurnstile())) return null;
  return new Promise((resolve) => {
    const done = (token) => {
      $("bot-check").hidden = true;
      resolve(token);
    };
    const options = {
      sitekey: TURNSTILE_SITE_KEY,
      appearance: "interaction-only",
      theme: "light",
      callback: (token) => done(token),
      "error-callback": () => done(null),
      "expired-callback": () => done(null),
      "before-interactive-callback": () => ($("bot-check").hidden = false),
    };
    try {
      if (turnstileWidget !== null) {
        window.turnstile.remove(turnstileWidget);
      }
      turnstileWidget = window.turnstile.render("#bot-check-widget", options);
    } catch {
      done(null);
    }
  });
}

async function rest(path, { method = "GET", body, headers = {} } = {}, retried = false) {
  const token = await accessToken({ force: retried });
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    method, cache: "no-store", // as club-api.js
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token || SUPABASE_KEY}`,
      ...(body ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (response.status === 401 && token && !retried) return rest(path, { method, body, headers }, true);
  if (!response.ok) {
    const failure = new Failure(friendlyRestError(response.status, data));
    failure.status = response.status;
    failure.data = data;
    throw failure;
  }
  // Saved: the pages behind this one, kept by the browser, are read again on Back (app-shell.js).
  if (method !== "GET" && !/_(mine|get|routes|list|drives?|versions|timings|waitlists|ok|hidden|token|book)$/.test(path)) try { localStorage.setItem("carve.saved", String(Math.random())); } catch { /* not kept: as it was */ }
  return data;
}

/// The club calls' refusals (App Dev's contract): the short code is the
/// JSON's message, whatever the HTTP status (not_found comes as 500).
const CLUB_REFUSALS = {
  sign_in: "Please sign in again.",
  not_organizer: "Only the drive's organizers can do that.",
  not_admin: "Only the club's admins can do that.",
  not_found: "That wasn't found. It may have been removed.",
  bad_input: "Something in that didn't work. Check it and try again.",
  not_lead: "Only the drive's leads, sweeps and organizers can do that.",
  member_cap: "That's more members than the plan has room for.",
};

function friendlyRestError(status, data) {
  const code = data?.code;
  if (CLUB_REFUSALS[data?.message]) return CLUB_REFUSALS[data.message];
  if (code === "54000") return "Your account is at its limit for saved routes. Delete a few in the app and try again.";
  if (status === 401 || status === 403) return "Please sign in again.";
  // The database's own words (a conflict, a server error) aren't for people (QA S2 #7, 11/30).
  if (status === 409 || status >= 500) return "Couldn't save. Try again.";
  return data?.msg || data?.message || data?.error_description || "Couldn't save. Try again.";
}

/// What a refused or failed route save says: the server's words when
/// they're for people, else the plain line. A TypeError is a fetch that got
/// no answer at all, the network down ("Failed to fetch"; QA S3, 11/30).
function saveFailureText(failure) {
  if (failure?.name === "TypeError" || failure?.status === 409 || failure?.status >= 500 || !failure?.message) return "Couldn't save the route. Try again.";
  return failure.message;
}

// ── auth (GoTrue over plain fetch) ───────────────────────────────────

/// The name Google or Apple gave at sign-in (user_metadata), for the name
/// step; the kept session holds only the id and email.
let signInName = "";
function keepSession(data) {
  if (!data?.access_token) return;
  const meta = data.user?.user_metadata || {};
  signInName = String(meta.full_name || meta.name || "").trim().slice(0, 40) || signInName;
  const was = session?.user?.id;
  session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
    // Never a stand-in email (0214's <id>@account.carve.invalid): none.
    user: { id: data.user?.id, email: data.user?.email && !/\.invalid$/i.test(data.user.email.trim()) ? data.user.email : null },
  };
  store.set(SESSION_KEY, session);
  // Signed in (not a refresh): the site's bar asks again (who.js; Chris, 11/24).
  if (session.user.id !== was) window.dispatchEvent(new Event("carve:session"));
}

/// The sign-in, fresh. Another tab may have refreshed it already: each
/// refresh token works once, so a tab spending the one it held from before
/// gets the whole sign-in revoked, and this tab's token with it (the user
/// was asked to sign in again while signed in, 11/1). So the kept copy
/// wins, and only Carve saying no to the refresh signs out; a dropped
/// connection doesn't.
let refreshing = null;
async function accessToken({ force = false } = {}) {
  const kept = store.get(SESSION_KEY);
  if (kept?.refresh_token && kept.refresh_token !== session?.refresh_token) session = kept;
  if (!session) return null;
  if (!force && session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  refreshing ??= (async () => {
    let response;
    // 10 s at most: a renewal that never answers counts as no connection (QA 11/23).
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 10000);
    try {
      response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: SUPABASE_KEY },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
        signal: stop.signal,
      });
    } catch {
      return session.access_token;
    } finally {
      clearTimeout(timer);
    }
    if (response.ok) {
      keepSession(await response.json());
      return session.access_token;
    }
    // Refreshed by another tab while this one asked: theirs is good.
    const now = store.get(SESSION_KEY);
    if (now?.refresh_token && now.refresh_token !== session.refresh_token) {
      session = now;
      return session.access_token;
    }
    // Carve's own trouble (a 5xx, 2026-11-03 18:41) isn't a no: keep the
    // sign-in and try again on the next call.
    if (response.status >= 500) return session.access_token;
    signedOut();
    return null;
  })().finally(() => (refreshing = null));
  return refreshing;
}

async function auth(path, body) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: SUPABASE_KEY },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 429) throw new Failure("Too many tries. Wait a minute and try again.");
    if (path === "verify") throw new Failure("That code didn't work. Check it, or send a new one.");
    throw new Failure(data.msg || data.error_description || "Couldn't send the code. Check the address.");
  }
  return data;
}

async function loadProfile() {
  if (!session?.user?.id) return null;
  const rows = await rest(`/rest/v1/profiles?id=eq.${session.user.id.toLowerCase()}&select=id,username,avatar_url`);
  profile = rows?.[0] || null;
  renderWho();
  return profile;
}

function signedOut() {
  session = null;
  profile = null;
  store.remove(SESSION_KEY);
  renderWho();
  window.dispatchEvent(new Event("carve:session"));
}

/// Back from Apple or Google: GoTrue puts the session in the fragment.
async function readOAuthReturn() {
  if (!location.hash.includes("access_token=")) return false;
  const params = new URLSearchParams(location.hash.slice(1));
  const began = store.get(OAUTH_STATE_KEY);
  store.remove(OAUTH_STATE_KEY);
  history_replace();
  if (!(typeof began === "number" && Date.now() - began < 15 * 60_000)) return false;
  const access = params.get("access_token");
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${access}` } });
  if (!response.ok) return false;
  const user = await response.json();
  keepSession({
    access_token: access,
    refresh_token: params.get("refresh_token"),
    expires_at: Number(params.get("expires_at")) || undefined,
    expires_in: Number(params.get("expires_in")) || 3600,
    user,
  });
  window.carveCountSignUp?.(user);
  return true;
}
function history_replace() {
  try {
    window.history.replaceState(null, "", location.pathname + location.search);
  } catch {}
}

// ── the map ──────────────────────────────────────────────────────────

let map = null;
let mapReady = false;
const pins = [];
let chips = [];
let tempPin = null;

function webglWorks() {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/// The planner on a phone (Product's mocks, Chris 11/15; phone.js): the
/// panel a sheet over a full-screen map, the name and note in the sheet
/// above the totals, and on /plan/ the app-or-browser choice once.
const PHONE_SIGN_IN = "carve.signin.phone";
let sheet = null;
function startPhone(narrow) {
  const root = document.documentElement;
  // The sign-in's cover (index.html) is only for the sign-in alone.
  root.classList.remove("phone-account");
  wireGateOpen();
  sheet = initPhoneSheet({ panel: $("panel"), onMove: () => {} });
  // A long press on a stop or waypoint picks it up; it drops before the row it's over.
  initRowDrag($("rows"), {
    canDrag: (li) => (li.dataset.role === "waypoint" ? Number(li.dataset.index) : null),
    slots: () => [...$("rows").querySelectorAll('li[data-role="waypoint"], li[data-role="add"], li.dest')].map((li) => [li, li.dataset.role === "waypoint" ? Number(li.dataset.index) : plan.waypoints.length]),
    drop: (from, to) => move(from, to),
  });
  const nameBox = document.createElement("div");
  nameBox.className = "phone-name";
  $("plan-view").querySelector(".scroll").append(nameBox);
  const named = [document.querySelector('label[for="route-name"]'), $("route-name")];
  // Saved: "+ Plan a new route" at the end of the page, not over Drive it in Carve (QA, 11/16).
  const another = $("plan-another").closest(".foot");
  const savedScroll = $("saved-view").querySelector(".scroll");
  const desktopWords = "Plan a route by searching or clicking on the map.";
  const phoneWords = "Plan a route by searching, or press and hold on the map.";
  const apply = (phone) => {
    // Add a stop stays open through a turn of the phone, and so does the gap it's for.
    if (gap?.row) closeGap();
    root.classList.toggle("phone", phone);
    if (phone) nameBox.append(...named);
    else if (OWN) $("opt-name").append(...named);
    else $("save").before(...named);
    if (OWN) placeControls(phone);
    if (phone) savedScroll.append(another);
    else $("saved-view").append(another);
    if ($("mode-note").textContent === (phone ? desktopWords : phoneWords)) $("mode-note").textContent = phone ? phoneWords : desktopWords;
    if (phone) sheet.set(sheet.height(), { animate: false });
    else { $("panel").style.top = ""; $("panel").style.transition = ""; delete root.dataset.sheet; }
  };
  apply(narrow.matches);
  narrow.addEventListener("change", (event) => apply(event.matches));
  // A place's card on the map kept clear of the sheet and the bar (QA, 11/16: half under the sheet).
  new MutationObserver(() => {
    const card = root.classList.contains("phone") && $("map").querySelector(".maplibregl-popup");
    if (!card || !map) return;
    requestAnimationFrame(() => {
      const r = card.getBoundingClientRect();
      const sheetTop = $("panel").getBoundingClientRect().top;
      const top = $("map").getBoundingClientRect().top + 12;
      if (r.bottom > sheetTop - 12 && r.height < sheetTop - top) map.panBy([0, r.bottom - sheetTop + 24]);
      else if (r.top < top) map.panBy([0, r.top - top - 12]);
    });
  }).observe($("map"), { childList: true, subtree: true });
  if (narrow.matches && !DRIVE && !GROUP && !NEWDRIVE) initPhoneChoice({ gate: document.querySelector(".phone-gate"), store, onBrowser: () => sheet.set("half") });
}

/// The board's controls on a computer: One way and Options, then Undo and Redo
/// once there's something to undo. What the board leaves off (the drive's name,
/// when you'll leave, Start over) is in Options. A phone's sheet keeps its own.
function placeControls(phone) {
  closeOptions();
  closeLeave();
  if (phone) {
    $("trip").closest(".select").after($("leave-btn"));
    $("history-buttons").append($("start-over"), $("undo"), $("redo"));
  } else {
    $("opt-leave").append($("leave-btn"));
    $("opt-over").append($("start-over"));
    $("ctls").append($("undo"), $("redo"));
  }
  syncTrip();
}

/// The trip's name beside its chevron, the select itself see-through over it
/// (a select is as wide as its longest choice, the board's pill as its own).
/// A club day has the select as it is.
const tripWord = document.createTextNode("");
function syncTrip() {
  if (!OWN) return;
  if (!tripWord.isConnected) {
    $("trip-pill").prepend(tripWord);
    $("trip-pill").querySelector(".trip-chev2").addEventListener("click", () => {
      try { $("trip").showPicker(); } catch { $("trip").focus(); }
    });
  }
  tripWord.data = $("trip").selectedOptions[0]?.textContent || "";
}

/// ‹ in the panel's head: back to the page they came from on Carve, else home.
/// A new route being planned is kept in this browser either way; a saved one
/// of theirs changed and not saved is asked about, as New Drive's is.
function goBack() {
  let from = null;
  try { from = new URL(document.referrer); } catch {}
  if (from?.origin === location.origin && from.pathname !== location.pathname && window.history.length > 1) window.history.back();
  else location.href = "/";
}
function wireBack() {
  const back = () => {
    if (NEWDRIVE) return askLeaveNewDrive();
    if (!ownChanged()) return goBack();
    askExit();
  };
  for (const id of ["p-back", "p-back-map"]) $(id).addEventListener("click", back);
}
const ownChanged = () => OWN && !saved && !!plan.id && driveBaseline !== null
  && (driveKey() !== driveBaseline || notesToSend(plan.markerNotes || {}, notesSent.notes, presentKeys(plan, loops())).length > 0);

function panelRight() {
  const box = $("panel").getBoundingClientRect();
  return box.right + 16;
}
function fitPadding() {
  // A phone: clear of the key and Locate above, and the sheet below.
  if (document.documentElement.classList.contains("phone")) {
    const sheetTop = $("panel").getBoundingClientRect().top - $("map").getBoundingClientRect().top;
    return { top: 64, left: 24, right: 24, bottom: Math.max(40, Math.round($("map").clientHeight - sheetTop) + 24) };
  }
  // The board's: 80 around, and 24 past the panel.
  if (OWN) return { top: 80, bottom: 80, right: 80, left: Math.round(panelRight()) + 8 };
  return { top: 70, bottom: 70, right: 80, left: Math.round(panelRight()) + 30 };
}

function setUpMap() {
  if (!window.maplibregl || !webglWorks()) {
    $("no-map").hidden = false;
    return;
  }
  // Where this browser left the map, or the whole country until the
  // visitor's town comes back.
  // A drive's day never opens on where this browser last was (Chris saw
  // Prince Rupert, 11/10): startDriveDay places it (drive-day.js nearOf).
  const view = DRIVE ? null : store.get(VIEW_KEY);
  const remembered = Array.isArray(view?.center) && view.center.length === 2 && view.center.every(Number.isFinite) && Number.isFinite(view.zoom);
  map = new maplibregl.Map({
    container: "map",
    style: MAP_STYLE,
    center: remembered ? view.center : DRIVE ? US_WEST.center : [-98.5, 39.5],
    zoom: remembered ? view.zoom : DRIVE ? US_WEST.zoom : 3.6,
    attributionControl: { compact: false },
    dragRotate: false,
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  // The browser asks for the visitor's location only when this is clicked.
  map.addControl(new maplibregl.GeolocateControl({
    positionOptions: { enableHighAccuracy: false, timeout: 10000 },
    fitBoundsOptions: { maxZoom: 11 },
    trackUserLocation: false,
  }), "top-right");
  map.addControl(new WholeRouteControl(), "top-right");
  if (!remembered && !plan.start && !plan.end && !DRIVE) startNearVisitor();
  map.on("load", () => {
    const firstLabel = overRoads(map.getStyle().layers);
    // Version 1 of a route after its pre-run (group.js, Club): grey and
    // dashed, under the route, when the organizer asks to see it.
    map.addSource("ghost", { type: "geojson", data: emptyLine() });
    map.addLayer({ id: "ghost-line", type: "line", source: "ghost", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#8B9098", "line-width": 5, "line-dasharray": ["literal", [1.2, 1.2]] } }, firstLabel);
    // Barely simplified: the little curve at a U-turn would go (route-direction.js).
    map.addSource("route", { type: "geojson", data: emptyLine(), tolerance: 0.05 });
    const direction = OWN ? OWN_DIRECTION : DAY_DIRECTION;
    const aside = { "line-offset": sideBy(direction.factor) };
    map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: OWN ? { "line-color": OWN_LINE.casing, "line-width": OWN_LINE.casingWidth, ...aside } : { "line-color": ROUTE_CASING, "line-width": ROUTE_CASING_WIDTH, ...aside } }, firstLabel);
    map.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: OWN ? { "line-color": OWN_LINE.color, "line-width": OWN_LINE.width, ...aside } : { "line-color": ROUTE_BLUE, "line-width": ROUTE_WIDTH, ...aside } }, firstLabel);
    addArrows(map, { source: "route", before: firstLabel, ...direction });
    // Carve's drives: dashed violet (the app's colour for a drive that
    // isn't yours), under the route's own line; from about a state's width
    // in, where they're roads and not a tangle. Quiet beside the route —
    // thin, see-through, barely edged — until pointed at (the user,
    // 2026-10-29: the bright ones fought the blue route for attention).
    const pointedAt = (on, off) => ["case", ["boolean", ["feature-state", "hover"], false], on, off];
    map.addSource("good-roads", { type: "geojson", data: emptyLine(), promoteId: "t" });
    // Pointed at, it glows.
    map.addLayer({ id: "good-roads-glow", type: "line", source: "good-roads", minzoom: GOOD_ROADS_ZOOM, layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#6A4CFF", "line-width": pointedAt(14, 0), "line-blur": 5, "line-opacity": pointedAt(0.55, 0) } }, "route-casing");
    map.addLayer({ id: "good-roads-casing", type: "line", source: "good-roads", minzoom: GOOD_ROADS_ZOOM, layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#ffffff", "line-width": pointedAt(7, 5), "line-opacity": pointedAt(0.9, 0.5) } }, "route-casing");
    map.addLayer({ id: "good-roads-line", type: "line", source: "good-roads", minzoom: GOOD_ROADS_ZOOM, layout: { "line-join": "round" }, paint: { "line-color": "#6A4CFF", "line-width": pointedAt(3.5, 2.6), "line-opacity": pointedAt(1, 0.62), "line-dasharray": ["literal", [2, 1.6]] } }, "route-casing");
    // A wide, invisible line to point at: a 3.5 px one is hard to hit.
    map.addLayer({ id: "good-roads-hit", type: "line", source: "good-roads", minzoom: GOOD_ROADS_ZOOM, paint: { "line-color": "#000000", "line-width": 18, "line-opacity": 0.01 } }, "route-casing");
    // Before the great roads' own: over the route's line, the dot wins.
    startLineDot();
    map.on("mousemove", "good-roads-hit", (event) => hoverRoad(event));
    map.on("mouseleave", "good-roads-hit", () => hoverRoad(null));
    showGoodRoads();
    mapReady = true;
    pills?.shown(!saved);
    // The Layers tile (layers.js): satellite under everything Carve draws.
    layers = initLayers({ map: () => map, below: () => "good-roads-glow", toast, visible: () => !saved });
    for (const hook of mapReadyHooks) hook();
    addPins(map, { newTab: true });
    syncRoadsKey();
    drawRoute();
    drawPins();
    // A road kept from last time is the plan's first look; a plan still
    // waiting for its road fits again when the road comes.
    if (routable() && fitRoute() && plan.path) fitOnRoute = false;
  });
  map.on("click", onMapClick);
  map.on("dblclick", onMapDouble);
  // A phone: a long press opens the menu (a tap only pans and picks out).
  let pressing = null;
  const unpress = () => { clearTimeout(pressing?.timer); pressing = null; };
  map.on("touchstart", (event) => {
    unpress();
    if (!document.documentElement.classList.contains("phone") || event.points?.length !== 1) return;
    const at = { point: event.point, lngLat: event.lngLat };
    pressing = { x: event.point.x, y: event.point.y, timer: setTimeout(() => { pressing = null; pressedAt = Date.now(); navigator.vibrate?.(8); onMapClick(at, { press: true }); }, 500) };
  });
  // The long press is the menu, not the browser's own.
  map.getCanvas().addEventListener("contextmenu", (event) => { if (document.documentElement.classList.contains("phone")) event.preventDefault(); });
  map.on("touchmove", (event) => { if (pressing && Math.hypot(event.point.x - pressing.x, event.point.y - pressing.y) > 10) unpress(); });
  map.on("touchend", unpress);
  map.on("touchcancel", unpress);
  map.on("movestart", unpress);
  map.on("moveend", placeChips);
  map.on("zoomend", syncRoadsKey);
  map.on("moveend", () => {
    // Preview Turns' close looks aren't where they left the map.
    if (turns?.open) return;
    const center = map.getCenter();
    store.set(VIEW_KEY, { center: [Number(center.lng.toFixed(4)), Number(center.lat.toFixed(4))], zoom: Number(map.getZoom().toFixed(2)) });
  });
  map.on("movestart", closeClickMenu);
}

/// The visitor's town, roughly, from carve.run's own edge (no prompt, no
/// third party): the map starts there unless they've already moved it.
async function startNearVisitor() {
  if (LOCAL) return;
  try {
    const response = await fetch("/where", { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!response.ok) return;
    const { lat, lon } = await response.json();
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    if (map.getZoom() > 4 || plan.start || plan.end) return;
    map.jumpTo({ center: [lon, lat], zoom: 9 });
  } catch {
    // The whole country, then.
  }
}

const emptyLine = () => ({ type: "FeatureCollection", features: [] });

function drawRoute() {
  if (!mapReady) return;
  const line = plan.path?.geometry?.length ? plan.path.geometry : chainLine();
  drawLine(map.getSource("route"), line, line === plan.path?.geometry);
  map.setPaintProperty("route-line", "line-dasharray", plan.path ? null : ["literal", [1.5, 1.5]]);
  // A routed line's main roads named, zoomed in, as the apps do (Chris, 11/29).
  drawRoadNames(map, plan.path?.geometry?.length ? stretches(plan.path.geometry.map(([lon, lat]) => ({ lat, lon })), plan.path.instructions || []) : []).catch(() => {});
  const whole = $("whole-route");
  if (whole) whole.hidden = line.length < 2;
  placeChips();
}

// ── options: roads, avoids, reverse (the app's Options sheet) ────────
// Changing one re-routes, as in the app (RouteAuthoringModel): an imported
// route's own roads give way to the new ones. Avoids start off, as the
// app's do. Scenic and Shortest wait behind ?roads until QA has driven a
// web-made route with markers in the iPhone app (DevOps, 2026-11-07).

const AVOIDS = ["tolls", "unpaved", "ferries"];
const ROAD_CHOICE = (() => {
  try {
    if (new URLSearchParams(location.search).has("roads")) localStorage.setItem("carve.plan.roads", "1");
    return localStorage.getItem("carve.plan.roads") === "1";
  } catch {
    return new URLSearchParams(location.search).has("roads");
  }
})();

function setStyle(style) {
  if (style === (plan.style || "balanced")) return;
  edit(() => (plan.style = style));
}

function setAvoid(avoid, on) {
  const now = new Set(plan.avoids || []);
  if (on) now.add(avoid); else now.delete(avoid);
  edit(() => (plan.avoids = AVOIDS.filter((a) => now.has(a))));
}

/// Reversible: the ends trade places and the stops between run backwards;
/// a loop has one end, so only its points turn round (the app's invert).
function canReverse() {
  return loops() ? plan.waypoints.length > 1 : !!(plan.start && plan.end);
}

function reverseRoute() {
  if (!canReverse()) return;
  edit(() => {
    if (!loops()) {
      [plan.start, plan.end] = [plan.end, plan.start];
      // Their notes go with them. Save route sends both after the route,
      // which the server has already swapped them for (routes_notes_follow,
      // 0162): the same words, so nothing turns round twice.
      if (plan.markerNotes) plan.markerNotes = reversedNotes(plan.markerNotes);
    }
    plan.waypoints.reverse();
  });
}

function syncOptions() {
  $("roads-choice").hidden = !ROAD_CHOICE;
  for (const b of document.querySelectorAll("#options [data-style]")) b.setAttribute("aria-pressed", String(b.dataset.style === (plan.style || "balanced")));
  for (const input of document.querySelectorAll("#options [data-avoid]")) input.checked = (plan.avoids || []).includes(input.dataset.avoid);
  $("reverse").disabled = !canReverse();
  // Something other than the defaults: the pill says so.
  $("options-btn").classList.toggle("on", (plan.style || "balanced") !== "balanced" || (plan.avoids || []).length > 0 || (OWN && !!$("leave-btn").closest("#options") && upcoming(plan.leaveAt)));
}

function placePop(pop, button) {
  const r = button.getBoundingClientRect();
  pop.style.left = `${Math.max(16, Math.min(r.left, innerWidth - pop.offsetWidth - 16))}px`;
  pop.style.top = `${Math.min(r.bottom + 8, innerHeight - pop.offsetHeight - 16)}px`;
}

function openOptions() {
  syncOptions();
  $("options").hidden = false;
  $("options-btn").setAttribute("aria-expanded", "true");
  placePop($("options"), $("options-btn"));
  ($("options").querySelector('[aria-pressed="true"]:not([hidden] *)') || $("options").querySelector("[data-avoid]")).focus();
}

function closeOptions({ focus = false } = {}) {
  if ($("options").hidden) return;
  $("options").hidden = true;
  $("options-btn").setAttribute("aria-expanded", "false");
  if (focus) $("options-btn").focus();
}

function wireOptions() {
  $("options-btn").addEventListener("click", () => ($("options").hidden ? openOptions() : closeOptions()));
  for (const b of document.querySelectorAll("#options [data-style]")) b.addEventListener("click", () => { setStyle(b.dataset.style); syncOptions(); });
  for (const input of document.querySelectorAll("#options [data-avoid]")) input.addEventListener("change", () => setAvoid(input.dataset.avoid, input.checked));
  $("reverse").addEventListener("click", () => { reverseRoute(); syncOptions(); });
  document.addEventListener("pointerdown", (event) => {
    if ($("options").hidden || $("options").contains(event.target) || $("options-btn").contains(event.target)) return;
    closeOptions();
  });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("options").hidden) { closeOptions({ focus: true }); event.preventDefault(); } });
  addEventListener("resize", () => closeOptions());
}

// ── Your drafts: group drives not yet sent, on the planner's entry ──
let drafts = null;
function startDrafts() {
  drafts = initDraftsEntry({
    $, el, store,
    api: {
      rpc,
      account: () => (session ? { id: session.user.id, email: session.user.email || "" } : null),
      planFromPayload: (payload) => planFromPayload(payload, "your drive"),
    },
  });
  drafts.render();
}

// ── group mode: the planner as group.js's Route and Stops steps ──────

function startGroup() {
  $("panel").classList.add("group-mode");
  $("group").hidden = false;
  document.title = "Plan a Group Drive | Carve";
  // The email preview's frame: only this flow has one.
  const frame = Object.assign(el("iframe", "sd-preview-frame"), { id: "sd-preview-frame", title: "Email preview" });
  frame.setAttribute("sandbox", "");
  $("sd-preview-frame").replaceWith(frame);
  group = initGroup({
    $, el, store,
    plan: () => plan,
    render,
    map: () => map,
    mapReady: () => mapReady,
    onPlan: (hook) => planHooks.push(hook),
    onMapReady: (hook) => (mapReady ? hook() : mapReadyHooks.push(hook)),
    attachSearch,
    choosePlace: (role, place) => choosePlace(role, undefined, place),
    // The meeting place finder (item 9): the planner's `meet`, and its pins.
    findMeet: (at, day) => planner("meet", { at, ...(day ? { day } : {}) }),
    showGhost,
    mapCentre: () => (mapReady ? { lat: map.getCenter().lat, lon: map.getCenter().lng } : null),
    spotPins,
    // A day's legs are routes of their own: the planner shows one at a time.
    snapshot: () => JSON.parse(JSON.stringify(plan)),
    // The group drive's layout changed (the map shows only on Route).
    resizeMap: () => requestAnimationFrame(() => map?.resize()),
    toast,
    // Route's questions (the mock, 11/9): one way or round trip, the
    // roads Carve picks, and bringing a route in.
    setTrip: (trip) => setTrip(trip),
    setStyle: (style) => setStyle(style),
    startImport: () => setStartMode("import"),
    // Route's roads came or went: the "Along the way" card follows.
    renderAlong: () => renderAlongCard(),
    loadPlan: (next) => {
      settle();
      plan = { ...blankPlan(), ...(next ? JSON.parse(JSON.stringify(next)) : {}) };
      saved = false;
      history.back.length = 0;
      history.forward.length = 0;
      fitOnRoute = true;
      saveDraft();
      render();
      if (routable() && !plan.path) scheduleRoute();
      else if (plan.start && fitRoute()) fitOnRoute = !plan.path;
    },
    // The day's leave time is the route's: the forecast, the closures' month.
    setLeave: (ms) => {
      if (plan.leaveAt === ms) return;
      plan.leaveAt = ms;
      saveDraft();
      render();
    },
    // The Send step's (send.js): the page's calls, as the organizer.
    rpc,
    callFunction,
    account: () => (session ? { id: session.user.id, email: session.user.email || "", name: profile?.username || "" } : null),
    signIn: () => openAccount("choose", { saving: false, title: "Sign in to send" }),
    saveRoute: saveGroupRoute,
    planFromPayload: (payload) => planFromPayload(payload, "your drive"),
    adopt: (fields) => {
      Object.assign(plan, fields);
      saveDraft();
    },
  });
  $("g-import").addEventListener("click", () => setStartMode("import"));
  $("g-plan-map").addEventListener("click", () => setStartMode("plan"));
}

// ── a club drive's day (club v2's O5): the bar, its route, Done ──────

let driveDay = null;
// A club day with no route yet (Club-Drive-Drafts-Web §2): Your routes under the rows (day-pick.js); `dayPicked`
// the picked route's line once one is on the map ("" when it's linked as it is), null with none picked.
let dayPick = null;
let dayNoRoute = false;
let dayPicked = null;
let dayBlank = null;
let loadDayPlanNow = () => {};
let driveSaving = false;
// The day's route as it opened (its payload, less what saving stamps or the
// planner fills in by itself): Done saves only when it's different. Null:
// changes kept from before, so there's something to save. A saved route of
// theirs has one too, for ‹ (ownChanged).
let driveBaseline = null;
const driveKey = () => {
  if (!plan.path) return "";
  const { updatedAt, createdAt, startName, endName, elevationProfile, blurb, ...rest } = routePayload(plan, 0);
  return JSON.stringify({ ...rest, name: plan.name || "" });
};

async function startDriveDay() {
  $("panel").classList.add("drive-mode");
  // Done in the night bar (mock v11): the panel's own Done, which it hides.
  $("db-done").addEventListener("click", () => { if (!$("save").disabled) $("save").click(); });
  // Start over clears the planner, not the day (Chris, 11/25 night: it
  // wasn't clear which): the day keeps its route until a new one is Done.
  $("start-over-dialog").querySelector("p").textContent = "This clears the map so you can plan the day again. The drive keeps this day's route until you plan a new one.";
  // No Name field: the drive is named already (Chris, 11/10).
  $("route-name").hidden = true;
  document.querySelector('label[for="route-name"]').hidden = true;
  if (!session) return openAccount("choose", { saving: false, title: "Sign in to plan your drive" });
  const fresh = DRIVE.fresh ? await newDriveDetails() : null;
  if (DRIVE.fresh && !fresh) return;
  const day = initDriveDay({
    ids: DRIVE, $, el, rpc, fresh,
    userId: () => session?.user?.id || null,
    // What the planner doesn't make but the day's route has (its photo, its
    // maker, an app's leave time) kept through a save: a route moved onto
    // the day from someone's saved routes is still theirs (Chris, 11/25).
    planFromPayload: (payload) => ({ ...planFromPayload(payload, "your drive"), kept: keptFrom(payload) }),
    hasDraft: () => !!store.get(DRAFT_KEY)?.plan,
    loadPlan: (next) => loadDayPlan(next),
    done: (href) => driveDone(href, true),
  });
  function loadDayPlan(next) {
    {
      settle();
      // The day's own saved route: not an import to tell them about.
      plan = { ...blankPlan(), ...JSON.parse(JSON.stringify(next)), imported: null };
      // A start or end with no name (a saved route keeps none) gets the
      // place's: the start's is the drive link's "meet at" (startName).
      for (const spot of [plan.start, plan.end]) if (spot) spot.id ||= newUUID(() => crypto.randomUUID());
      saved = false;
      history.back.length = 0;
      history.forward.length = 0;
      fitOnRoute = true;
      render();
      if (routable() && !plan.path) scheduleRoute();
      else if (plan.start && fitRoute()) fitOnRoute = !plan.path;
    }
  }
  try {
    const got = await day.load();
    driveDay = day;
    // No route on this day yet, and no changes kept: the organizer's routes to start from.
    dayNoRoute = !got.route && !got.kept;
    loadDayPlanNow = loadDayPlan;
    if (dayNoRoute) {
      dayBlank = JSON.parse(JSON.stringify(plan));
      dayPick = mountDayPick($("day-pick"), { el, miles: () => miles, load: loadYourRoutes, pick: (row, why, link) => pickDayRoute(row, why, link) });
    }
    if (!DRIVE.fresh) savedDriveDetails();
    // The drive page's Import a route (Chris, 11/25; &import) and a day's
    // Replace route ▾ Plan a new route (&new): the day opens empty, on Import
    // or on Plan, whatever route or start it would have had. Done with
    // nothing made changes nothing; one made is a new route on the day.
    // Changes kept from before stay as they are.
    // They win over changes kept from before (Chris, 11/25 night: Import
    // opened on Plan, a visit's draft kept in its place; startOver), not over
    // this visit's own. &new on a day with no route keeps its start.
    const asked = new URLSearchParams(location.search);
    const empty = !got.kept && (asked.has("import") || (asked.has("new") && got.route));
    if (empty) {
      settle();
      plan = { ...blankPlan(), name: "", leaveAt: plan.leaveAt };
      if (asked.has("import")) startMode = "import";
    }
    // The day's route's marker notes (yours, or another organizer's); never an emptied day's, they're the old route's.
    if (!empty) loadMarkerNotes(plan.token || plan.driveRoute?.token || plan.notesFrom);
    // Nothing to show yet: the club's area, else this browser's, else US West.
    if (!plan.start && !plan.end && !plan.path) openNear(got.near || (await browserSpot()));
    // A new drive: its first Save always saves (there's nothing yet).
    driveBaseline = got.kept || DRIVE.fresh ? null : driveKey();
    if (got.kept) toast("Your changes to this day are back. Save route saves them.");
  } catch (failure) {
    // Not theirs to plan: the drive's page, which says what there is for them.
    if (["not_organizer", "not_found"].includes(failure.data?.message)) return location.replace(`/club/drive/?id=${encodeURIComponent(DRIVE.id)}&day=${DRIVE.day}`);
    toast(failure.message || "Couldn't open this drive.", true);
  }
  render();
  if (startMode === "import") setStartMode("import");
}

/// A new drive's details (drive-details.js): kept in the browser until Day 1
/// is saved, so a reload is back where it was; asked first, and again from
/// ‹ Details or Edit Details. → { org, details(), onBack() }, or null when
/// it's left (back to Club home, nothing made).
const DETAILS_KEY = DRIVE?.fresh ? `carve.newdrive.${DRIVE.org}.details` : null;
async function newDriveDetails() {
  const org = DRIVE.org;
  const home = `/club/?org=${encodeURIComponent(org)}`;
  let club;
  try { club = ((await rpc("orgs_mine", {})) || []).find((o) => o.id === org && o.role !== "member"); } catch {}
  if (!club) { location.replace(home); return null; }
  const onPlan = ["club", "group"].includes(club.tier);
  // Its free drive made and no plan: Keep planning drives first, as before
  // (App-Club-Planning §1: the free-drive check runs first, unchanged).
  if (!onPlan && club.free_drive_state !== "open") { location.replace(`${home}&startclub`); return null; }
  // Route Visibility: a new drive's (0251: nothing from the club).
  const info = { id: club.id, name: club.name, color: club.color || null, vis: visibilityOf(), join_mode: club.join_mode || null, free: !onPlan };
  // A club that needs a plan sees Keep planning drives first (App-Club-Planning
  // 12/07, Web Dev: before a route is planned, not after).
  const check = async (v) => {
    const ok = await rpc("drive_create_ok", { p_org_id: org, p_days: v.days.map((d) => ({ date: d.date })) });
    if (ok?.ok) return null;
    if (ok?.reason === "needs_plan") { location.replace(`${home}&startclub`); return "…"; }
    if (String(ok?.reason || "").startsWith("free_drive_limit")) return FREE_DRIVE_WORDS.limits;
    if (ok?.reason === "not_organizer") return "Only the club's organizers can plan its drives.";
    return "Couldn't check the drive. Try again.";
  };
  const kept = store.get(DETAILS_KEY);
  let values = kept?.values || blankDetails();
  const ask = (mode) => openDetails({ club: info, values, mode, check, userId: () => session?.user?.id || null });
  if (!kept?.started) {
    const got = await ask("new");
    if (!got) { store.remove(DETAILS_KEY); store.remove(DRAFT_KEY); location.href = home; return null; }
    values = got;
    store.set(DETAILS_KEY, { values, started: true });
  }
  const edit = async () => {
    const got = await ask("edit");
    if (!got) return;
    values = got;
    store.set(DETAILS_KEY, { values, started: true });
    driveDay?.refresh();
    drawCard();
    toast("Drive details saved.");
  };
  // The Drive details card at the top of the panel (board 13b).
  const drawCard = () => {
    placeCard(detailsCard(values, edit));
  };
  drawCard();
  return { org, details: () => values, onBack: edit };
}

/// The Drive details card at the top of the panel, above the day switch (board 13b).
function placeCard(card) {
  document.getElementById("dd-card")?.remove();
  const pills = $("db-days");
  (pills.classList.contains("in-panel") ? pills : $("intro")).before(card);
}

/// A saved drive's card. Edit Details is the drive's own page (Chris 12/21),
/// gone to at once by ?details. Organizers only (the planner on a drive's day
/// is theirs).
const detailsHref = () => `/club/new/?drive=${encodeURIComponent(DRIVE.id)}&day=${DRIVE.day}`;
async function savedDriveDetails() {
  const drive = driveDay.drive();
  let club = null;
  try { club = ((await rpc("orgs_mine", {})) || []).find((o) => o.id === drive?.org_id && o.role !== "member") || null; } catch {}
  if (!club) return;
  if (new URLSearchParams(location.search).has("details")) return location.replace(detailsHref());
  placeCard(detailsCard(detailsOf(drive), editDetails));
  drawAccess(drive);
}

/// Edit Details: a route changed here and not saved is asked about first (one
/// with no road yet can't be saved, only left).
function editDetails() {
  if (driveSaving) return;
  const changed = driveBaseline === null || history.back.length > 0 || driveKey() !== driveBaseline;
  if (!changed || !(plan.start || plan.end || plan.waypoints.length)) return exitDay();
  if (!plan.path) return askExit(detailsHref());
  $("details-dialog").returnValue = "";
  $("details-dialog").showModal();
}
/// Exit without saving? Yes goes to `to` (a drive's day). → false: not saved.
let exitTo = null;
function askExit(to) {
  exitTo = to;
  $("exit-dialog").returnValue = "";
  $("exit-dialog").showModal();
  return false;
}
/// A saved route of theirs left without its changes.
function leaveOwn() {
  newDriveLeft = true;
  clearTimeout(draftTimer);
  store.remove(DRAFT_KEY);
  goBack();
}
function exitDay(to = detailsHref()) {
  newDriveLeft = true;
  clearTimeout(draftTimer);
  store.remove(DRAFT_KEY);
  location.href = to;
}

/// The map's "Hidden from drivers · Unlocks in 2d 14h" while the route is
/// still hidden (board 13b), and "Hidden from drivers" once it's locked again,
/// with the switch on (app_flags' route_access, anyone may read it); Organizers
/// only says so whatever the switch, as the drive's page. None when drivers see it.
let accessOn = null;
let accessTimer = null;
async function drawAccess(drive) {
  const vis = visibilityOfDrive(drive.route_visibility), never = vis.who === "organizers";
  clearInterval(accessTimer);
  accessOn ||= rest("/rest/v1/app_flags?key=eq.route_access&select=value").then((rows) => rows?.[0]?.value === true).catch(() => false);
  const iso = (at) => (at ? new Date(at).toISOString() : null);
  const access = !never && (await accessOn) ? { unlocks_at: iso(unlockAt(vis, drive.days?.[0], drive.time_zone)), locks_at: iso(lockAt(vis, drive.days, drive.time_zone)) } : null;
  const words = () => (never ? ACCESS_WORDS.hidden : bannerText(access));
  let box = document.getElementById("pl-access");
  if (!words()) return box?.remove();
  if (!box) {
    box = el("div", "pl-access");
    box.id = "pl-access";
    box.setAttribute("role", "status");
    $("map").append(box);
  }
  const paint = () => {
    const t = words();
    if (!t) { clearInterval(accessTimer); return box.remove(); }
    box.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>';
    box.append(el("span", "", t));
  };
  paint();
  accessTimer = setInterval(paint, 60_000);
}

/// Where the browser is, when it has already said it may tell (never a
/// prompt), else carve.run's own rough guess; null on this machine.
async function browserSpot() {
  try {
    if ((await navigator.permissions?.query({ name: "geolocation" }))?.state === "granted") {
      const at = await new Promise((done, fail) => navigator.geolocation.getCurrentPosition(done, fail, { timeout: 5000, maximumAge: 600000 }));
      return { lat: at.coords.latitude, lon: at.coords.longitude };
    }
  } catch {}
  if (LOCAL) return null;
  try {
    const response = await fetch("/where", { cache: "no-store", signal: AbortSignal.timeout(4000) });
    const { lat, lon } = response.ok ? await response.json() : {};
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  } catch {
    return null;
  }
}

function openNear(spot) {
  const go = () => (spot ? map.jumpTo({ center: [spot.lon, spot.lat], zoom: 9 }) : map.jumpTo(US_WEST));
  if (!map) return;
  if (mapReady) go();
  else map.once("load", go);
}

/// Done (and the bar's back and day switch): the day's route saved when it
/// changed, set on the drive, then on to `href` (the drive page).
/// A club day's Save waiting on the account's name (E3-0, Chris's E2E 11/30):
/// where it goes once the username is claimed. Or on signing in again.
let driveAfterName = null;
/// The sign-in ran out while they planned: asked for, the route kept, then this same Save.
function signInForDay(href) {
  clearTimeout(draftTimer);
  store.set(DRAFT_KEY, { plan, saved: false, draftId: null });
  driveAfterName = href;
  openAccount("choose", { title: "Sign in to plan your drive" });
}
/// `leaving`: ‹ or a day pill, which may go without saving when there's no line to save (asked).
async function driveDone(href = driveDay?.back(), leaving = false) {
  if (!driveDay || driveSaving) return;
  // Places of theirs with no line yet (not a day that opened without one, as
  // it was) are a change like any other: the line first. One place alone, on
  // a day with no route, can't have one: nothing to save.
  const unlined = !plan.path && !!(plan.start || plan.end || plan.waypoints.length) && (driveBaseline !== "" || history.back.length > 0);
  const hadRoute = driveBaseline || plan.id || plan.driveRoute || plan.notesFrom;
  if (unlined && (routable() || hadRoute)) {
    if (!session || !(await accessToken())) return signInForDay(href);
    if (!(await lineReady(leaving && href)) || driveSaving) return;
  }
  // A day on another day's route: its notes alone changed still make it one of its own.
  const own = !!plan.notesFrom && !plan.id && notesToSend(plan.markerNotes || {}, plan.notesBase || {}, presentKeys(plan, loops())).length > 0;
  const unchanged = !own && driveBaseline !== null && driveKey() === driveBaseline;
  const toDay = href === driveDay.saved();
  if (!plan.path || (unchanged && plan.elevationProfile)) {
    // Nothing to save: no draft left behind either. A day left empty (Start
    // over, then back) keeps its route, and opens on it next time (Chris,
    // 11/25 night: Edit route opened blank, the day's route unchanged).
    // Its markers' notes changed alone still go to its route.
    const id = plan.id || plan.driveRoute?.id;
    if (plan.path && id && !(await syncMarkerNotes(id))) return;
    return exitDay(href);
  }
  if (!session || !(await accessToken())) return signInForDay(href);
  // A route needs its owner's profile (routes.owner_id → profiles): an
  // account that never claimed a username (signed in some way that skipped
  // it) gets one made, no question asked (Chris's E2E 11/30, E3-0: it failed
  // with "Couldn't save"); the name form only if that couldn't be done.
  if (!(await ensureProfile())) {
    driveAfterName = href;
    openAccount(nameStep());
    return;
  }
  $("save").disabled = true;
  busy(true, DRIVE.fresh ? "Making the drive…" : "Saving…");
  driveSaving = true;
  try {
    // The day's link shows the climb and the elevation line from the
    // route's elevationProfile. Plain /plan adds it after a save (enrich);
    // a day adds it before its one save, and a day saved without it (before
    // 11/11) gets it the next time it's opened and Done.
    if (!plan.elevationProfile) {
      try {
        plan.profile ||= await planner("profile", { path: plan.path.geometry });
        plan.elevationProfile = plan.profile?.elevationProfile || null;
      } catch {
        // Saved without it; the link shows the curves still.
      }
    }
    if (unchanged && !plan.elevationProfile) {
      location.href = href;
      return;
    }
    readyToSave();
    await driveDay.apart();
    const out = await saveGroupRoute(plan);
    // The route is the organizer's now, so Try again saves the same one (and
    // its link) rather than another.
    if (out.plan?.ownerId === session.user.id) Object.assign(plan, { id: out.plan.id, token: out.share_token, ownerId: out.plan.ownerId, createdAt: out.plan.createdAt });
    await driveDay.setRoute(out);
    // Off a route it shared with another day: the spoken notes come too, once.
    if (plan.notesRoute) {
      await rpc("route_notes_copy", { p_from: plan.notesRoute, p_to: out.route_id, p_sources: ["voice"] }).catch(() => null);
      plan.notesRoute = null;
    }
    if (!(await syncMarkerNotes(out.route_id))) return;
    clearTimeout(draftTimer);
    store.remove(DRAFT_KEY);
    if (DRIVE.fresh) store.remove(DETAILS_KEY);
    if (DRIVE.fresh || toDay) href = driveDay.saved();
    location.href = href;
  } catch (failure) {
    const code = failure?.data?.message || failure?.code || "";
    if (DRIVE.fresh && code === "needs_plan") return location.replace(`/club/?org=${encodeURIComponent(DRIVE.org)}&startclub`);
    const text = !DRIVE.fresh ? saveFailureText(failure)
      : code === "free_drive_limit" ? FREE_DRIVE_WORDS.limits
      // (0205) The registration link refused by the Web Risk check, or one Carve took down.
      : code === "link_unsafe" ? "This link can't be used." : "Couldn't make the drive. Try again.";
    $("save").disabled = false;
    if (!session) return signInForDay(href);
    toast(text, true, { stay: true });
  } finally {
    busy(false);
    driveSaving = false;
  }
}

// ── leave: when you'll drive (private; the user, 11/8) ───────────────
// Free no longer schedules a drive or asks Going (~/Carve/backlog/
// Free-Plans-Removal.md): the time is yours alone and only times the
// forecast and the closures' month. It's kept in the draft, never written
// to the route or a plan. Times in half hours, from now to a year ahead,
// in the browser's own time zone (as the app uses the phone's).

const APPLE_EPOCH_SECONDS = 978307200;
const DAY_MS = 86_400_000;
const upcoming = (ms) => Number.isFinite(ms) && ms > Date.now() - 3_600_000;
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a, b) => !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const dayText = (d) => d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const timeText = (d) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
let leaveDay = null;
let leaveMonth = null;
let leaveAnchor = null;

function syncLeave() {
  const on = upcoming(plan.leaveAt);
  $("leave-label").textContent = on ? `${dayText(new Date(plan.leaveAt))}, ${timeText(new Date(plan.leaveAt))}` : "Leave Now";
  $("leave-btn").classList.toggle("on", on);
}

/// The half hours still to come on `day`.
function timesFor(day) {
  const out = [];
  for (let i = 0; i < 48; i++) {
    const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(i / 2), (i % 2) * 30);
    if (t.getTime() > Date.now()) out.push(t);
  }
  return out;
}

const lastDay = () => dayStart(new Date(Date.now() + 364 * DAY_MS));

function renderCal() {
  const today = dayStart(new Date());
  const last = lastDay();
  $("cal-month").textContent = leaveMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  $("cal-prev").disabled = leaveMonth <= new Date(today.getFullYear(), today.getMonth(), 1);
  $("cal-next").disabled = new Date(leaveMonth.getFullYear(), leaveMonth.getMonth() + 1, 1) > last;
  const cal = $("cal");
  cal.replaceChildren();
  const names = [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(2026, 10, 1 + i).toLocaleDateString(undefined, { weekday: "narrow" }));
  for (const n of names) {
    const h = el("span", "dow", n);
    h.setAttribute("aria-hidden", "true");
    cal.append(h);
  }
  for (let i = 0; i < leaveMonth.getDay(); i++) cal.append(el("span"));
  const days = new Date(leaveMonth.getFullYear(), leaveMonth.getMonth() + 1, 0).getDate();
  for (let n = 1; n <= days; n++) {
    const day = new Date(leaveMonth.getFullYear(), leaveMonth.getMonth(), n);
    const b = el("button", sameDay(day, today) ? "today" : "", String(n));
    b.type = "button";
    b.dataset.day = String(day.getTime());
    b.setAttribute("aria-label", day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }));
    b.disabled = day < today || day > last || (sameDay(day, today) && !timesFor(day).length);
    const picked = sameDay(day, leaveDay);
    b.setAttribute("aria-selected", String(picked));
    b.tabIndex = picked ? 0 : -1;
    b.addEventListener("click", () => {
      leaveDay = day;
      renderCal();
      renderTimes();
      $("cal").querySelector('[aria-selected="true"]')?.focus();
    });
    cal.append(b);
  }
  if (!cal.querySelector('button[tabindex="0"]')) {
    const first = cal.querySelector("button:not(:disabled)");
    if (first) first.tabIndex = 0;
  }
}

/// The day's times; the same clock time if it's still there, else 8:00 AM,
/// else the first one left.
function renderTimes(minutes = Number($("leave-time").value)) {
  const times = timesFor(leaveDay);
  $("leave-time").replaceChildren(...times.map((t) => {
    const o = el("option", "", timeText(t));
    o.value = String(t.getHours() * 60 + t.getMinutes());
    return o;
  }));
  const values = times.map((t) => t.getHours() * 60 + t.getMinutes());
  const pick = [minutes, 8 * 60].find((m) => values.includes(m)) ?? values[0];
  if (pick !== undefined) $("leave-time").value = String(pick);
  syncLeaveSet();
}

function chosenLeave() {
  const m = Number($("leave-time").value);
  if (!leaveDay || !Number.isFinite(m)) return null;
  return new Date(leaveDay.getFullYear(), leaveDay.getMonth(), leaveDay.getDate(), Math.floor(m / 60), m % 60);
}

function syncLeaveSet() {
  const at = chosenLeave();
  $("leave-set").disabled = !at;
  $("leave-set").textContent = at ? `Set ${dayText(at)} at ${timeText(at)}` : "Set";
}

function openLeave(anchor) {
  closeOptions();
  const now = new Date();
  const set = upcoming(plan.leaveAt) ? new Date(plan.leaveAt) : null;
  leaveDay = set ? dayStart(set) : timesFor(now).length ? dayStart(now) : dayStart(new Date(now.getTime() + DAY_MS));
  leaveMonth = new Date(leaveDay.getFullYear(), leaveDay.getMonth(), 1);
  renderCal();
  renderTimes(set ? set.getHours() * 60 + set.getMinutes() : 8 * 60);
  $("leave-now").hidden = !set;
  leaveAnchor = anchor;
  anchor.setAttribute("aria-expanded", "true");
  $("leave").hidden = false;
  placePop($("leave"), anchor);
  $("cal").querySelector('button[tabindex="0"]')?.focus();
}

function closeLeave({ focus = false } = {}) {
  if ($("leave").hidden) return;
  $("leave").hidden = true;
  leaveAnchor?.setAttribute("aria-expanded", "false");
  if (focus) leaveAnchor?.focus();
}

const rpc = (name, body) => rest(`/rest/v1/rpc/${name}`, { method: "POST", body });

async function applyLeave(ms) {
  closeLeave({ focus: true });
  if (ms === plan.leaveAt) return;
  edit(() => (plan.leaveAt = ms), { geometry: false });
  forecastText = null;
  renderForecast();
  if (ms) askForecast();
  renderWhen();
}

function wireLeave() {
  // In Options (your own route, on a computer) it opens where Options was.
  $("leave-btn").addEventListener("click", () => ($("leave").hidden ? openLeave($("leave-btn").closest("#options") ? $("options-btn") : $("leave-btn")) : closeLeave()));
  $("cal-prev").addEventListener("click", () => { leaveMonth = new Date(leaveMonth.getFullYear(), leaveMonth.getMonth() - 1, 1); renderCal(); });
  $("cal-next").addEventListener("click", () => { leaveMonth = new Date(leaveMonth.getFullYear(), leaveMonth.getMonth() + 1, 1); renderCal(); });
  // Arrows move the day, a week up or down, across months.
  $("cal").addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    const at = event.target.closest?.("button[data-day]");
    if (!step || !at) return;
    event.preventDefault();
    const next = new Date(Number(at.dataset.day));
    next.setDate(next.getDate() + step);
    if (next.getMonth() !== leaveMonth.getMonth() || next.getFullYear() !== leaveMonth.getFullYear()) {
      leaveMonth = new Date(next.getFullYear(), next.getMonth(), 1);
      renderCal();
    }
    const b = $("cal").querySelector(`button[data-day="${dayStart(next).getTime()}"]`);
    if (b && !b.disabled) {
      $("cal").querySelectorAll("button").forEach((x) => (x.tabIndex = -1));
      b.tabIndex = 0;
      b.focus();
    }
  });
  $("leave-time").addEventListener("change", syncLeaveSet);
  $("leave-set").addEventListener("click", () => { const at = chosenLeave(); if (at) applyLeave(at.getTime()); });
  $("leave-now").addEventListener("click", () => applyLeave(null));
  document.addEventListener("pointerdown", (event) => {
    if ($("leave").hidden || $("leave").contains(event.target) || leaveAnchor?.contains(event.target)) return;
    closeLeave();
  });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("leave").hidden) { closeLeave({ focus: true }); event.preventDefault(); } });
  addEventListener("resize", () => closeLeave());
}

// ── the route's note: gone (Chris, 11/30) ─────────────────────────────

// No note to ask for, so no Save window (Chris, 11/25-30): Save Route
// saves. A note a route has is dropped on save (route-wire.js; the server
// strips it too).
function openSave(then) {
  saveDraft();
  then();
}

// ── saved: your own calendar ──────────────────────────────────────────

function renderWhen() {
  // Add to calendar: your own drive time, to your own calendar; nothing shared.
  $("ics").hidden = !upcoming(plan.leaveAt);
}

/// The drive as a calendar event (.ics): from the leave time for the
/// route's drive time with its stays, the link and the note with it.
function downloadICS() {
  if (!upcoming(plan.leaveAt)) return;
  const stays = plan.waypoints.reduce((sum, w) => sum + (w.type === "stop" ? w.stayMinutes || 0 : 0), 0);
  const start = new Date(plan.leaveAt);
  const end = new Date(plan.leaveAt + ((plan.path?.durationSeconds || 3600) + stays * 60) * 1000);
  const stamp = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const text = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, (m) => `\\${m}`);
  const link = shareLink();
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Carve//carve.run planner//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${plan.token}-${stamp(start)}@carve.run`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(plan.name || "Drive")}`,
    ...(plan.start?.label ? [`LOCATION:${text(plan.start.label)}`] : []),
    `DESCRIPTION:${text(`Drive it in Carve: ${link}`)}`,
    `URL:${link}`,
    "END:VEVENT", "END:VCALENDAR",
  ];
  // Lines longer than 75 octets fold onto the next with a space (RFC 5545).
  const fold = (line) => {
    const out = [];
    let rest = line;
    while (new TextEncoder().encode(rest).length > 75) {
      let cut = 74;
      while (new TextEncoder().encode(rest.slice(0, cut)).length > 74) cut--;
      out.push(rest.slice(0, cut));
      rest = " " + rest.slice(cut);
    }
    out.push(rest);
    return out.join("\r\n");
  };
  const blob = new Blob([lines.map(fold).join("\r\n") + "\r\n"], { type: "text/calendar" });
  const a = el("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(plan.name || "drive").replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-") || "drive"}.ics`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ── the forecast at the leave time (the weather function, as Android) ──
// At the start when you leave and at the end when you'd get there: the
// hour's when it's within the function's day and a half, the day's high
// and low within about a week, else not yet. Asked only when a leave time
// is set or the route is saved (DevOps, 11/7: WeatherKit's daily budget is
// shared with Android). On since the weather function answers carve.run
// (v24, CORS, deployed 2026-11-08 with the user's yes).

const FORECAST = true;
const CONDITIONS = {
  Clear: ["☀︎", "clear"], MostlyClear: ["☀︎", "mostly clear"], PartlyCloudy: ["⛅︎", "partly cloudy"], MostlyCloudy: ["☁︎", "mostly cloudy"],
  Cloudy: ["☁︎", "cloudy"], Foggy: ["🌫︎", "fog"], Haze: ["🌫︎", "haze"], Drizzle: ["☂︎", "drizzle"], Rain: ["☂︎", "rain"],
  HeavyRain: ["☂︎", "heavy rain"], Showers: ["☂︎", "showers"], ScatteredThunderstorms: ["⚡︎", "scattered storms"],
  Thunderstorms: ["⚡︎", "thunderstorms"], Snow: ["❄︎", "snow"], Flurries: ["❄︎", "flurries"], HeavySnow: ["❄︎", "heavy snow"],
  Sleet: ["❄︎", "sleet"], FreezingRain: ["❄︎", "freezing rain"], Windy: ["≋", "windy"], Breezy: ["≋", "breezy"],
};
// The function says them as WeatherKit's codes in lowerCamel ("mostlyCloudy").
const conditionOf = (code) => {
  const raw = String(code || "");
  return CONDITIONS[raw.charAt(0).toUpperCase() + raw.slice(1)] || ["", raw.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()];
};
const inUnits = (c) => Math.round(miles ? c * 9 / 5 + 32 : c);
const degrees = (c) => `${inUnits(c)}°`;
let forecastText = null;
let forecastAsk = 0;

/// What the forecast says at `at` (ms) for the area nearest `point`.
function forecastAt(areas, point, at) {
  if (!areas?.length) return null;
  const area = areas.reduce((best, a) => (Math.hypot(a.lat - point.lat, a.lon - point.lon) < Math.hypot(best.lat - point.lat, best.lon - point.lon) ? a : best));
  const hour = (area.hours || []).find((h) => { const t = Date.parse(h.date); return at >= t && at < t + 3_600_000; });
  if (hour) return { kind: "hour", temp: hour.temperatureCelsius, condition: hour.condition };
  const zone = area.timeZone || undefined;
  const dayOf = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: zone });
  const day = (area.days || []).find((d) => dayOf(Date.parse(d.date) + 12 * 3_600_000) === dayOf(at));
  if (day) return { kind: "day", high: day.highCelsius, low: day.lowCelsius, condition: day.condition };
  return null;
}

function forecastWords(start, end, endName) {
  const say = (f) => (f.kind === "hour" ? degrees(f.temp) : `${inUnits(f.low)}–${degrees(f.high)}`);
  const [icon, words] = conditionOf(start.condition);
  const there = end ? `, ${say(end)} ${endName ? `in ${endName}` : "at the end"}` : "";
  return `${icon ? icon + " " : ""}${say(start)} at the start${there}, ${words}`.replace(/\s+,/g, ",");
}

async function askForecast() {
  if (!FORECAST || !plan.path || !plan.start) return;
  const ask = ++forecastAsk;
  const leave = upcoming(plan.leaveAt) ? plan.leaveAt : Date.now();
  const stays = plan.waypoints.reduce((sum, w) => sum + (w.type === "stop" ? w.stayMinutes || 0 : 0), 0);
  const arrive = leave + ((plan.path.durationSeconds || 0) + stays * 60) * 1000;
  const endPoint = loops() ? null : plan.end;
  const points = [plan.start, ...(endPoint ? [endPoint] : [])].map((p) => ({ lat: p.lat, lon: p.lon }));
  let text = null;
  try {
    const response = await fetch(`${FUNCTIONS}/weather`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      body: JSON.stringify({ points, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    });
    const data = response.ok ? await response.json() : null;
    const start = forecastAt(data?.areas, plan.start, leave);
    const end = endPoint ? forecastAt(data?.areas, endPoint, arrive) : null;
    text = start ? forecastWords(start, end, endPoint ? town(endPoint) : null)
      : "The forecast for that day comes about a week before.";
  } catch {
    text = null;
  }
  if (ask !== forecastAsk) return;
  forecastText = text;
  renderForecast();
}

function renderForecast() {
  const on = FORECAST && !!forecastText;
  $("forecast").hidden = !on;
  $("forecast").textContent = on ? forecastText : "";
  const at = upcoming(plan.leaveAt) ? new Date(plan.leaveAt) : null;
  $("s-forecast").hidden = !on;
  $("s-forecast").textContent = on ? `${at ? `Forecast for ${dayText(at)} at ${timeText(at)}` : "Forecast now"}: ${forecastText}` : "";
  if (on) $("closures").hidden = false;
}

// ── along the way: closures on the route (the app's RoadClosures) ─────

let catalogRoads = [];
let flaggedSlugs = null;
let closuresFor = null;

async function loadFlagged() {
  try {
    const response = await fetch("/drives/traffic.json", { cache: "no-cache" });
    const data = response.ok ? await response.json() : null;
    flaggedSlugs = new Set(Object.keys(data?.flagged || {}));
  } catch {
    flaggedSlugs = new Set();
  }
  closuresFor = null;
  renderClosures();
}

/// The month the drive's in, 1–12: the leave time's, or now's.
function driveMonth() {
  return new Date(upcoming(plan.leaveAt) ? plan.leaveAt : Date.now()).getMonth() + 1;
}

// ── smart planning: ✦ Suggest under the fields (Chris, 11/10; O5 v37) ──
// suggest.js: meeting places at the start, stops along the route, places
// near the end, as pins with a card. Individual (Apex, which a paid club's
// organizers hold too): apex_mine's `held` is the account's own Apex,
// never a drive pass's routes. null: not known (no apex_mine there yet);
// the planner's 403 has the last word either way.
const planZone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; } })();
let smart = null;
let smartFor; // the account `smart` is for (null: a guest)
let suggest = null;

// ── Club's tools (Chris, 12/26): Preview Turns and new notes are Club's after
// the club's first drive (club-lock-words.js). Asked once an account; till
// it's known, or when it can't be, nothing's locked. ──
let toolOrgs = null; // the clubs they organize (a guest's: none)
let toolsFor; // the account they're for
let toolsAsked = Promise.resolve();
function checkTools() {
  const id = session?.user?.id || null;
  if (id === toolsFor) return;
  toolsFor = id;
  toolOrgs = id ? null : [];
  drawTools();
  if (id) askTools(id);
}
function askTools(id) {
  toolsAsked = rpc("orgs_mine", {}).then((orgs) => {
    if (toolsFor !== id || !Array.isArray(orgs)) return;
    toolOrgs = orgs;
    drawTools();
  }).catch(() => { if (toolsFor === id) { toolsFor = undefined; toolOrgs = null; } }); // asked again at the next look
}
/// The page drawn again when that changes what's locked on it.
const drawTools = () => { if ($("turns-go").classList.contains("locked") !== !!toolsLock()) render({ keepTyping: true }); };
/// → null when they're theirs; else { org }, the club to upgrade, or none yet.
function toolsLock() {
  if (!toolOrgs || GROUP) return null;
  const club = DRIVE ? DRIVE.org || driveDay?.drive()?.org_id : NEWDRIVE?.org || LIBRARY;
  return DRIVE && !club ? null : lockOf(toolOrgs, club || "");
}
/// Locked: its window instead, and true.
async function lockedOut(tool) {
  checkTools();
  // Locked when last asked: the club may have its plan by now, paid for in another tab or by its owner.
  const again = !!session && !!toolsLock();
  if (again) askTools(session.user.id);
  if (again || !toolOrgs) await Promise.race([toolsAsked, new Promise((done) => setTimeout(done, 3000))]);
  const lock = toolsLock();
  if (!lock) return false;
  try {
    await (await import("/assets/club-lock.js?v=64cd5c519b")).openLock(tool, lock.org);
  } catch {
    toast("That didn't open. Check your connection and try again.", true);
  }
  return true;
}

function checkSmart() {
  const id = session?.user?.id || null;
  if (id === smartFor) return;
  smartFor = id;
  smart = id ? null : false;
  suggest?.refresh();
  if (!id) return;
  rpc("apex_mine", {}).then((a) => {
    if (smartFor !== id) return;
    smart = a?.held === true;
    suggest?.refresh();
  }).catch(() => {});
}

function startSuggest() {
  suggest = initSuggest({
    el, planner,
    plan: () => plan,
    map: () => map,
    mapReady: () => mapReady,
    choosePlace,
    addStop: addSuggestedStop,
    miles,
    zone: planZone,
    upcoming,
    smart: () => smart,
    lock: () => { smart = false; },
    signedIn: () => !!session,
    signIn: () => openAccount("choose", { saving: false }),
    fitPadding,
    mapCentre: () => (mapReady ? { lat: map.getCenter().lat, lon: map.getCenter().lng } : null),
    driveDay: () => driveDay?.day() || null,
  });
}

// ── the place pills over the map (Chris, 11/11; place-pills.js) ──
let pills = null;
let layers = null;
function startPills() {
  pills = initPills({
    el, planner, miles,
    // The board's five, words only.
    ...(OWN ? { kinds: ["gas", "coffee", "food", "rest_area", "viewpoint"], plain: true } : {}),
    plan: () => plan,
    map: () => map,
    mapReady: () => mapReady,
    addStop: addSuggestedStop,
    closeSuggest: () => suggest?.close(),
  });
}

/// A suggestion picked as a stop: in route order.
function addSuggestedStop(place) {
  if (plan.waypoints.length >= MAX_WAYPOINTS) return toast(`A route holds up to ${MAX_WAYPOINTS} stops and waypoints.`, true);
  const type = stopCount() < MAX_STOPS ? "stop" : "marker";
  if (type !== "stop") toast(`A route has up to ${MAX_STOPS} stops, so this one is a waypoint.`);
  const spot = { id: newUUID(() => crypto.randomUUID()), lat: place.lat, lon: place.lon, label: clip(place.name, MOST_LABEL_CHARACTERS), type, ...lineOfPlace(place) };
  const inGap = !!gap, road = !!lineNow();
  edit(() => plan.waypoints.splice(bestSlot(spot), 0, spot));
  findPlaces();
  if (inGap && type === "stop") sayAdded(spot.id, road);
  else if (!inGap) toast(`${spot.label} is a stop now.`);
  // Picked in Add a stop on a phone: back to the route.
  if (document.documentElement.classList.contains("adding-stop")) phoneAddStop(false);
}

/// Add a stop on a phone (the mock's screen 5): a search field and the
/// place chips (off the map); no ✦ Suggest on phones (Chris, 11/16: "its
/// cluttered"; desktop keeps it). A pick goes back to the route.
let addSheet = null;
let pillsHome = null;
function phoneAddStop(open) {
  const root = document.documentElement;
  if (open && !root.classList.contains("phone")) return;
  if (!addSheet) {
    addSheet = el("section", "phone-add");
    addSheet.setAttribute("aria-labelledby", "phone-add-h");
    const head = el("div", "phone-add-head");
    const h = el("h2", "", "Add a stop");
    h.id = "phone-add-h";
    h.tabIndex = -1;
    const x = el("button", "act-x", "✕");
    x.type = "button";
    x.setAttribute("aria-label", "Close Add a stop");
    x.addEventListener("click", () => phoneAddStop(false));
    head.append(h, x);
    const search = el("ol", "rows");
    search.append(addRow({ after: () => phoneAddStop(false) }));
    search.querySelector("input").placeholder = "Search for a place";
    // The title and search pinned at the top while the rest scrolls under them (QA, 11/16).
    const pin = el("div", "phone-add-pin");
    pin.append(head, search);
    addSheet.append(pin, el("div", "pill-slot"));
    $("plan-view").querySelector(".scroll").prepend(addSheet);
    pillsHome = [$("place-bar").parentNode, $("place-bar").nextSibling];
  }
  if (root.classList.contains("adding-stop") === open) return;
  root.classList.toggle("adding-stop", open);
  if (open) {
    addSheet.querySelector(".pill-slot").append($("place-bar"));
    // Half: the places' pins on the map above (typing in the search takes it full).
    sheet.set(plan.path ? "half" : "full");
    $("phone-add-h").focus({ preventScroll: true });
  } else {
    closeGap();
    pillsHome[0].insertBefore($("place-bar"), pillsHome[1]);
    suggest?.close();
    pills?.hide();
    sheet.set("half");
  }
}

// ── the group planner's "Along the way" (the approved mock, 11/9) ──────
// On Route's Roads and stops: Rest stops, Landmarks and Vista points from
// the planner's `along`, asked once a tap ("Look along the route"), each
// with "+ Stop". Kept while the start and end stay; a new start or end
// asks again. No restrooms (the decision, 11/9: none without OSM).
let alongKey = null; // the start, end and trip the shown answer is for
let alongData = null;
let alongTab = "rest";
let alongPins = null;
const alongKeyNow = () => JSON.stringify([plan.start?.lat, plan.start?.lon, plan.end?.lat, plan.end?.lon, plan.trip]);

function renderAlongCard() {
  const on = !!group && document.body.dataset.roads === "1" && !!plan.path?.geometry;
  $("along").hidden = !on;
  if (!on) { alongPins?.clear(); alongPins = null; return; }
  if (alongKey && alongKey !== alongKeyNow()) { alongData = null; alongKey = null; $("along-said").textContent = ""; }
  $("along-go").hidden = !!alongData;
  $("along-tabs").replaceChildren(...ALONG_TABS.map((tab) => {
    const b = el("button", "along-tab", tab.label);
    b.type = "button";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(tab.key === alongTab));
    b.addEventListener("click", () => { alongTab = tab.key; renderAlongCard(); });
    return b;
  }));
  drawAlong();
}

function drawAlong() {
  alongPins?.clear();
  alongPins = null;
  const list = $("along-list");
  if (!alongData) return list.replaceChildren();
  const items = alongCard(alongData, { miles })[alongTab];
  list.replaceChildren(...items.map((x, i) => {
    const li = el("li", "along-item");
    li.dataset.n = String(i);
    li.append(el("span", "num", String(i + 1)));
    const text = el("span", "along-text");
    text.append(el("b", "", x.title), el("span", "dim small", x.sub));
    const add = el("button", "pill grey small", "+ Stop");
    add.type = "button";
    add.setAttribute("aria-label", `Add ${x.title} as a stop`);
    add.addEventListener("click", () => addSuggestedStop(x.place));
    li.addEventListener("mouseenter", () => alongPins?.setActive(i));
    li.append(text, add);
    return li;
  }));
  if (!items.length) list.append(el("li", "dim small", `No ${ALONG_TABS.find((t) => t.key === alongTab).label.toLowerCase()} found along this route.`));
  alongPins = spotPins(items.map((x) => x.place), (place) => addSuggestedStop(place), (i) => {
    for (const li of list.querySelectorAll(".along-item")) li.classList.toggle("on", li.dataset.n === String(i));
  });
}

async function lookAlong() {
  const path = plan.path?.geometry;
  if (!path) return;
  const key = alongKeyNow();
  $("along-go").disabled = true;
  $("along-said").textContent = "Looking along the route…";
  try {
    const stops = plan.waypoints.filter((w) => w.type === "stop").map((w) => ({ lat: w.lat, lon: w.lon, stayMinutes: w.stayMinutes || 0 }));
    const leaveAt = upcoming(plan.leaveAt) ? plan.leaveAt : null;
    const answer = await planner("along", { path, durationSeconds: plan.path.durationSeconds, stops, ...(leaveAt ? { leaveAt, zone: planZone } : {}) });
    if (alongKeyNow() !== key) return;
    alongData = answer;
    alongKey = key;
    $("along-said").textContent = "";
    renderAlongCard();
  } catch (failure) {
    $("along-said").textContent = failure.message || "Couldn't look along the route. Try again.";
  } finally {
    $("along-go").disabled = false;
  }
}

function renderClosures() {
  renderAlongCard();
  const path = plan.path?.geometry;
  const month = driveMonth();
  const key = path && catalogRoads.length && flaggedSlugs ? `${month}` : null;
  if (!key) {
    $("closures").hidden = $("forecast").hidden;
    return;
  }
  if (closuresFor?.path === path && closuresFor.key === key) return;
  closuresFor = { path, key };
  const itself = plan.fromRoad ? catalogRoads.find((r) => r.s === plan.fromRoad.slug)?.t : null;
  const hints = closures(path, catalogRoads, flaggedSlugs, month, itself);
  const list = $("closure-list");
  list.replaceChildren($("forecast"), ...hints.map((hint) => {
    const li = el("li");
    const later = month !== new Date().getMonth() + 1 ? month : null;
    li.append(el("b", "", closureTitle(hint, later)), el("span", "", closureWords(hint) + " "));
    if (!hint.itself) {
      const a = el("a", "", `About ${hint.name}`);
      a.href = `/drives/${encodeURIComponent(hint.slug)}/`;
      a.target = "_blank";
      a.rel = "noopener";
      li.append(a);
    }
    return li;
  }));
  $("closures").hidden = !hints.length && $("forecast").hidden;
}

// ── good roads: Carve's drives on the map ────────────────────────────
// Every one of Carve's drives in view, a dashed violet line (the app's
// Explore roads), from the planner's first look, route or no route.
// Pointing at one shows its name beside the cursor; a click on it is a
// click on the map (its menu: Start here, Add a stop…), with the road's
// card beside the menu. No adding a whole road: from a start to a
// destination it pulled the route miles the wrong way and back (the user,
// 2026-10-29).

/// The map's key: what the dashed lines are, while they're on the map.
function syncRoadsKey() {
  $("legend").hidden = !mapReady || saved || map.getZoom() < GOOD_ROADS_ZOOM;
}

/// Below this zoom, a country of dashed lines is a tangle, not roads.
const GOOD_ROADS_ZOOM = 6;
let roadsByToken = new Map();

async function showGoodRoads() {
  let rows = [];
  try {
    const response = await fetch("/drives/roads.json", { cache: "default" });
    if (response.ok) rows = await response.json();
  } catch {
    // No roads, then: the planner works the same without them.
  }
  if (!Array.isArray(rows) || !mapReady) return;
  roadsByToken = new Map(rows.map((road) => [road.t, road]));
  catalogRoads = rows;
  renderClosures();
  map.getSource("good-roads").setData({
    type: "FeatureCollection",
    features: rows.filter((road) => lineOf(road).length >= 2).map((road) => ({
      type: "Feature", geometry: { type: "LineString", coordinates: lineOf(road) }, properties: { t: road.t },
    })),
  });
}

/// The great road at a point on the map; on a phone, within a finger's
/// slop of it (QA/Chris, 11/16: a finger missed the 18 px line).
const TOUCH_SLOP = 14;
const roadAt = (point) => {
  if (!map.getLayer("good-roads-hit")) return null;
  const s = document.documentElement.classList.contains("phone") ? TOUCH_SLOP : 0;
  // As numbers: a plain { x, y } the map takes for options, and searches all of it.
  const where = s ? [[point.x - s, point.y - s], [point.x + s, point.y + s]] : [point.x, point.y];
  const token = map.queryRenderedFeatures(where, { layers: ["good-roads-hit"] })[0]?.properties?.t;
  return token ? roadsByToken.get(token) : null;
};

/// The road's bend, white in its level's colour, as the apps mark it.
function twistMark(road, size = 14) {
  const l = level(road.b);
  if (!l) return "";
  return `<span class="twist" style="background:${l.colour}" title="${l.title}"><svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${l.path}" fill="none" stroke="#fff" stroke-width="${l.weight + 0.6}" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
}

/// The name beside the cursor while it's on a road; gone off it.
let pointedRoad = null;
function hoverRoad(event) {
  const tag = $("road-hover");
  const road = event && !saved && !turns?.open && !lineDot?.shown && $("click-menu").hidden ? roadAt(event.point) : null;
  // The road pointed at stands out from the rest.
  if ((road?.t ?? null) !== pointedRoad) {
    if (pointedRoad) map.setFeatureState({ source: "good-roads", id: pointedRoad }, { hover: false });
    pointedRoad = road?.t ?? null;
    if (pointedRoad) map.setFeatureState({ source: "good-roads", id: pointedRoad }, { hover: true });
  }
  if (!road) {
    tag.hidden = true;
    map.getCanvas().style.cursor = "";
    return;
  }
  map.getCanvas().style.cursor = "pointer";
  if (tag.dataset.t !== road.t) {
    tag.dataset.t = road.t;
    tag.innerHTML = `${twistMark(road)}<span>${escapeHTML(road.n)}</span>`;
  }
  tag.style.transform = `translate(${event.point.x + 16}px, ${event.point.y - 44}px)`;
  tag.hidden = false;
}

/// The road, as the click menu's header: its picture, name, how twisty,
/// length and time, and its page.
function roadHeader(road) {
  const head = el("div", "road-head");
  const l = level(road.b);
  const length = Number.isFinite(road.m) ? formatDistance(road.m * 1609.344, miles) : null;
  const facts = [
    l ? `<span class="lvl" style="color:${l.colour}">${l.title}</span>` : "",
    length ? `${length.value} ${length.unit}` : "",
    Number.isFinite(road.min) ? formatDuration(road.min * 60) : "",
  ].filter(Boolean).map((f) => `<span class="fig">${f}</span>`).join("");
  head.innerHTML = `
    ${road.i ? `<img src="${escapeHTML(road.i)}" alt="">` : ""}
    <div class="rh-body">
      <div class="rh-name">${twistMark(road, 13)}<b>${escapeHTML(road.n)}</b></div>
      <div class="rh-facts">${facts}</div>
      <a href="/drives/${encodeURIComponent(road.s)}/" target="_blank" rel="noopener">About this road →</a>
    </div>`;
  return head;
}

/// The plan's points in order, as [lon, lat]: start, waypoints, end (the
/// start again on a loop).
function chainPoints() {
  const points = [plan.start, ...plan.waypoints];
  points.push(loops() ? plan.start : plan.end);
  return points.filter(Boolean).map((p) => [p.lon, p.lat]);
}

const routePace = () => (plan.path?.durationSeconds > 0 ? plan.path.distanceMeters / plan.path.durationSeconds : NaN);

/// What a plan is, for telling whether it's still the drive it came from:
/// its ends, its points and their kinds, its trip and its name.
function roadShape() {
  const at = (p) => (p ? [p.lat, p.lon] : null);
  return JSON.stringify([at(plan.start), at(plan.end), plan.waypoints.map((w) => [w.lat, w.lon, w.type, w.stayMinutes || 0]), plan.trip, plan.name || ""]);
}

/// Roads taken back out after routing, for each plan: not offered again on it.
const turnedBack = new WeakMap();
const turnedBackOf = () => turnedBack.get(plan) || turnedBack.set(plan, new Set()).get(plan);

/// How a road joins the plan as it is now: with a start and an end, the
/// stretch of it that fits the route, driven the route's way (the app's
/// PlanRoads.fit; the user, 2026-11-04: a road added whole meant driving to
/// one end, all of it, and back); a plan with only a start, or none, the
/// whole road where it adds least. One with no stretch that fits doesn't go
/// in (the app's 9d8666788: placed whole, it doubled a road the route
/// drives, or went in the wrong way round): `{ why }` says which.
function joinRoad(road) {
  const chain = chainPoints();
  if (chain.length < 2) return wholeRoad(road, chain, routePace());
  const routed = plan.path?.geometry?.length >= 2;
  const input = { path: routed ? plan.path.geometry : chainLine(), chain, metersPerSecond: routePace(), pathIsRoad: routed };
  const fitted = turnedBackOf().has(road.t) ? null : fitRoad(road, input);
  if (fitted) return fitted;
  return isOnRoute(road, input)
    ? { why: `${road.n} is on your route already.`, note: "It's on your route already" }
    : { why: `${road.n} doesn't fit this route.`, note: "Doesn't fit this route" };
}

/// A road into the plan: the stretch that fits (or the whole road), its
/// first end named for the road, points along it to keep the router on it,
/// its far end by the catalog's name when it reaches it (PlanRoads.points).
/// With no route yet, it is the route: its ends the start and the end.
function driveWholeRoad(road, placed = joinRoad(road), check = { left: ["cut", "further", "reverse"] }) {
  if (placed.why) return toast(placed.why, true);
  const points = roadPoints(placed);
  const spot = (p) => ({ id: newUUID(() => crypto.randomUUID()), lat: round(p.at[1]), lon: round(p.at[0]), label: p.label ? clip(p.label, MOST_LABEL_CHARACTERS) : null });
  const fresh = !plan.start && !plan.end;
  const added = fresh ? points.slice(1, -1) : points;
  if (plan.waypoints.length + added.length > MAX_WAYPOINTS) {
    return toast(`A route holds up to ${MAX_WAYPOINTS} stops and waypoints.`, true);
  }
  // What it said it adds, and the trip's time before (the first try's).
  const promised = check.promised ?? placed.seconds;
  const before = "before" in check ? check.before : plan.path?.geometry?.length >= 2 ? plan.path.durationSeconds : undefined;
  edit(() => {
    if (fresh) {
      plan.start = spot(points[0]);
      if (!loops()) plan.end = spot(points[points.length - 1]);
    }
    const at = fresh || !plan.start ? plan.waypoints.length : Math.min(placed.index, plan.waypoints.length);
    plan.waypoints.splice(at, 0, ...added.map((p) => ({ ...spot(p), type: "marker" })));
  });
  // The whole plan is this drive: Save opens its page while it stays so.
  // Its guide's name and length too: Drafts lists the road by the guide's
  // name, not the map's (Tail of the Dragon, not Calderwood Highway).
  plan.fromRoad = fresh ? { slug: road.s, name: road.n, meters: Number.isFinite(road.m) ? Math.round(road.m * (Number.isFinite(placed.share) ? placed.share : 1) * 1609.344) : null, shape: roadShape() } : null;
  saveDraft();
  const share = Number.isFinite(placed.share) ? placed.share : 1;
  const length = Number.isFinite(road.m) ? formatDistance(road.m * share * 1609.344, miles) : null;
  toast(`Added ${road.n}${length ? `: +${length.value} ${length.unit}, about ${formatDuration(fresh ? placed.roadSeconds : placed.seconds)}` : ""}.`);
  // Into a route, it's looked over once it's routed.
  roadCheck = fresh ? null : { placed, promised, before, left: check.left, original: check.original ?? placed, shape: roadShape() };
}

/// The road just added, to look over once the plan's routed with it.
let roadCheck = null;

/// Once the road with the new road's points is in, it's held to what was
/// promised (the app's HomePlan.checkRouted; the user, 2026-11-04: adding a
/// road must never make a U-turn). A U-turn through either end of the
/// stretch (the router carries on past a waypoint and turns round where it
/// can) has that end cut back and the road asked for again, once; still
/// there, the road comes out again. Adding far more time than it said, it
/// comes out again. Out, it's not offered again on this plan, and the
/// driver's told why. A change in between leaves it be.
/// A road just added that the plan can't be routed with, when it was routed
/// before: out again as it went in, still offered (it may route later), the
/// driver told (the app's abcc4ed56). A plan with no road before is left be.
function unroutedRoad() {
  const check = roadCheck;
  roadCheck = null;
  if (!check || check.shape !== roadShape() || !Number.isFinite(check.before)) return false;
  restore(history.back.pop());
  toast(`${check.placed.road.n} couldn't be routed, so it wasn't added.`, true);
  return true;
}

function checkAddedRoad() {
  const check = roadCheck;
  roadCheck = null;
  if (!check || check.shape !== roadShape() || !plan.path?.geometry?.length) return;
  const verdict = routedVerdict(check.placed, {
    path: plan.path.geometry, promised: check.promised, before: check.before, now: plan.path.durationSeconds,
    left: check.left, original: check.original, duration: formatDuration,
  });
  if (verdict.action === "keep") return;
  // The add taken back for good: undone, with nothing to redo.
  restore(history.back.pop());
  if (verdict.action === "retry") return driveWholeRoad(check.placed.road, verdict.road, { left: verdict.left, original: check.original, promised: check.promised, before: check.before });
  turnedBackOf().add(check.placed.road.t);
  toast(verdict.why, true);
  // Counted, so the next one can be found (DevOps, 11/15): the road, why,
  // which end, about where (to 0.01°, about a kilometre); nothing of who.
  if (verdict.refused) track("Road Refused", { road: check.placed.road.s || check.placed.road.n, reason: verdict.refused.reason, end: verdict.refused.end || "", near: verdict.refused.at ? `${verdict.refused.at[1].toFixed(2)},${verdict.refused.at[0].toFixed(2)}` : "", platform: "web" });
}

/// Straight lines between the points while the road is on its way.
function chainLine() {
  const points = [plan.start, ...plan.waypoints, loops() ? plan.start : plan.end].filter(Boolean);
  return points.map((p) => [p.lon, p.lat]);
}

/// The app's marks: a flag for the start, a checkered flag for the end.
const MARKS = {
  start: '<svg aria-hidden="true"><use href="#i-flag"/></svg>',
  dest: '<svg aria-hidden="true"><use href="#i-flag-checkered"/></svg>',
};

/// A pin: the map moves the wrapper, so the mark inside can grow on hover
/// without its scale carrying the pin's position off with it.
function pinElement(kind, label) {
  const wrap = document.createElement("div");
  wrap.className = "pin-wrap";
  const el = document.createElement("div");
  el.className = `pin ${kind}`;
  if (kind === "start" || kind === "dest") el.innerHTML = MARKS[kind];
  else if (label) el.textContent = label;
  wrap.append(el);
  wrap.addEventListener("click", (event) => event.stopPropagation());
  return wrap;
}

function drawPins() {
  if (!mapReady) return;
  for (const marker of pins) marker.remove();
  pins.length = 0;
  const labels = markerLabels(plan.waypoints);
  const add = (point, kind, label, onMove, title) => {
    const el = pinElement(kind, label);
    el.setAttribute("aria-label", title);
    const role = kind === "start" ? "start" : kind === "dest" ? "end" : "waypoint";
    // A note on this marker: the map's note badge on its pin.
    if (plan.markerNotes?.[markerKey(role, point)]) el.append(Object.assign(document.createElement("span"), { className: "pin-note" })); // a plain teal dot (Chris, 12/01: no pencil)
    const marker = new maplibregl.Marker({ element: el, draggable: !turns?.open }).setLngLat([point.lon, point.lat]).addTo(map);
    el.addEventListener("mouseenter", () => showPinTip(point, kind, label, marker));
    el.addEventListener("mouseleave", hidePinTip);
    // A click (not a drag) on the pin: its note.
    let dragged = false;
    marker.on("dragstart", () => { dragged = true; closeClickMenu(); });
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      if (dragged) { dragged = false; return; }
      // The second click of the double-click that put it here.
      if (clicked?.id === point.id && Date.now() - clicked.when < DOUBLE_MS) return;
      closeClickMenu();
      openMarkerNote(role, point);
    });
    // A right-click: its menu (never on a phone, whose long press sends this
    // too). Not a drag: the map doesn't hear the button go down. Pressed to be
    // dragged, no menu is left over the map to catch it.
    el.addEventListener("mousedown", (e) => { if (e.button === 2 || e.ctrlKey) e.stopPropagation(); else closeClickMenu(); });
    el.addEventListener("contextmenu", (e) => {
      if (!canPointMenu()) return;
      e.preventDefault();
      e.stopPropagation();
      const at = map.project(marker.getLngLat());
      openPointMenu(role, point, { x: Math.round(at.x), y: Math.round(at.y), dx: 26, dy: -66 });
    });
    el.classList.toggle("raised", isPointed(role, point));
    el.classList.toggle("just-put", !!lit && lit.id === point.id);
    marker.on("dragstart", hidePinTip);
    marker.on("dragend", () => {
      const { lng, lat } = marker.getLngLat();
      edit(() => onMove(round(lat), round(lng)));
      if (kind === "stop" || kind === "start" || kind === "dest") nameSpot(point);
    });
    marker.key = pointKey(role, point);
    pins.push(marker);
  };
  if (plan.start) add(plan.start, "start", "", (lat, lon) => Object.assign(plan.start, { lat, lon, label: plan.start.label }), "Start: drag to move");
  plan.waypoints.forEach((w, i) => add(w, w.type === "stop" ? "stop" : "wp", labels[i], (lat, lon) => Object.assign(w, { lat, lon, road: null, ...(w.type === "stop" ? {} : { label: null }) }), w.type === "stop" ? "Stop: drag to move" : "Waypoint: drag to move"));
  if (plan.end && !loops()) add(plan.end, "dest", "", (lat, lon) => Object.assign(plan.end, { lat, lon }), "Destination: drag to move");
}

const round = (n) => Math.round(n * 1e6) / 1e6;

/// Over a pin: what it is, its place, a stop's stay, and that it moves.
function showPinTip(point, kind, label, marker) {
  // Nor over the point just put under the pointer.
  if (pointed || lit?.id === point.id) return;
  const what = { start: "Start", dest: "Destination", stop: `Stop ${label}`, wp: `Waypoint ${label}` }[kind];
  const name = point.label || (point.road ? `On ${point.road}` : kind === "start" || kind === "dest" ? "" : "On the route");
  const stay = kind === "stop" && point.stayMinutes ? `Stay ${stayWords(point.stayMinutes)}` : "";
  const tip = $("pin-tip");
  tip.innerHTML = `<b class="pt-${kind}">${what}</b>${name ? `<span>${escapeHTML(name)}</span>` : ""}${stay ? `<span class="dim">${stay}</span>` : ""}<span class="dim small">Drag to move</span>`;
  const at = map.project(marker.getLngLat());
  tip.hidden = false;
  tip.style.transform = `translate(${Math.round(at.x - tip.offsetWidth / 2)}px, ${Math.round(at.y - tip.offsetHeight - 30)}px)`;
  marker.getElement().style.zIndex = "5";
}
function hidePinTip() {
  $("pin-tip").hidden = true;
  for (const marker of pins) marker.getElement().style.zIndex = "";
}

function markBadge(kind) {
  const badge = el("span", `badge ${kind}`);
  badge.innerHTML = MARKS[kind];
  return badge;
}

/// A point's number, letter, dot or flag in a list: a button that takes the map
/// to it (Chris, 12/24). `name`: "stop B".
function placeBadge(kind, point, name, label = "") {
  const badge = el("button", `badge ${kind}`);
  badge.type = "button";
  if (MARKS[kind]) badge.innerHTML = MARKS[kind];
  else badge.textContent = label;
  badge.title = "Show on the map";
  badge.setAttribute("aria-label", `Show ${name} on the map`);
  // A field being typed in is left at the click, not the press: leaving it draws
  // the rows again, and a slow click would have nothing under it.
  badge.addEventListener("mousedown", (event) => { if (event.button === 0) event.preventDefault(); });
  badge.addEventListener("click", () => {
    if (document.activeElement?.matches("input, textarea")) document.activeElement.blur();
    showPoint(point);
  });
  return badge;
}

const waypointBadge = (w, label) => (w.type === "stop" ? placeBadge("stop", w, `stop ${label}`, label) : placeBadge("wp", w, `waypoint ${label}`, label));

/// The map on a point, a few blocks around it, or closer where it's closer already.
/// flyTo forgets the room for the panel with reduced motion.
function showPoint(point, tries = 20) {
  if (!mapReady) return;
  // A phone's keyboard on its way out: the sheet isn't where it'll be yet.
  if (document.documentElement.classList.contains("keyboard") && tries) return void setTimeout(() => showPoint(point, tries - 1), 50);
  closeClickMenu();
  hidePinTip();
  // A phone's sheet all the way up covers the map.
  if (onAPhone() && sheet?.height() === "full") sheet.set("half", { animate: false });
  const to = { center: [point.lon, point.lat], zoom: Math.max(map.getZoom(), START_ZOOM), ...clearOf(fitPadding(), onAPhone()) };
  if (STILL?.matches) map.easeTo({ ...to, duration: 0 });
  else map.flyTo({ ...to, duration: 800 });
}

// The map shows the whole route only for a plan's first road (a new plan,
// an import, a shared link, Start over) and when asked, with the Whole
// route button. Adding, moving or removing a point, or changing the roads,
// keeps the view the planner chose, even when the new road runs off it
// (the user, 2026-11-07: it zoomed back out on every added stop).
let fitOnRoute = true;

/// Whether it moved.
function fitRoute() {
  if (!mapReady) return false;
  const line = plan.path?.geometry?.length ? plan.path.geometry : chainLine();
  if (!line.length) return false;
  if (line.length === 1) {
    map.easeTo({ center: line[0], zoom: 11, padding: fitPadding() });
    return true;
  }
  const bounds = line.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(line[0], line[0]));
  fitTo(map, bounds, fitPadding(), { maxZoom: 13, duration: 600 });
  return true;
}

/// Whether a place shows on the map beside the panel.
function inView(lon, lat) {
  const box = map.getContainer().getBoundingClientRect();
  const p = map.project([lon, lat]);
  return p.x > panelRight() - box.left && p.x < box.width && p.y > 0 && p.y < box.height;
}

/// The map's Whole route button: the route fitted beside the panel, on request.
class WholeRouteControl {
  onAdd() {
    this.box = el("div", "maplibregl-ctrl maplibregl-ctrl-group whole-route-ctrl");
    this.box.id = "whole-route";
    this.box.hidden = true;
    const button = el("button", "whole-route");
    button.type = "button";
    button.title = "Show the whole route";
    button.setAttribute("aria-label", "Show the whole route");
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    button.addEventListener("click", () => fitRoute());
    this.box.append(button);
    return this.box;
  }
  onRemove() { this.box.remove(); }
}

/// Road names along the line, where they don't sit on a pin, each other
/// or the panel: roads driven a mile or more, named by the planner.
function placeChips() {
  for (const chip of chips) chip.remove();
  chips = [];
  // None on your own route's map: the board's line has no names on it.
  if (OWN || !mapReady || !plan.path?.geometry?.length || !plan.roads?.length) return;
  const taken = pins.map((p) => map.project(p.getLngLat()));
  const leftEdge = panelRight();
  const box = map.getContainer().getBoundingClientRect();
  const byLength = [...plan.roads].sort((a, b) => b.meters - a.meters);
  for (const road of byLength) {
    const mid = plan.path.geometry[Math.floor((road.from + road.to) / 2)];
    if (!mid) continue;
    const at = map.project(mid);
    if (at.x < leftEdge - box.left + 40 || at.x > box.width - 60 || at.y < 30 || at.y > box.height - 50) continue;
    if (taken.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < CHIP_CLEARANCE * 1.6)) continue;
    taken.push(at);
    const el = document.createElement("span");
    el.className = "road-chip";
    el.textContent = road.name;
    el.setAttribute("aria-hidden", "true");
    chips.push(new maplibregl.Marker({ element: el }).setLngLat(mid).addTo(map));
    if (chips.length >= 8) break;
  }
}

// ── clicking the map: a small menu, the likeliest choice first ───────

/// The map's menu while it's open: { at, the spot; point, where that is on the
/// map; along, metres along the pass pointed at (a right-click on the line) or
/// null; aside, px from there to where the line's drawn; path, the road it speaks of }.
let mapMenu = null;
let pressedAt = 0;
/// A double-click's second click comes within this.
const DOUBLE_MS = 600;
/// The point a click on the map just put in: { id, when, gap: it was for one;
/// ahead, what could be redone before it }.
let clicked = null;
function onMapClick(event, { press = false } = {}) {
  if (saved || turns?.open) return;
  // The finger lifting after a long press isn't a tap that closes its menu.
  if (!press && Date.now() - pressedAt < 800) return;
  // Nor is letting go of the line's dot a click, nor the button of a ctrl-click.
  if (lineDot?.dropped || (event.originalEvent?.ctrlKey && lineDot?.asked)) return;
  if (event.originalEvent?.detail > 1 && clicked && Date.now() - clicked.when < DOUBLE_MS) return;
  // A click away from an open menu only closes it.
  if (!$("click-menu").hidden) return closeClickMenu();
  // A phone's tap pans and picks out, and its long press is the menu; but a
  // tap on a great road opens it too, the road first (Chris, 11/16: he
  // tapped Skyline to add it and nothing came).
  if (onAPhone() && !press && !roadAt(event.point)) return;
  const at = spotAt([event.lngLat.lng, event.lngLat.lat]);
  // A gap's field is open: the click is its place, and no menu.
  if (gap) {
    clicked = { id: placeAt("wp", at), when: Date.now(), gap: true };
    if (document.documentElement.classList.contains("adding-stop")) phoneAddStop(false);
    return;
  }
  // On the dot: a waypoint, where the dot was.
  const dot = lineDot?.take();
  if (dot) {
    const ahead = [...history.forward];
    clicked = { id: placeAt("wp", spotAt(dot.at), { ...dot, order: orderNow(), line: lineNow() }), when: Date.now(), gap: false, ahead };
    return;
  }
  openMapMenu({ at, point: event.point, along: null, aside: [0, 0] });
}
const spotAt = ([lon, lat]) => ({ lat: round(lat), lon: round(lon) });

/// A double-click zooms the map. On the route's line its first click has put a
/// point in: taken back, and what could be redone still can. In a gap waiting
/// for its place that click was the place, so it stays, and the map where it is.
function onMapDouble(event) {
  if (!clicked?.id || Date.now() - clicked.when > DOUBLE_MS) return;
  if (clicked.gap) event.preventDefault();
  else if (pointOf(clicked.id)) {
    history.forward.push(...clicked.ahead);
    restore(history.back.pop());
  }
  clicked = null;
}

function openMapMenu(spot) {
  closeClickMenu();
  mapMenu = spot;
  fillMapMenu();
}

/// What the map's menu says, for the road as it is: again when a road comes
/// while it's open, since that can change where the point goes.
function fillMapMenu() {
  const { at, point, along, aside } = mapMenu;
  mapMenu.path = plan.path;
  const road = roadAt(point);
  // Where the new point goes, and the other ways when the road's driven twice.
  const found = slotsHere(at, along), order = orderNow(), line = lineNow();
  const { ways, on } = found.ways;
  let slot = { ...(ways.length > 1 ? ways[on] : found.slot), order, line };
  // Nothing about its place while the road is on its way, or far from it.
  const said = !!plan.path && !slot.guess;
  // The marks the rows use: flags for the ends, the next letter or number.
  // Theirs is the one the new point will have: between 3 and 4 it's the new 4,
  // not one past the last (Chris, 12/23).
  const markOf = (type) => markerLabels([...plan.waypoints.slice(0, slot.index), { type }])[slot.index];
  // Always in this order; the likeliest lit (the user, 2026-10-29).
  const twice = said && ways.length > 1;
  const choices = [
    { key: "start", label: "Start here", icon: `<span class="badge start">${MARKS.start}</span>` },
    { key: "wp", label: "Add a waypoint", icon: `<span class="badge wp">${markOf("marker")}</span>` },
    { key: "stop", label: "Add a stop", icon: `<span class="badge stop">${markOf("stop")}</span>` },
    { key: "end", label: "End here", icon: `<span class="badge dest">${MARKS.dest}</span>` },
  ].filter(({ key }) => (key === "end" ? !loops() && !twice : key !== "start" || !twice));
  const first = twice ? "wp" : !plan.start ? "start" : !plan.end && !loops() ? "end" : "wp";
  const kept = !$("click-menu").hidden && $("click-menu").contains(document.activeElement) ? document.activeElement.dataset.add || "" : null, back = menuBack;
  const menu = clearMenu("Add this spot");
  if (kept !== null) menuBack = back;
  // On one of Carve's drives: the road first, then what to do here.
  menu.classList.toggle("with-road", !!road);
  if (road) menu.append(roadHeader(road));
  let items = menu;
  if (twice) {
    // The question and its switch aren't a menu's: its rows are one of their own.
    menu.classList.add("twice");
    menu.setAttribute("role", "group");
    menu.removeAttribute("aria-label");
    menu.setAttribute("aria-labelledby", "ways-ask");
    items = el("div", "cm-items");
    items.setAttribute("role", "menu");
    items.setAttribute("aria-label", "Add this spot");
    const words = waysWords({ route: routeNow(), ways, miles, marks: marksNow() });
    const switch_ = wayChoice({ el, words, on, times: found.times, pick: (i) => {
      slot = { ...ways[i], order, line };
      for (const sub of items.querySelectorAll(".place")) sub.textContent = words[i].place;
      for (const type of ["wp", "stop"]) {
        const badge = items.querySelector(`.badge.${type}`);
        if (badge) badge.textContent = markOf(type === "wp" ? "marker" : "stop");
      }
    } });
    menu.append(switch_.node, items);
    // Sideways on a row of the menu: the other way.
    items.addEventListener("keydown", (event) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (by) { event.preventDefault(); switch_.step(by); }
    });
  }
  const item = (html, onPick, className) => menuItem(items, html, onPick, className);
  const place = !said ? "" : twice ? waysWords({ route: routeNow(), ways, miles, marks: marksNow() })[on].place : placeWords({ route: routeNow(), index: slot.index, along: slot.listed, miles, marks: marksNow() });
  let lit = null;
  for (const choice of choices) {
    const where = place && ["wp", "stop"].includes(choice.key) ? `<small class="place">${escapeHTML(place)}</small>` : "";
    const button = item(`${choice.icon}<span class="two"><span>${choice.label}</span>${where}</span>`, () => placeAt(choice.key, along === null ? at : spotAt(slot.at), slot));
    button.dataset.add = choice.key;
    if (choice.key === first) (lit = button).classList.add("on");
  }
  for (const choice of group?.menuChoices() || []) {
    item(`${choice.icon}<span>${choice.label}</span>`, () => group.pick(choice.key, at));
  }
  if (road) {
    // The stretch that fits the route, when one does: "Add this road" and
    // how much of it; a plan with no route yet, the whole road; one with no
    // stretch that fits, why not, greyed.
    const joined = joinRoad(road);
    const part = Number.isFinite(joined.share) && joined.share < 0.99;
    const length = Number.isFinite(road.m) ? formatDistance(road.m * (Number.isFinite(joined.share) ? joined.share : 1) * 1609.344, miles) : null;
    const time = chainPoints().length ? `adds about ${formatDuration(joined.seconds)}` : `about ${formatDuration(joined.roadSeconds)}`;
    const title = Number.isFinite(joined.share) || joined.why ? "Add this road" : "Drive the whole road";
    const detail = joined.why ? escapeHTML(joined.note) : `${length ? `${length.value} ${length.unit}${part ? " of it" : ""} · ` : ""}${time}`;
    const row = item(`<span class="badge whole"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20C5 13 19 15 19 8V4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="3.2 3"/></svg></span><span class="two"><span>${title}</span><small>${detail}</small></span>`, () => driveWholeRoad(road, joined), "whole");
    row.disabled = !!joined.why;
  }
  item("Cancel", () => {}, "cancel");
  showMenu({ x: point.x, y: point.y, dx: twice ? 26 : 23, dy: road ? -160 : twice ? -152 : -116 });
  tempPin?.remove();
  tempPin = new maplibregl.Marker({ element: pinElement(`temp for-${first}`, ""), offset: aside }).setLngLat([at.lon, at.lat]).addTo(map);
  // Right-clicked again there: still not the browser's menu.
  if (along !== null) tempPin.getElement().addEventListener("contextmenu", (event) => event.preventDefault());
  // A phone's sheet dims the map: its pin again, over that.
  if (onAPhone()) {
    const box = map.getContainer().getBoundingClientRect(), pin = el("span", `spot for-${first}`);
    pin.setAttribute("aria-hidden", "true");
    pin.style.left = `${Math.round(box.left + point.x)}px`;
    pin.style.top = `${Math.round(box.top + point.y)}px`;
    menu.append(pin);
  }
  // A phone's sheet itself: a finger has no use for a ring on a row.
  if (onAPhone()) menu.tabIndex = -1;
  (onAPhone() ? menu : (kept && menu.querySelector(`[data-add="${kept}"]`)) || lit || menu.querySelector("button")).focus({ preventScroll: true });
}

/// The menu, empty, for something new. `label`: what it's for.
let menuBack = null; // what had the keyboard before it opened
function clearMenu(label) {
  const menu = $("click-menu");
  menu.replaceChildren();
  menu.className = "click-menu";
  menu.setAttribute("role", "menu");
  menu.removeAttribute("aria-labelledby");
  menu.setAttribute("aria-label", label);
  menuBack = document.activeElement;
  return menu;
}
function menuItem(menu, html, onPick, className = "") {
  const button = el("button", className);
  button.type = "button";
  button.setAttribute("role", "menuitem");
  button.innerHTML = html;
  button.addEventListener("click", (event) => {
    closeClickMenu({ focus: event.detail === 0 });
    onPick(event);
  });
  menu.append(button);
  return button;
}
/// Beside a spot on the map (`dx`, `dy` from it), kept on the map.
function showMenu({ x, y, dx, dy }) {
  const menu = $("click-menu"), box = map ? map.getContainer().getBoundingClientRect() : $("map").getBoundingClientRect();
  menu.hidden = false;
  $("road-hover").hidden = true;
  hidePinTip();
  gapPlus?.sync();
  lineDot?.hide();
  const width = menu.offsetWidth, height = menu.offsetHeight;
  menu.style.left = `${x + dx + width <= box.width - 8 ? x + dx : Math.max(8, x - dx - width)}px`;
  menu.style.top = `${Math.max(12, Math.min(y + dy, box.height - height - 12))}px`;
}

/// `focus`: closed from the keyboard, which goes back where it was.
function closeClickMenu({ focus = false } = {}) {
  if ($("click-menu").hidden) return;
  $("click-menu").hidden = true;
  mapMenu = null;
  tempPin?.remove();
  tempPin = null;
  if (pointed) {
    pointed = null;
    $("rows").querySelector(".row.pointed")?.classList.remove("pointed");
    for (const marker of pins) marker.getElement().classList.remove("raised");
  }
  gapPlus?.sync();
  if (!focus || !menuBack || menuBack === document.body) return;
  // Its row may have been drawn again since.
  const again = menuBack.isConnected ? menuBack : menuBack.dataset?.focus && $("rows").querySelector(`[data-focus="${menuBack.dataset.focus}"]`);
  again?.focus?.({ preventScroll: true });
}

// ── a point's own menu: right-click its pin or its row (Chris, 12/23) ──

/// The point whose menu is open: its row is tinted and its pin raised.
let pointed = null;
const pointKey = (role, point) => (role === "waypoint" ? point?.id : role);
const isPointed = (role, point) => !!pointed && pointed === pointKey(role, point);
const onAPhone = () => document.documentElement.classList.contains("phone");
/// Not on a phone (the row's ⋯ there), nor in the old group flow.
const canPointMenu = () => !GROUP && !onAPhone() && !saved && !turns?.open;

/// `at`: showMenu's. `keys`: from the keyboard.
function openPointMenu(role, point, at, { keys = false } = {}) {
  closeClickMenu();
  hidePinTip();
  const name = shortName(rowName(point, role)), menu = clearMenu(name);
  menu.classList.add("of-point");
  const title = el("p", "cm-title", name);
  title.setAttribute("aria-hidden", "true");
  menu.append(title);
  const id = point.id;
  const indexNow = () => (role === "start" ? -1 : role === "end" ? plan.waypoints.length : plan.waypoints.findIndex((w) => w.id === id));
  const item = (glyph, label, run, className, lock = false) => menuItem(menu, `<span class="cm-ic">${icon(glyph, 18)}</span><span>${label}</span>${lock ? LOCK_ICON : ""}`, run, className);
  if (role !== "start") item("before", "Add before", (event) => openGap(indexNow(), { keys: event.detail === 0 }));
  if (role !== "end") item("after", "Add after", (event) => openGap(indexNow() + 1, { keys: event.detail === 0 }));
  item("note", plan.markerNotes?.[markerKey(role, point)] ? "Edit note" : NOTE_WORDS.add, () => openMarkerNote(role, point), "", !plan.markerNotes?.[markerKey(role, point)] && !!toolsLock());
  item("remove", "Remove", (event) => {
    // From the keyboard: on to the row that's there now.
    const index = Math.min(indexNow(), plan.waypoints.length - 2);
    if (event.detail === 0) focusAfterRender = `[data-focus="${role !== "waypoint" ? role : index < 0 ? "start" : `w${index}`}"]`;
    removePoint(role, indexNow());
  }, "danger");
  pointed = pointKey(role, point);
  const row = $("rows").querySelector(role === "waypoint" ? `li[data-role="waypoint"][data-index="${indexNow()}"]` : `li[data-role="${role}"]`);
  row?.classList.add("pointed");
  for (const marker of pins) marker.getElement().classList.toggle("raised", marker.key === pointed);
  showMenu(at);
  if (keys) menu.querySelector("button").focus();
  else {
    // The arrows go on from here; none is lit till then.
    menu.tabIndex = -1;
    menu.focus({ preventScroll: true });
  }
}

/// A row's own: right-clicked, or the menu key or Shift+F10 on it.
function rowMenu(li, at, keys) {
  const role = li?.dataset.role, point = role === "start" ? plan.start : role === "end" ? plan.end : role === "waypoint" ? plan.waypoints[Number(li.dataset.index)] : null;
  if (!point || !canPointMenu()) return false;
  const box = $("map").getBoundingClientRect(), r = li.getBoundingClientRect();
  openPointMenu(role, point, at ? { x: at.x - box.left, y: at.y - box.top, dx: 2, dy: 2 } : { x: r.left - box.left + 38, y: r.bottom - box.top, dx: 0, dy: -8 }, { keys });
  return true;
}
function wireRowMenus() {
  const list = $("rows");
  // In a field that's being typed in, a right-click is the browser's (Paste).
  let typing = null;
  list.addEventListener("pointerdown", () => { typing = document.activeElement; }, true);
  list.addEventListener("contextmenu", (event) => {
    const field = event.target.closest("input");
    if ((field && field === typing) || event.target.closest(".suggest")) return;
    if (!rowMenu(event.target.closest("li"), { x: event.clientX, y: event.clientY })) return;
    event.preventDefault();
    if (field) menuBack = null; // the press only passed through it
  });
  list.addEventListener("keydown", (event) => {
    if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) return;
    const input = event.target;
    if (input.dataset.committed !== undefined && input.value !== input.dataset.committed) return;
    if (rowMenu(input.closest("li"), null, true)) event.preventDefault();
  });
  // Some send the menu's own event after the key: not the browser's menu over ours.
  $("click-menu").addEventListener("contextmenu", (event) => event.preventDefault());
  // Tabbed out of, it closes, and its row has the keyboard. From its first or last item that's done here:
  // left to the browser, the keyboard could go round to the top of the page after it closed.
  $("click-menu").addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const items = [...$("click-menu").querySelectorAll("button, a[href], input")].filter((n) => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length);
    if (document.activeElement !== (event.shiftKey ? items[0] : items.at(-1))) return;
    event.preventDefault();
    closeClickMenu({ focus: true });
  });
  $("click-menu").addEventListener("focusout", (event) => { if (tabbed && !$("click-menu").contains(event.relatedTarget)) setTimeout(() => closeClickMenu({ focus: true })); });
  let tabbed = false;
  $("click-menu").addEventListener("keydown", (event) => { tabbed = event.key === "Tab"; setTimeout(() => (tabbed = false)); });
  // Another field in use: the gap's is done with.
  list.addEventListener("focusin", (event) => { if (gap?.row && event.target.matches("input") && !gap.row.contains(event.target)) closeGap(); });
}

function placeAt(kind, at, slot = null) {
  const spot = { id: newUUID(() => crypto.randomUUID()), lat: at.lat, lon: at.lon, label: null };
  if (kind === "start") edit(() => (plan.start = spot));
  else if (kind === "end") edit(() => (plan.end = spot));
  else {
    if (plan.waypoints.length >= MAX_WAYPOINTS) return toast(`A route holds up to ${MAX_WAYPOINTS} stops and waypoints.`, true);
    let type = kind === "stop" ? "stop" : "marker";
    const road = !!lineNow(), full = type === "stop" && stopCount() >= MAX_STOPS;
    if (full) {
      type = "marker";
      toast(`A route has up to ${MAX_STOPS} stops, so this is a waypoint.`);
    }
    edit(() => plan.waypoints.splice(bestSlot(spot, slot), 0, { ...spot, type }));
    if (!full) sayAdded(spot.id, road);
  }
  if (kind !== "wp") nameSpot(spot);
  return spot.id;
}

/// "Added after Waterman Gap", and a waypoint's town for the line under it.
/// Not when it only went on the end of the list, with no road yet.
let saidWords = ""; // gone with the point, undone
function sayAdded(id, road) {
  const index = plan.waypoints.findIndex((w) => w.id === id), waypoints = plan.waypoints.filter((w) => w.id !== id);
  if (index < 0 || (!road && index === waypoints.length)) return;
  saidWords = addedWords({ route: { ...routeNow(), waypoints }, index, marks: OWN ? null : markerLabels(waypoints) });
  toast(saidWords);
  if (OWN) askTown(plan.waypoints[index]);
}

// ── between two rows: a field in the gap (Chris, 12/23) ───────────────

/// The gap waiting for its place: { prev, next, the points either side (gapNow);
/// low, under the add row; keys, opened from the keyboard; row, input, close }.
/// On a phone, Add a stop is its field.
let gap = null;
let gapPlus = null;
let lineDot = null;
const gapKeys = () => ["start", ...plan.waypoints.map((w) => w.id), "end"];
const holdGap = (index) => { const keys = gapKeys(); return { prev: keys[index], next: keys[index + 1] }; };

/// → whether it opened (a full route's says so).
function openGap(index, { low = false, keys = false } = {}) {
  closeGap();
  if (index < 0) return;
  if (plan.waypoints.length >= MAX_WAYPOINTS) return toast(`A route holds up to ${MAX_WAYPOINTS} stops and waypoints.`, true);
  gap = { ...holdGap(index), low, keys };
  if (onAPhone()) {
    phoneAddStop(true);
    gap.input = addSheet.querySelector('li[data-role="add"] input');
    gap.input.setAttribute("aria-label", gapWords({ route: routeNow(), index, marks: marksNow() }));
    return;
  }
  $("rows").querySelector("li.leg-add")?.remove();
  Object.assign(gap, gapRow());
  putGap();
  gap.input.focus({ preventScroll: true });
  gap.row.scrollIntoView({ block: "nearest" });
  gapPlus?.sync();
}

/// Its row: a waypoint's mark, the search, and × (no words: the field's name
/// says which gap it is).
function gapRow() {
  const row = el("li", "row between"), cell = el("div", "cell"), wrap = el("span", "input-wrap"), input = el("input", "gap-input"), x = el("button", "gap-x");
  row.dataset.role = "between";
  input.type = "text";
  input.autocomplete = "off";
  input.setAttribute("autocorrect", "off");
  input.spellcheck = false;
  input.placeholder = "Search, or click the map";
  x.type = "button";
  x.setAttribute("aria-label", "Cancel");
  x.innerHTML = icon("close", 16);
  x.addEventListener("click", (event) => closeGap({ focus: event.detail === 0 }));
  wrap.append(input);
  cell.append(wrap);
  row.append(el("span", "badge wp"), cell, x);
  input.addEventListener("keydown", (event) => { if (gap?.row === row) gap.picked = event.key === "Enter"; });
  acceptDrops(row, () => (gap ? gapNow(gapKeys(), gap) : -1));
  const close = attachSearch(row, input, (place) => {
    // Closed while the place was looked up.
    if (gap?.row === row) choosePlace("add", undefined, place);
  }, null, { stay: true });
  return { row, input, close };
}

/// Its row in the list, where the gap is now; gone when there's no such gap. A dot,
/// not the number it'll have: the row under it still has that one (Chris, 12/24).
function putGap() {
  if (!gap?.row) return;
  const index = gapNow(gapKeys(), gap), list = $("rows");
  if (index < 0 || plan.waypoints.length >= MAX_WAYPOINTS) return closeGap();
  const under = index < plan.waypoints.length ? list.querySelector(`li[data-role="waypoint"][data-index="${index}"]`)
    : gap.low ? list.querySelector("li.dest") : list.querySelector('li[data-role="add"]');
  list.insertBefore(gap.row, under);
  gap.input.setAttribute("aria-label", gapWords({ route: routeNow(), index, marks: marksNow() }));
}

/// `focus`: closed from the keyboard, which goes back to the + it came from
/// (a tablet's keyboard has none: to the row over it).
function closeGap({ focus = false } = {}) {
  if (!gap) return;
  const was = gap, index = gapNow(gapKeys(), was);
  gap = null;
  if (!was.row) return was.input?.setAttribute("aria-label", "Add a stop or waypoint");
  // A search still out finds nothing to show.
  was.input.value = "";
  was.close();
  was.row.remove();
  gapPlus?.sync();
  if (!focus || !was.keys || index < 0) return;
  if (gapPlus?.focus(index)) return;
  $("rows").querySelector(`[data-focus="${index ? `w${index - 1}` : "start"}"]`)?.focus({ preventScroll: true });
}

/// The + and the dot are a computer's: a pointer that hovers.
const HOVERS = window.matchMedia("(hover: hover) and (pointer: fine)");
const canPoint = () => !GROUP && HOVERS.matches && !onAPhone() && !saved && !turns?.open;
const canAddHere = () => canPoint() && dragFrom === null && $("click-menu").hidden && plan.waypoints.length < MAX_WAYPOINTS;
function startGapPlus() {
  gapPlus = initGapPlus({
    el,
    list: $("rows"),
    scroll: $("rows").closest(".scroll"),
    // Two places to go between, and no list of results in the way.
    allowed: () => canAddHere() && startMode !== "import" && [plan.start, loops() ? plan.start : plan.end, ...plan.waypoints].filter(Boolean).length > 1 && !$("rows").querySelector(".searching"),
    count: () => plan.waypoints.length,
    words: (index) => gapWords({ route: routeNow(), index, marks: marksNow() }),
    open: (index, low, keys) => openGap(index, { low, keys }),
  });
  HOVERS.addEventListener("change", () => gapPlus.sync());
}
function startLineDot() {
  if (GROUP) return; // its menu has choices of its own on the line
  lineDot = initLineDot({
    el, map,
    holder: $("pin-tip").parentNode,
    factor: (OWN ? OWN_DIRECTION : DAY_DIRECTION).factor,
    route: routeNow,
    allowed: () => canAddHere() && !gap && !!plan.path,
    // Right-clicked, even from an open menu: the menu there (Chris, 12/23).
    asks: () => canPoint() && !gap && !!plan.path,
    menu: ({ slot, aside, x, y }) => openMapMenu({ at: spotAt(slot.at), point: { x, y }, along: slot.along, aside }),
    words: (slot) => placeWords({ route: routeNow(), index: slot.index, along: slot.listed, miles, marks: marksNow() }),
    hold: holdGap,
    // Let go: in the gap it was taken from, wherever that is by then.
    drop: (held, at) => {
      const index = gapNow(gapKeys(), held);
      if (index >= 0 && !saved && !turns?.open) placeAt("wp", { lat: round(at.lat), lon: round(at.lon) }, { index, guess: false, order: orderNow(), line: lineNow() });
    },
  });
}

/// Where a new point goes (Product's E3-6, Chris's E2E 11/30): by its place
/// along the drawn route within 500 m of it, else where it adds the least
/// distance (then its order is a guess: the order tip's cue). Its row lights
/// up once drawn, for a while.
let slotGuess = null;
let lit = null; // { id, left: they've scrolled the list since; timer }
const LIT_MS = 6000;
function light(id) {
  clearTimeout(lit?.timer);
  lit = { id, left: false, timer: setTimeout(() => {
    lit = null;
    $("rows").querySelector(".just-added")?.classList.remove("just-added");
    for (const marker of pins) marker.getElement().classList.remove("just-put");
  }, LIT_MS) };
}
/// The lit row kept in sight, by scrolling the rows alone: the list gets shorter
/// when the road comes (Preview Turns' row is back). Not once they've scrolled it.
function showLit() {
  const row = lit && !lit.left && $("rows").querySelector(".just-added"), box = $("rows").closest(".scroll");
  if (!row || !box.clientHeight) return;
  const r = row.getBoundingClientRect(), view = box.getBoundingClientRect();
  if (r.top < view.top) box.scrollTop -= Math.ceil(view.top - r.top);
  else if (r.bottom > view.bottom) box.scrollTop += Math.ceil(Math.min(r.bottom - view.bottom, r.top - view.top));
}
function wireLit() {
  const box = $("rows").closest(".scroll"), left = () => { if (lit) lit.left = true; };
  for (const type of ["wheel", "touchmove"]) box.addEventListener(type, left, { passive: true });
  box.addEventListener("pointerdown", (event) => { if (event.target === box) left(); }); // its scroll bar
  new ResizeObserver(showLit).observe(box);
}
/// A leg's Add a stop (E3-7): its place goes in that leg, between its two points.
let legSlot = null;

/// The points as the last road drawn was for. While a new one's on its way for
/// the same points (other roads, an avoid), places go by that line.
let lastPath = null; // { path, key }
const placesKey = () => JSON.stringify([plan.trip, ...[plan.start, ...plan.waypoints, plan.end].map((p) => p && [p.lat, p.lon])]);
function keepLine() {
  if (plan.path?.geometry?.length && lastPath?.path !== plan.path) lastPath = { path: plan.path, key: placesKey() };
}
const lineNow = () => (plan.path?.geometry?.length ? plan.path : lastPath?.key === placesKey() ? lastPath.path : null)?.geometry;
/// The route as slots.js has it.
const routeNow = () => ({ start: plan.start, waypoints: plan.waypoints, end: loops() ? plan.start : plan.end, line: lineNow(), trip: plan.trip });
/// The numbers and letters where they show (your own route has dots).
const marksNow = () => (OWN ? null : markerLabels(plan.waypoints));

/// Every pass at `p`: { slot, the likeliest as drawn; ways, slots.js waysToAdd; times }.
/// `along`: metres along the one that's pointed at, on the line: it's the likeliest.
function slotsHere(p, along = null) {
  const slots = slotsFor(routeNow(), p, along), zoom = mapReady ? map.getZoom() : 0;
  const aside = asideAt(zoom, (OWN ? OWN_DIRECTION : DAY_DIRECTION).factor) * metresPerPixel(zoom, p.lat);
  const ways = waysToAdd(slots, aside);
  if (along === null) return { slot: slots[likeliest(slots, aside)], ways, times: slots.length };
  const slot = slots.reduce((a, b) => (Math.abs(b.along - along) < Math.abs(a.along - along) ? b : a));
  return { slot, ways: { ways: ways.ways, on: ways.ways.findIndex((w) => w.index === slot.index) }, times: slots.length };
}
const orderNow = () => [plan.start, ...plan.waypoints, plan.end].map((w) => (w ? `${w.id}@${w.lat},${w.lon}` : "")).join("|");
/// `said`: the place the map's menu showed; kept unless the order or the road changed since.
/// A gap open for it is where it goes, whatever else.
function bestSlot(p, said = null) {
  let { index, guess } = said?.order === orderNow() && said.line === lineNow() ? said : slotsHere(p).slot;
  const held = gap ? gapNow(gapKeys(), gap) : -1;
  if (held >= 0) {
    index = held;
    guess = false;
  } else if (legSlot) {
    index = Math.min(legSlot.hi, Math.max(legSlot.lo, index));
    guess = false;
  }
  legSlot = null;
  closeGap();
  slotGuess = guess;
  light(p.id);
  return index;
}

/// Where a point is, asked once per spot (the server's own key: 4 decimals,
/// about 11 m) on this page; one that failed can be asked again a minute later.
const asked = new Map();
function whereIs(at) {
  const key = `${at.lat.toFixed(4)},${at.lon.toFixed(4)}`;
  if (!asked.has(key)) {
    asked.set(key, planner("reverse", { at: { lat: at.lat, lon: at.lon } }).catch(() => {
      setTimeout(() => asked.delete(key), 60_000);
      return null;
    }));
  }
  return asked.get(key);
}

/// Every point a lookup may still be for (an undo puts copies back).
const pointOf = (id) => [plan.start, plan.end, ...plan.waypoints].find((p) => p && p.id === id);

/// A lookup's answer onto its place (exact-places.js). A club day opened and
/// not changed stays unchanged: the better name goes with the next real save.
async function lookUp(point) {
  const { id, lat, lon } = point;
  const answer = await whereIs(point);
  const target = pointOf(id);
  // Moved again, or answered already.
  if (!answer || !target || target.lat !== lat || target.lon !== lon || (target.exact && !target.moved)) return;
  const next = placed(target, answer);
  if (!next) return;
  const untouched = driveBaseline !== null && driveKey() === driveBaseline;
  Object.assign(target, next, { label: clip(next.label ?? target.label, MOST_LABEL_CHARACTERS) });
  nameTownsByRoad();
  if (untouched) driveBaseline = driveKey();
  changed({ keepTyping: true });
}

/// A place clicked or dropped on the map: its street address, else its road
/// and town (Chris, 12/21), whatever it was called before.
function nameSpot(spot) {
  Object.assign(spot, { exact: false, moved: true });
  delete spot.address;
  return lookUp(spot);
}

/// The start, finish and stops that still need it (exact-places.js
/// wantsLookup): the towns the drive's name goes by, and an exact place for a
/// route that came with only a town (an older one, an import, the app's), kept
/// at its next save. A group drive's old flow looks up its ends only.
function findPlaces() {
  for (const p of [plan.start, plan.end, ...(GROUP ? [] : plan.waypoints.filter((w) => w.type === "stop"))]) if (wantsLookup(p)) lookUp(p);
}

/// A place picked from a list: its address for the line under its name.
function lineOfPlace(place) {
  const address = shortAddress(place.address, place.name);
  const town = place.town || "";
  return { ...(town ? { town } : {}), ...(address && address.toLowerCase() !== town.toLowerCase() ? { address } : {}) };
}

// ── routing ──────────────────────────────────────────────────────────

let routeTimer = 0;
let routeAsk = 0;
/// The ask that's out for the plan as it is (→ why it failed), else null.
let routing = null;
const askRoute = () => (routing = route());
function scheduleRoute() {
  clearTimeout(routeTimer);
  doneFixing();
  // An ask still out is for the places as they were: its line isn't this plan's.
  routeAsk++;
  routing = null;
  plan.path = null;
  plan.roads = [];
  drawRoute();
  renderFigures();
  renderTurnsRow();
  if (!routable()) return;
  routeTimer = setTimeout(askRoute, ROUTE_DELAY_MS);
}

/// The club day's leave as the planner times a route by (v49): its local date and leave time and the drive's zone;
/// null outside a club day, or a day with no date or leave time yet. New Drive's day: as its draft has it.
function dayLeave() {
  const d = NEWDRIVE ? newDriveDay : driveDay?.day?.();
  const m = /^(\d{1,2}):(\d{2})/.exec(d?.leave || "");
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || "") || !m) return null;
  return { date: d.date, time: `${m[1].padStart(2, "0")}:${m[2]}`, zone: NEWDRIVE ? Intl.DateTimeFormat().resolvedOptions().timeZone : driveDay.drive?.()?.time_zone || null };
}

/// What the planner is asked for the route through `waypoints`.
function routeBody(waypoints = plan.waypoints) {
  const open = openEnded();
  const end = loops() ? plan.start : open ? waypoints[waypoints.length - 1] : plan.end;
  const via = open ? waypoints.slice(0, -1) : waypoints;
  return {
    start: { lat: plan.start.lat, lon: plan.start.lon },
    end: { lat: end.lat, lon: end.lon },
    waypoints: via.map((w) => ({ lat: w.lat, lon: w.lon })),
    // planner v6 (1.8): markers go to the router as via points, stops as stops
    waypointTypes: via.map((w) => (w.type === "stop" ? "stop" : "marker")),
    style: plan.style || "balanced",
    trip: plan.trip,
    avoids: plan.avoids || [],
    // planner v49 (Chris 12/11): a club day's route is timed at its leave; without one, the server's
    // next Saturday 09:00. Either way the time doesn't depend on when it's planned.
    ...(dayLeave() ? { leave: dayLeave() } : {}),
  };
}

async function route() {
  clearTimeout(routeTimer);
  const ask = ++routeAsk;
  try {
    const result = await planner("route", routeBody());
    if (ask !== routeAsk) return;
    plan.path = result.path;
    plan.roads = result.roads || [];
    nameWaypointsByRoad();
    nameTownsByRoad();
    townsForRepeats();
    saveDraft();
    render({ keepTyping: true });
    if (fitOnRoute && fitRoute()) fitOnRoute = false;
    checkAddedRoad();
  } catch (failure) {
    if (ask !== routeAsk) return;
    if (unroutedRoad()) return;
    toast(failure.message, true);
    return failure.message;
  } finally {
    if (ask === routeAsk) routing = null;
  }
}

/// The line, before anything is saved or left: places without one wait for the
/// ask that's out, else one more. → false with still none (said why; the page,
/// the draft and the change stay), or when what they'd save was taken back
/// meanwhile (a road that wouldn't route, an undo). `leaveTo`: with none it's
/// asked whether to go there without saving.
const LINE_WAIT_MS = 20_000;
let lineWaiting = false;
async function lineReady(leaveTo) {
  if (plan.path) return true;
  if (lineWaiting) return false;
  lineWaiting = true;
  const edits = history.back.length;
  const late = new Promise((done) => setTimeout(done, LINE_WAIT_MS, "Couldn't reach Carve. Check the connection and try again."));
  let why = "";
  render({ keepTyping: true });
  busy(true, "Saving…");
  try {
    while (!plan.path && !why && routable()) why = (await Promise.race([routing || askRoute(), late])) || "";
  } finally {
    busy(false);
    lineWaiting = false;
    render({ keepTyping: true });
  }
  if (plan.path) return history.back.length >= edits;
  if (leaveTo) return askExit(leaveTo);
  why ||= !plan.start ? "Choose a start." : loops() ? "Add a stop or waypoint." : "Choose a destination.";
  toast(`Not saved. ${why}`, true, { stay: true });
  return false;
}

/// A name the route has more than once gets its town, as the apps name them
/// (Product, E3-14b): nameSpot's lookup, for the repeated ones only, each
/// once, at most 8 a visit; till it answers (or with none), the mile.
let townAsks = 0;
function townsForRepeats() {
  const names = plan.waypoints.map((w) => rowName(w, "waypoint").trim().toLowerCase());
  const repeated = plan.waypoints.filter((w, i) => !w.town && !w.townAsked && names.filter((n) => n === names[i]).length > 1);
  repeated.forEach(askTown);
}
/// A waypoint's town, looked up; not one that has it.
function askTown(w) {
  if (w.type === "stop" || w.town || w.townAsked || townAsks >= 8) return;
  townAsks += 1;
  w.townAsked = true;
  whereIs(w).then((answer) => {
    const town = answer?.town;
    if (!town || !plan.waypoints.includes(w)) return;
    w.town = town;
    changed({ keepTyping: true });
  });
}

/// A waypoint with no name of its own is called by the road it sits on.
function nameWaypointsByRoad() {
  const line = plan.path?.geometry;
  if (!line?.length || !plan.roads?.length) return;
  for (const w of plan.waypoints) {
    if (w.label || w.type === "stop") continue;
    const nearest = nearestOn(line, w);
    const road = plan.roads.find((r) => r.from <= nearest && nearest <= r.to);
    w.road = road?.name || null;
  }
}
function nearestOn(line, w) {
  let nearest = 0;
  let best = Infinity;
  for (let i = 0; i < line.length; i += 1) {
    const d = (line[i][0] - w.lon) ** 2 + (line[i][1] - w.lat) ** 2;
    if (d < best) {
      best = d;
      nearest = i;
    }
  }
  return nearest;
}

/// A place away from any road, where the lookup knows only the town: the road
/// the route has there, and the town (never only a town; Chris, 12/21).
function nameTownsByRoad() {
  const line = plan.path?.geometry;
  if (!line?.length || !plan.roads?.length) return;
  for (const p of [plan.start, plan.end, ...plan.waypoints]) {
    if (!p?.exact || !isOnlyTown(p.label, p)) continue;
    const at = nearestOn(line, p);
    const off = (r) => Math.max(r.from - at, at - r.to, 0);
    const road = plan.roads.filter((r) => r.name).sort((a, b) => off(a) - off(b))[0];
    if (road) p.label = clip(`${road.name}, ${p.town}`, MOST_LABEL_CHARACTERS);
  }
}

// ── the list ─────────────────────────────────────────────────────────

let adding = false;
let focusAfterRender = null;
/// Which way in an empty panel shows: "plan" (the rows) or "import".
let startMode = "plan";

function setStartMode(mode) {
  startMode = mode;
  $("tab-plan").setAttribute("aria-selected", String(mode === "plan"));
  $("tab-import").setAttribute("aria-selected", String(mode === "import"));
  $("mode-note").textContent = mode === "import"
    ? "Already have a route? Paste a link from Google Maps, Ride with GPS or Carve, or open a GPX file."
    : document.documentElement.classList.contains("phone") ? "Plan a route by searching, or press and hold on the map." : "Plan a route by searching or clicking on the map.";
  render();
  if (mode === "import") $("link-in").focus();
}

/// group.js's hooks: after every render, and once the map is ready.
const planHooks = [];
const mapReadyHooks = [];
let group = null;

function render({ keepTyping = false } = {}) {
  const hasAny = !!(plan.start || plan.end || plan.waypoints.length);
  // A club day whose start only is filled, from the day before's end
  // (dayStart), is still an empty day: its Plan / Import stay, so it can
  // import (Chris's E2E 11/30, E3-13: Day 2 had no Import).
  const begun = hasAny && !(DRIVE && plan.start && !plan.end && !plan.waypoints.length && !plan.path);
  // Once there's a route, the panel is the route: the switch goes, and an
  // import that just landed shows in the rows.
  if (begun && startMode !== "plan") {
    startMode = "plan";
    $("tab-plan").setAttribute("aria-selected", "true");
    $("tab-import").setAttribute("aria-selected", "false");
  }
  const importing = startMode === "import";
  // Your routes, on a club day with nothing planned yet (not on Import, not once a pick is on the map).
  const picking = !!dayPick && !!DRIVE && dayNoRoute && !begun && !importing && dayPicked === null;
  dayPick?.show(picking);
  // Its line says how to start ("Plan it on the map, or start from one of your routes."): the mode's line steps aside.
  $("mode-note").hidden = picking;
  $("intro").hidden = begun;
  if (OWN) $("panel").classList.toggle("begun", begun);
  $("bring").hidden = !importing;
  $("rows").hidden = importing;
  syncRoadsKey();
  $("undo").disabled = !history.back.length;
  $("redo").disabled = !history.forward.length;
  $("start-over").disabled = !hasAny && !plan.name;
  // The history buttons come with the first place.
  $("history-buttons").hidden = !hasAny && !history.back.length && !history.forward.length;
  // The trip and the options only mean something once there's a start.
  $("head-left").hidden = !plan.start;
  $("list-head").hidden = importing || ($("head-left").hidden && $("history-buttons").hidden);
  // On your own route's row of controls, Undo and Redo once there's something
  // to undo or put back, and Options (Start over's in it) from the first place.
  const undoable = !!(history.back.length || history.forward.length);
  $("ctls").hidden = importing || (OWN ? !hasAny && !undoable : !plan.start);
  $("ctls").classList.toggle("undoable", undoable);
  $("ctls").classList.toggle("no-start", !plan.start);
  $("ctls").classList.toggle("no-place", !hasAny);
  if ($("ctls").hidden) { closeOptions(); closeLeave(); }
  syncOptions();
  syncLeave();
  // The figures, the name and Save are there from the start, Save greyed
  // until there's a route; "Sign up or log in" stays under them for a guest
  // (the user, 2026-10-29).
  $("foot").hidden = importing;
  $("join").hidden = !!session;
  $("trip").value = plan.trip;
  syncTrip();
  if (document.activeElement !== $("route-name")) $("route-name").value = plan.name || "";
  renderNotice();
  if (keepTyping && typingInRows()) rowsWaiting = true;
  else {
    rowsWaiting = false;
    renderRows();
  }
  renderFigures();
  renderClosures();
  keepLine();
  lineDot?.hide();
  drawRoute();
  drawPins();
  if (mapMenu && mapMenu.path !== plan.path) fillMapMenu();
  findPlaces();
  // A drive's day: Done, back to the drive page, with or without a route. A
  // saved route's stays on without its line: Save asks for it (lineReady).
  $("save").disabled = lineWaiting || (DRIVE ? !driveDay || (DRIVE.fresh && !plan.path) : (!plan.path && !plan.id) || libraryRefused || newDriveSaving);
  document.documentElement.classList.toggle("has-route", !!(plan.path || plan.id));
  if (DRIVE) $("db-done").disabled = $("save").disabled;
  // One label for a club day and your own route (Chris, 11/15: was Done on a day).
  // A club drive's day: Save route, one click back to the drive page at
  // its day (Chris, 11/30; no Save window any more).
  renderTurnsRow();
  $("save").textContent = NEWDRIVE ? "Continue" : DRIVE ? "Save route" : !plan.id ? "Save Route" : "Save changes";
  turns?.changed();
  for (const hook of planHooks) hook();
}

// ── Preview Turns (Chris 12/23; preview-turns.js): every turn as drivers
// will hear it. The row over Save Route opens it. ──

/// The preview, from the first time it's opened.
let turns = null;
let turnsHeard = null; // what's said on the route, until its road, places or notes change
/// The stops and waypoints on the way, and the finish. No finish yet: the last
/// place is, as saving makes it.
function pointsHeard() {
  const open = openEnded();
  return { points: open ? plan.waypoints.slice(0, -1) : plan.waypoints, end: open ? plan.waypoints.at(-1) : loops() ? plan.start : plan.end };
}
/// What's said on `path`, through `points` to `end`.
function heardOn(path, { points, end }) {
  // Out and back turns round at its last place on purpose: no issue there.
  const turnaround = plan.trip === "outAndBack" ? points.at(-1)?.id : null;
  return spokenTurns({ line: path.geometry, instructions: path.instructions, points, notes: plan.markerNotes || {}, units: miles ? "imperial" : "metric", end, turnaround });
}
function heardNow() {
  const none = { cards: [], rows: [], issues: [] };
  if (GROUP || !plan.path?.geometry?.length || !plan.path.instructions?.length) return none;
  const { points, end } = pointsHeard();
  const key = JSON.stringify([points.map((p) => [p.id, p.lat, p.lon, p.type, p.label]), end && [end.lat, end.lon], plan.markerNotes, plan.trip]);
  if (turnsHeard?.path !== plan.path || turnsHeard.key !== key) {
    let all = none;
    try {
      all = heardOn(plan.path, { points, end });
    } catch (failure) {
      // The route plans and saves without it.
      console.warn("Preview Turns", failure);
    }
    turnsHeard = { path: plan.path, key, all };
  }
  return lookedAt(turnsHeard.all, plan.turnsOk);
}

/// "Preview Turns · 6 turns · 1 possible issue".
function renderTurnsRow() {
  const { cards, issues } = heardNow();
  const was = $("turns-go").hidden;
  $("turns-go").hidden = !cards.length;
  $("turns-said").replaceChildren(`${cards.length} turn${cards.length === 1 ? "" : "s"}`, ...(issues.length ? [el("em", "", ` · ${issues.length} possible issue${issues.length === 1 ? "" : "s"}`)] : []));
  $("turns-go").classList.toggle("locked", !!toolsLock());
  // A phone's low sheet is as tall as what's at its foot.
  if (was === cards.length > 0 && document.documentElement.classList.contains("phone")) sheet?.set(sheet.height(), { animate: false });
}

async function openTurns() {
  if (turns?.open || saved || !heardNow().cards.length) return;
  if (await lockedOut("turns")) return;
  if (turns?.open) return;
  if (!turns) {
    let made;
    try {
      made = await import("./preview-turns.js?v=5");
    } catch {
      return toast("Preview Turns didn't load. Try again.", true);
    }
    turns ||= made.initPreview({
      el, miles,
      factor: (OWN ? OWN_DIRECTION : DAY_DIRECTION).factor,
      map: () => (mapReady ? map : null),
      line: () => plan.path?.geometry,
      steps: () => plan.path?.instructions,
      turns: heardNow,
      still: () => !!STILL?.matches,
      looksGood: (key) => {
        plan.turnsOk = [...(plan.turnsOk || []), key].slice(-200);
        saveDraft();
        renderTurnsRow();
      },
      edit: fixTurn,
      opened: () => {
        pills?.shown(false);
        suggest?.close();
        hidePinTip();
        lineDot?.hide();
        gapPlus?.sync();
        drawPins();
        showGreatRoads(false);
      },
      closed: (focus) => {
        pills?.shown(mapReady && !saved);
        drawPins();
        gapPlus?.sync();
        showGreatRoads(true);
        if (focus) $("turns-open").focus({ preventScroll: true });
      },
    });
  }
  // The road could have gone, or the route been saved, while it loaded.
  if (saved) return;
  doneFixing();
  closeOptions();
  closeLeave();
  closeClickMenu();
  closeGap();
  turns.show();
}

/// The great roads are drawn roughly: close in on a turn they'd cross the real ones.
function showGreatRoads(on) {
  for (const id of ["glow", "casing", "line", "hit"]) if (mapReady) map.setLayoutProperty(`good-roads-${id}`, "visibility", on ? "visible" : "none");
}

/// Edit Here: the planner again, at the spot. The stop or waypoint behind the
/// issue is ringed, its row says what to do; with none near, the spot alone.
let turnFix = null; // { path, id, words, and once there's a spot to move it to: spot, clear() }
function fixTurn(card) {
  const { pointId, why, do: words } = card.issue;
  const point = plan.waypoints.find((w) => w.id === pointId);
  turnFix = { path: plan.path, id: point ? pointId : null, words: words || why };
  const phone = document.documentElement.classList.contains("phone");
  const row = markTurnFix();
  if (phone) roomFor(row);
  const { left, top, right, bottom } = $("panel").getBoundingClientRect();
  const box = $("map").getBoundingClientRect();
  // A phone held sideways: clear of the buttons along the map's top, and a little further out.
  const lying = !phone && box.height < 420;
  const padding = phone ? { top: Math.min(40, (top - box.top) / 5), left: 0, right: 0, bottom: box.bottom - top } : { top: lying ? 100 : 0, left: right - box.left, right: 0, bottom: 0 };
  // The turn in view too, when it's close by and there's room for both.
  const near = point && (!phone || top - box.top > 300) && meters(point, { lon: card.at[0], lat: card.at[1] }) < 250;
  turns.goTo(point ? [[point.lon, point.lat], ...(near ? [card.at] : [])] : [card.at], padding, phone ? 16.2 : lying ? 15.9 : 16.6);
  if (!row) return $("turns-open").focus({ preventScroll: true });
  row.focus({ preventScroll: true });
  showFix(row);
  offerMove(card);
}
/// The amber row in view. The rows alone scroll: scrollIntoView would move the sheet's inside too.
function showFix(row) {
  const phone = document.documentElement.classList.contains("phone");
  const rows = row.closest(".scroll"), r = row.getBoundingClientRect(), view = rows.getBoundingClientRect();
  // A phone held sideways: the list is shorter than the row, whose end is what to do.
  if (!phone && r.height > view.height - 12) return void (rows.scrollTop += r.bottom - view.bottom + 12);
  const head = phone && $("panel").classList.contains("fix-head") ? listHead() : 0;
  if (phone || r.top < view.top || r.bottom > view.bottom) rows.scrollTop += r.top - view.top - (head ? head + 7 : 12);
}

// ── Moving a stop (Chris 12/24; move-stop.js) ──

/// What came of the spots tried on the last few routes, so none is asked for twice.
const spotsTried = new Map();
function triedFor(path, id) {
  const key = JSON.stringify([placesKey(), plan.waypoints.map((w) => w.type), plan.style, plan.avoids, dayLeave(), path.distanceMeters, path.geometry.length, id]);
  if (!spotsTried.has(key)) spotsTried.set(key, new Map());
  if (spotsTried.size > 20) spotsTried.delete(spotsTried.keys().next().value);
  return spotsTried.get(key);
}
/// A stop the route makes a U-turn for: a spot on the road being driven that
/// needs none, looked for on the side. With one, its row and the map offer it;
/// with none, or no answer, they stay as they are.
async function offerMove(card) {
  const fix = turnFix, { points, end } = pointsHeard(), index = points.findIndex((w) => w.id === fix.id);
  if (card.issue.kind !== "uturn" || points[index]?.type !== "stop") return;
  const still = () => turnFix === fix && plan.path === fix.path;
  const at = (spot) => points.map((w, i) => (i === index ? { ...w, ...spot } : w));
  let made, spot = null;
  try {
    made = await import("./move-stop.js?v=2");
    if (!still()) return;
    spot = await made.findSpot({
      path: fix.path, points, index, turn: card.meters, still, tried: triedFor(fix.path, fix.id),
      ask: async (to) => (await planner("route", routeBody(plan.waypoints.map((w) => (w.id === fix.id ? { ...w, ...to } : w))), { quiet: true })).path,
      hear: (path, to) => heardOn(path, { points: to ? at(to) : points, end }).issues,
    });
  } catch {
    // It can still be dragged.
  }
  if (!spot || !still()) return;
  fix.spot = spot;
  fix.words = `${fix.words.split(". ")[0]}. A spot on ${spot.road} doesn’t need one.`;
  fix.clear = mapReady ? made.ghostPin(map, points[index], spot) : null;
  // Scrolled or slid away from it, the list stays where they have it.
  const seen = fixInView(), row = markTurnFix();
  if (!row || !seen) return;
  if (document.documentElement.classList.contains("phone")) roomFor(row, 18);
  showFix(row);
}
function fixInView() {
  const row = $("rows").querySelector(".turn-fix");
  if (!row || (document.documentElement.classList.contains("phone") && sheet?.height() !== "half")) return false;
  const r = row.getBoundingClientRect(), view = row.closest(".scroll").getBoundingClientRect();
  return r.top < view.bottom && r.bottom > view.top;
}
/// Move Stop: it keeps its name, note, minutes and place in the list; the road
/// it's on now goes under its name, or is its name when that was an address
/// (exact-places.js movedOnto). One step to undo.
function moveStop() {
  const { id, spot } = turnFix || {}, stop = plan.waypoints.find((w) => w.id === id);
  if (!stop || !spot) return;
  edit(() => Object.assign(stop, movedOnto(stop, spot.road), {
    lat: spot.lat, lon: spot.lon, road: null, moved: undefined,
    // Not looked up again, or a house number near there would take the road's place.
    exact: stop.label && stop.town ? true : undefined,
  }));
  saidWords = `Stop moved to ${spot.road}`;
  toast(saidWords, false, { onMap: true });
  // Its button is gone: the way back is next.
  $("undo").focus({ preventScroll: true });
  if (!document.documentElement.classList.contains("phone")) return;
  // Still in view, with the row after it, under the list's header.
  const row = waypointRow(id);
  roomFor(row, row.nextElementSibling.offsetHeight + 13);
  showFix(row);
}
/// How tall the list's header is on a phone: its title, and One way to Options.
const listHead = () => [$("list-head"), $("ctls")].reduce((sum, n) => sum + (n.offsetHeight && n.offsetHeight + 12), 0);
/// A phone's sheet tall enough for the whole amber row, some of the next one
/// (`more`) under it, and the list's header kept over it where that leaves a map.
function roomFor(row, more = 32) {
  if (!sheet) return;
  $("panel").classList.remove("fix-head");
  sheet.room(0);
  sheet.set("half", { animate: false });
  if (!row) return;
  const need = row.offsetHeight + more, head = listHead();
  sheet.room(need + head);
  const over = sheet.top() - $("map").getBoundingClientRect().top;
  if (over >= 160) $("panel").classList.add("fix-head");
  else sheet.room(need);
  sheet.set("half", { animate: false });
}
const waypointRow = (id) => $("rows").querySelector(`li[data-role="waypoint"][data-index="${plan.waypoints.findIndex((w) => w.id === id)}"]`);
function markTurnFix() {
  if (!turnFix) return null;
  if (plan.path !== turnFix.path) return doneFixing();
  const row = turnFix.id && waypointRow(turnFix.id);
  if (!row) return null;
  if (!row.classList.contains("turn-fix")) {
    row.classList.add("turn-fix");
    row.tabIndex = -1;
    row.appendChild(el("p", "turn-why")).setAttribute("aria-live", "polite");
  }
  const why = row.querySelector(".turn-why");
  if (why.textContent !== turnFix.words) turns.put(why, turnFix.words);
  if (turnFix.spot && !row.querySelector(".turn-move")) {
    const move = el("button", "turn-move", "Move Stop");
    move.type = "button";
    move.addEventListener("click", moveStop);
    row.append(move);
  }
  return row;
}
/// The route changed, or they've moved on: the ring and the amber go.
function doneFixing() {
  sheet?.room(0);
  $("panel").classList.remove("fix-head");
  if (!turnFix) return null;
  turnFix.clear?.();
  turnFix = null;
  turns?.ring(null);
  const row = $("rows").querySelector(".turn-fix");
  row?.classList.remove("turn-fix");
  row?.querySelector(".turn-why")?.remove();
  row?.querySelector(".turn-move")?.remove();
  return null;
}

function renderNotice() {
  const shown = !!plan.imported && !plan.imported.dismissed;
  $("import-notice").hidden = !shown;
  if (!shown) return;
  $("import-title").textContent = `Imported from ${plan.imported.source}`;
  $("import-detail").textContent = plan.imported.matched
    ? `Matched to its roads · ${plan.imported.turns} turns`
    : "Some of it couldn't be matched to roads, so it's drawn as it was";
}

function syncImportButton() {
  $("link-go").disabled = !$("link-in").value.trim();
}

/// The totals' time (E6-4): "1h 5m", "42 min".
const figureTime = (seconds) => formatDuration(seconds);

function renderFigures() {
  if (DRIVE) return driveFigures();
  if (OWN) return ownFigures();
  const distance = plan.path ? formatDistance(plan.path.distanceMeters, miles) : null;
  roll($("fig-dist"), distance ? distance.value : "–");
  $("fig-dist-unit").textContent = distance ? distance.unit : miles ? "miles" : "km";
  // Drive time is the driving, as the apps' Drive Time and a club day's
  // figures: the stops' stays aren't in it (QA S3, 11/30: 12 min with a
  // 25 min stay said 37). Arrive and the calendar still add them.
  roll($("fig-time"), plan.path ? figureTime(plan.path.durationSeconds) : "–");
  const stops = stopCount();
  roll($("fig-stops"), String(stops));
  $("fig-stops-unit").textContent = stops === 1 ? "stop" : "stops";
}

/// Your own route (the 2.0 board, as the app's planner): Drive Time, Miles,
/// Climb, each named under its figure.
function ownFigures() {
  roll($("fig-time"), plan.path ? figureTime(plan.path.durationSeconds) : "–");
  $("fig-time-unit").textContent = "Drive Time";
  roll($("fig-dist"), plan.path ? String(Math.round(plan.path.distanceMeters / (miles ? 1609.344 : 1000))) : "–");
  $("fig-dist-unit").textContent = miles ? "Miles" : "Kilometers";
  const climb = plan.path ? climbNow() : null;
  roll($("fig-stops"), climb === null ? "–" : heightText(climb));
  $("fig-stops-unit").textContent = "Climb";
  askClimb();
}

/// How far it climbs, in metres, once it's been measured: null until then.
const climbNow = () => plan.profile?.climbMeters ?? climbOf(plan.elevationProfile?.metersAboveSea);

/// The climb of the road as it's drawn: asked once a road has stood for two
/// seconds, so a run of edits asks once. A measure costs about a unit for
/// every four miles from the day's lookups, which searches and roads need
/// more, so a visit spends only so much on it; past that, the save measures
/// it, as before.
const CLIMB_WAIT_MS = 2000;
const CLIMB_UNITS = { guest: 30, account: 300 };
let climbTimer = 0;
let climbFor = null;
let climbSpent = 0;
function askClimb() {
  const road = plan.path;
  if (!road?.geometry?.length || saved || climbFor === road || climbNow() !== null) return;
  climbFor = road;
  clearTimeout(climbTimer);
  climbTimer = setTimeout(async () => {
    if (plan.path !== road || climbNow() !== null) return;
    const units = Math.min(60, Math.ceil(road.distanceMeters / 1609.344 / 4) + 2);
    if (climbSpent + units > (session ? CLIMB_UNITS.account : CLIMB_UNITS.guest)) return;
    climbSpent += units;
    try {
      const measured = await planner("profile", { path: road.geometry });
      if (plan.path !== road || !measured) return;
      plan.profile = measured;
      plan.elevationProfile = measured.elevationProfile || plan.elevationProfile;
      saveDraft();
      renderFigures();
    } catch {
      // It stays "–": nothing depends on it.
    }
  }, CLIMB_WAIT_MS);
}

/// A drive's day (mock v11): distance, driving (the road's time, the stops'
/// timers in the arrive time) and the arrive clock time.
function driveFigures() {
  const distance = plan.path ? formatDistance(plan.path.distanceMeters, miles) : null;
  roll($("fig-dist"), distance ? `${distance.value} ${distance.unit === "miles" ? "mi" : "km"}` : "–");
  $("fig-dist-unit").textContent = "distance";
  roll($("fig-time"), plan.path ? figureTime(plan.path.durationSeconds) : "–");
  $("fig-time-unit").textContent = "driving";
  const day = scheduleOf(plan, leaveMinutes());
  roll($("fig-stops"), day ? clock(day.arrive) : "–");
  $("fig-stops-unit").textContent = "arrive";
}

const STILL = window.matchMedia?.("(prefers-reduced-motion: reduce)");

/// A figure that rolls to its new value like a slot machine's reels (the
/// user, 2026-10-29): each digit a strip of 0–9 twice over, spun from the
/// digit it showed (or 0) to the new one on the second turn, left to right.
/// Only when it changes; still for reduced motion. Read aloud as text.
function roll(node, text) {
  if (node.dataset.shown === text) return;
  const before = node.dataset.shown || "";
  node.dataset.shown = text;
  if (STILL?.matches || !/\d/.test(text)) {
    node.textContent = text;
    return;
  }
  node.textContent = "";
  const spoken = el("span", "visually-hidden", text);
  const shown = el("span", "rolling");
  shown.setAttribute("aria-hidden", "true");
  node.append(spoken, shown);
  // The old digits, lined up from the right with the new ones.
  const old = before.padStart(text.length, " ").slice(-text.length);
  const reels = [];
  [...text].forEach((ch, i) => {
    // Not a digit: in a box like a reel's, so it sits on the same line.
    // A unit ("mi", "h") in the site's words font (club flow v11: figures Oxanium, units Figtree).
    if (!/\d/.test(ch)) return shown.append(el("span", /[a-z]/i.test(ch) ? "slot unit" : "slot", ch === " " ? "\u00a0" : ch));
    const slot = el("span", "slot");
    const reel = el("span", "reel");
    reel.innerHTML = "0123456789".repeat(2).split("").map((d) => `<span>${d}</span>`).join("");
    const from = /\d/.test(old[i]) ? Number(old[i]) : 0;
    reel.style.transform = `translateY(${-from * 5}%)`;
    slot.append(reel);
    shown.append(slot);
    reels.push([reel, 10 + Number(ch), reels.length]);
  });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const [reel, to, order] of reels) {
      reel.style.transitionDelay = `${order * 70}ms`;
      reel.style.transform = `translateY(${-to * 5}%)`;
    }
  }));
}

function renderRows() {
  const list = $("rows");
  // A gap's field is kept through it, with what's typed and the caret.
  const typing = gap?.row?.contains(document.activeElement) && document.activeElement === gap.input ? [gap.input.selectionStart, gap.input.selectionEnd] : null;
  list.innerHTML = "";
  const labels = markerLabels(plan.waypoints);
  suggest?.changed();
  pills?.changed();
  // The Suggest links are off the rows (Chris, 11/29: they go with marker notes).
  // A club day's start is its meet place (Product's E2-1, Chris's E2E 11/30).
  list.append(placeRow({ role: "start", point: plan.start, placeholder: DRIVE ? "Meet place" : "Choose a start" }));
  // Under each marker's row, "Add note • Mile N" (Chris, 12/02): how far along the route it is.
  const line = plan.path?.geometry;
  const along = line?.length > 1 ? inOrder(line, plan.waypoints) : [];
  plan.waypoints.forEach((w, i) => list.append(placeRow({ role: "waypoint", point: w, index: i, label: labels[i], meters: along[i] })));
  // The point just added, lit up for a while where it landed (E3-6).
  const added = lit && list.querySelector(`li[data-role="waypoint"][data-index="${plan.waypoints.findIndex((w) => w.id === lit.id)}"]`);
  if (added) {
    added.classList.add("just-added");
    requestAnimationFrame(showLit);
  }
  // Always there, even empty, so the list reads start, stops, destination
  // (the user, 2026-10-29).
  const adder = addRow();
  acceptDrops(adder, plan.waypoints.length);
  list.append(adder);
  if (loops()) {
    const li = el("li", "row dest");
    li.append(plan.start ? placeBadge("dest", plan.start, "the end") : markBadge("dest"), textCell(plan.trip === "outAndBack" ? "Back the same way to the start" : "Back to the start"));
    acceptDrops(li, plan.waypoints.length);
    list.append(li);
  } else {
    list.append(placeRow({ role: "end", point: plan.end, placeholder: "Choose a destination", meters: line?.length > 1 ? plan.path.distanceMeters : undefined }));
  }
  if (DRIVE) scheduleRows(list);
  if (pointed) list.querySelector(["start", "end"].includes(pointed) ? `li[data-role="${pointed}"]` : `li[data-role="waypoint"][data-index="${plan.waypoints.findIndex((w) => w.id === pointed)}"]`)?.classList.add("pointed");
  putGap();
  if (typing && gap) {
    gap.input.focus({ preventScroll: true });
    gap.input.setSelectionRange(...typing);
  }
  // The empty panel already says to search or click the map.
  $("rows-hint").hidden = plan.waypoints.length < 2 || startMode === "import";
  $("rows-hint").textContent = document.documentElement.classList.contains("phone") ? "Press and hold a row to move it." : "Drag a row to reorder.";
  markTurnFix();
  if (focusAfterRender) {
    const target = list.querySelector(focusAfterRender);
    focusAfterRender = null;
    target?.focus();
  }
  gapPlus?.sync();
}

/// The day's leave time in minutes after midnight: the Leave picked here,
/// else the day's own (drive-day.js), else none.
function leaveMinutes() {
  if (plan.leaveAt) {
    const d = new Date(plan.leaveAt);
    return d.getHours() * 60 + d.getMinutes();
  }
  const m = /^(\d{1,2}):(\d{2})/.exec(driveDay?.day()?.leave || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/// A drive's day as a schedule (club flow mock v11): the clock time beside
/// the start, each stop and the end; each leg's time and distance under the
/// row it leaves from; a leg over two hours said there, with Add a stop.
/// Naming a place for the break would need the planner's `along` search on
/// every change, so it isn't (DevOps, 11/13).
function scheduleRows(list) {
  const plan_ = scheduleOf(plan, leaveMinutes());
  list.classList.toggle("timed-rows", !!plan_);
  if (!plan_) return;
  const time = (minutes, word) => {
    const t = el("time", "clock", clock(minutes));
    t.append(el("small", "", word));
    return t;
  };
  // A computer has no column for the times, or the rows with one stood 44 px in from the waypoints (Chris, 12/26):
  // the time leads the line under the name ("Leave 8:45 · Start · Sonoma"). A phone keeps its column (plan.css).
  const timed = (li, minutes, word) => {
    li.prepend(time(minutes, word));
    const cell = li.querySelector(":scope > .cell");
    let under = cell.querySelector(":scope > .row-under");
    const when = el("span", "row-when", `${word[0].toUpperCase()}${word.slice(1)} `);
    when.append(el("b", "num", clock(minutes)));
    if (under) when.append(" · ");
    else {
      under = el("span", "row-under only-when");
      cell.append(under);
    }
    under.prepend(when);
  };
  const legNote = (li, i, lead = "") => {
    const leg = plan_.legs[i];
    if (!leg) return;
    // On the row's note line when it has one (Chris 12/11: "Add note • 3h 3m · 61 mi", as a waypoint's
    // "Add note • Mile 6"); else its own line, as before.
    const sub = li.querySelector(":scope > .cell > .row-sub");
    if (sub) {
      // The "•" only between two things on a line: hidden when the leg wraps to a line of its own (Product S3,
      // 12/11: Alice's "• Leave 9:26 · 29 min · 16 mi" opened its line with it). legDots, as the width changes.
      const note = el("span", "row-mile row-leg");
      note.append(el("span", "row-dot", "• "), `${lead}${legLine(leg, miles)}`);
      sub.append(note);
    }
    else li.append(el("div", "leg-next", `${lead}${legLine(leg, miles)}`));
    if (!plan_.long.includes(i)) return;
    const brk = el("div", "brk", breakLine(leg));
    const add = el("button", "linkish", "+ Add a stop");
    add.type = "button";
    // A field right under this line, for a stop in this leg (Product's E3-7,
    // Chris's E2E 11/30: it went where least distance put it).
    add.addEventListener("click", () => {
      list.querySelector("li.leg-add")?.remove();
      const lo = li.dataset.role === "start" ? 0 : Number(li.dataset.index) + 1;
      const next = plan.waypoints.findIndex((w, k) => k >= lo && w.type === "stop");
      const row = addRow({ leg: { lo, hi: next < 0 ? plan.waypoints.length : next } });
      row.classList.add("leg-add");
      li.after(row);
      const input = row.querySelector("input");
      // Gone on Escape or a click elsewhere (a pick from its list first).
      input.addEventListener("keydown", (e) => { if (e.key === "Escape") row.remove(); });
      input.addEventListener("blur", () => setTimeout(() => { if (!row.contains(document.activeElement)) row.remove(); }, 300));
      input.focus();
    });
    brk.append(add);
    li.append(brk);
  };
  let stop = 0;
  for (const li of list.children) {
    const role = li.dataset.role;
    const index = Number(li.dataset.index);
    if (role === "start") {
      timed(li, plan_.leave, "leave");
      legNote(li, 0);
    } else if (role === "waypoint" && plan.waypoints[index]?.type === "stop") {
      const s = plan_.stops[stop];
      timed(li, s.arrive, "arrive");
      stop += 1;
      legNote(li, stop, s.stay ? `Leave ${clock(s.leave)} · ` : "");
    } else if (role === "end" || (li.classList.contains("dest") && !role)) {
      timed(li, plan_.arrive, "arrive");
    } else if (role !== "waypoint" && !li.classList.contains("suggest-row")) {
      // On a phone the add row keeps the column; a suggest line lines up with the fields by its own indent.
      // A waypoint has no clock and no empty column either (Chris, 12/02: no extra left indent).
      li.prepend(el("span", "clock"));
    }
  }
  legDots(list);
}

/// A leg note's "•" hidden when the note starts its own line (laid out once the rows are on the page, and again
/// whenever the list's width changes).
let legDotsWatch = null;
function legDots(list) {
  const mark = () => {
    for (const note of list.querySelectorAll(".row-leg")) {
      const prev = note.previousElementSibling;
      const alone = !prev || note.getBoundingClientRect().top > prev.getBoundingClientRect().top + 4;
      note.classList.toggle("line-start", alone);
    }
  };
  requestAnimationFrame(mark);
  if (!("ResizeObserver" in window)) return;
  legDotsWatch?.disconnect();
  legDotsWatch = new ResizeObserver(() => requestAnimationFrame(mark));
  legDotsWatch.observe(list);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function textCell(text) {
  const cell = el("div", "cell");
  cell.append(el("span", "dim", text));
  cell.style.minHeight = "46px";
  cell.style.justifyContent = "center";
  return cell;
}

const roleWord = (role, point) => (role === "start" ? "Start" : role === "end" ? "Finish" : point.type === "stop" ? "Stop" : "Waypoint");

/// An empty row as the board has it: what goes here, and how; a click, or a
/// key, and it's the search field under it.
function emptyWords(cell, name) {
  const words = el("span", "row-ph");
  words.setAttribute("aria-hidden", "true");
  words.append(el("b", "", name), el("span", "", "Tap the map, or search"));
  words.addEventListener("click", () => cell.querySelector("input").focus());
  cell.append(words);
}

function rowName(point, role) {
  if (!point) return "";
  if (point.label) return point.label;
  if (role === "waypoint") return point.type === "stop" ? "Stop" : point.road || "Waypoint";
  return role === "start" ? "Start" : "Destination";
}

const LOCK_ICON = '<svg class="note-lock" width="12" height="12" role="img" aria-label="Club"><use href="#i-lock"/></svg>';
/// Under a marker's row: its note, or Add note (Chris, 11/30), then "• Mile N"
/// where it is on the route (Chris, 12/02; none for the start).
function noteLine(role, point, meters) {
  const text = plan.markerNotes?.[markerKey(role, point)] || "";
  const b = el("button", `linkish row-note${text ? " has" : ""}`, text || NOTE_WORDS.add);
  b.type = "button";
  b.addEventListener("click", () => openMarkerNote(role, point));
  const sub = el("div", "row-sub");
  sub.append(b);
  if (!text && toolsLock()) b.insertAdjacentHTML("beforeend", LOCK_ICON);
  if (Number.isFinite(meters)) sub.append(el("span", "row-mile", `• ${mileWords(meters)}`));
  return sub;
}

/// "Mile 15" ("Km 24" in kilometres), from the start along the route.
function mileWords(meters) {
  return miles ? `Mile ${Math.round(meters / 1609.344)}` : `Km ${Math.round(meters / 1000)}`;
}

/// A marker's note, in its window; kept on the plan (Undo has it), sent when
/// the route is saved.
let noteAsked = false; // one window, however often it's pressed on a slow line
async function openMarkerNote(role, point) {
  if (!point || noteAsked) return;
  const key = markerKey(role, point);
  if (!key) return;
  if (!plan.markerNotes?.[key]) {
    noteAsked = true;
    try { if (await lockedOut("notes")) return; } finally { noteAsked = false; }
  }
  const text = await editNote({ title: rowName(point, role), text: plan.markerNotes?.[key] || "" });
  if (text === null || text === (plan.markerNotes?.[key] || "")) return;
  edit(() => {
    const notes = { ...(plan.markerNotes || {}) };
    if (text) notes[key] = text;
    else delete notes[key];
    plan.markerNotes = notes;
  }, { geometry: false });
}

/// Notes as last sent for a route, so a save sends only what changed.
let notesSent = { route: null, notes: {} };

/// The saved route's marker notes (route_notes_list by its link), onto the plan.
async function loadMarkerNotes(token) {
  if (!token) return;
  try {
    const got = markerNotesOf(await rpc("route_notes_list", { p_share_token: token }));
    // A draft brought back: its own note changes on what the route has now.
    plan.markerNotes = plan.notesBase ? mergeNotes(got, plan.notesBase, plan.markerNotes || {}) : got;
    plan.notesBase = { ...got };
    notesSent = { route: (plan.id || plan.driveRoute?.id || "").toLowerCase(), notes: { ...got } };
    render();
  } catch {
    // The route opens without them; nothing is lost on the server.
  }
}

/// After a save: each marker's note that changed, to `routeId`. → false
/// when one couldn't be sent (said, and the page stays).
async function syncMarkerNotes(routeId) {
  const id = String(routeId || "").toLowerCase();
  if (!id) return true;
  if (notesSent.route !== id) notesSent = { route: id, notes: {} };
  // Each note on its own: one that fails doesn't keep the others back (QA, 11/30).
  let failed = 0;
  for (const { marker_id, text } of notesToSend(plan.markerNotes || {}, notesSent.notes, presentKeys(plan, loops()))) {
    try {
      await rpc("route_note_marker_set", { p_route_id: id, p_marker_id: marker_id, p_text: text });
      if (text) notesSent.notes[marker_id] = text;
      else delete notesSent.notes[marker_id];
    } catch {
      failed++;
    }
  }
  if (failed) toast(failed === 1 ? "Couldn't save a note. Try again." : `Couldn't save ${failed} notes. Try again.`, true);
  return !failed;
}

function placeRow({ role, point, index, label, placeholder, meters }) {
  const li = el("li", `row${role === "end" ? " dest" : ""}`);
  li.dataset.role = role;
  if (index !== undefined) li.dataset.index = String(index);
  if (role === "waypoint") li.append(waypointBadge(point, label));
  else {
    const kind = role === "end" ? "dest" : "start";
    li.append(point ? placeBadge(kind, point, role === "end" ? "the destination" : "the start") : markBadge(kind));
  }

  const cell = el("div", "cell");
  const wrap = el("span", "input-wrap");
  const input = el("input", `row-input${point ? "" : " empty"}`);
  input.type = "text";
  input.autocomplete = "off";
  input.setAttribute("autocorrect", "off");
  input.spellcheck = false;
  input.value = rowName(point, role);
  input.title = input.value;
  input.placeholder = placeholder || "Search for a place";
  input.setAttribute("aria-label", role === "start" ? "Start" : role === "end" ? "Destination" : `${point.type === "stop" ? "Stop" : "Waypoint"} ${label}`);
  input.dataset.focus = role === "waypoint" ? `w${index}` : role;
  wrap.append(input);
  // A phone (QA's iOS pass, 11/16): the name is text, not a live field, so
  // a long press picks the row up instead of selecting the words; a tap
  // swaps the field in, typing as before.
  if (point) {
    const name = el("button", "row-name", input.value);
    name.type = "button";
    name.tabIndex = -1;
    name.setAttribute("aria-hidden", "true");
    name.addEventListener("click", () => {
      li.classList.add("editing");
      input.focus();
      input.select();
    });
    input.addEventListener("blur", () => li.classList.remove("editing"));
    if (OWN) cell.addEventListener("click", (event) => { if (event.target.closest(".row-under")) name.click(); });
    wrap.append(name);
  }
  if (role === "waypoint" && point.type === "stop") {
    input.classList.add("timed");
    wrap.append(stayControl(point));
  }
  const line = el("div", "field-line");
  line.append(wrap);
  if (role === "waypoint") line.append(kindSwitch(point));
  cell.append(line);
  // The line under its name (Chris, 12/21): what it is, and its address or town.
  if (point) {
    const under = underLine(roleWord(role, point), point);
    cell.append(el("span", "row-under", under));
    // Nothing but what it is: its note goes on the same line.
    cell.classList.toggle("bare", under === roleWord(role, point));
  }
  else if (OWN) emptyWords(cell, input.placeholder);
  // A placed marker's note line (Chris, 11/30).
  if (point && (point.lat != null)) {
    cell.append(noteLine(role, point, role === "start" ? undefined : meters));
    cell.querySelector(".row-note").dataset.what = roleWord(role, point);
  }
  li.append(cell);
  attachSearch(li, input, (place) => choosePlace(role, index, place));

  // Only what's between the ends moves; the start and destination stay put.
  const movable = role === "waypoint";
  const grip = el(movable ? "button" : "span", `grip${movable ? "" : " off"}`);
  if (movable) {
    grip.type = "button";
    grip.innerHTML = '<svg aria-hidden="true"><use href="#i-grip"/></svg>';
    grip.setAttribute("aria-label", "Drag to reorder. Or use the arrow keys.");
  }
  li.append(grip);
  if (movable) makeDraggable(li, grip, index);
  else if (role === "end") acceptDrops(li, plan.waypoints.length);
  // Removing takes the whole row, so it sits outside the field, past the
  // handle, and shows when the row is pointed at.
  if (point) {
    const clear = el("button", "clear", "×");
    clear.type = "button";
    clear.setAttribute("aria-label", "Remove this row");
    clear.title = "Remove";
    clear.addEventListener("click", () => removePoint(role, index));
    li.append(clear);
  } else {
    li.append(el("span", "clear off"));
  }
  // A phone (Chris, 11/16): the name as text, and one button on the right
  // for the rest: Stop or waypoint, the stay, moving and removing.
  if (point) {
    const more = el("button", `row-more${role === "waypoint" && point.type === "stop" ? " timer" : ""}${point.stayMinutes ? " set" : ""}`);
    more.type = "button";
    more.innerHTML = role === "waypoint" && point.type === "stop" ? '<svg aria-hidden="true"><use href="#i-clock"/></svg>' : "⋯";
    more.setAttribute("aria-label", `More for ${rowName(point, role)}`);
    more.addEventListener("click", () => rowSheet(role, index));
    li.append(more);
  }
  return li;
}

/// A row's sheet on a phone: what's beside the field on a computer.
function rowSheet(role, index) {
  const point = role === "start" ? plan.start : role === "end" ? plan.end : plan.waypoints[index];
  if (!point) return;
  const items = [];
  if (role === "waypoint") {
    const seg = el("div", "act-seg");
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", "Stop or waypoint");
    for (const [type, word] of [["stop", "Stop"], ["marker", "Waypoint"]]) {
      const b = el("button", "", word);
      b.type = "button";
      b.setAttribute("aria-pressed", String((point.type === "stop" ? "stop" : "marker") === type));
      b.addEventListener("click", () => {
        if ((point.type === "stop" ? "stop" : "marker") === type) return;
        if (type === "stop" && stopCount() >= MAX_STOPS) return toast(`A route has up to ${MAX_STOPS} stops.`, true);
        sheetNode.close();
        edit(() => {
          point.type = type;
          if (type !== "stop") delete point.stayMinutes;
        }, { geometry: false });
        if (type === "stop" && !point.label) nameSpot(point);
      });
      seg.append(b);
    }
    items.push(seg);
    if (point.type === "stop") {
      const stay = el("label", "act-stay");
      stay.append(el("span", "", "Time to stay"));
      const wrap = el("span", "select small");
      const select = stayControl(point).querySelector("select");
      select.removeAttribute("aria-label");
      wrap.append(select);
      wrap.insertAdjacentHTML("beforeend", '<svg aria-hidden="true"><use href="#i-chev"/></svg>');
      stay.append(wrap);
      select.addEventListener("change", () => sheetNode.close());
      items.push(stay);
    }
  }
  // Into the gap beside it: the field there, or a phone's Add a stop.
  const at = role === "start" ? -1 : role === "end" ? plan.waypoints.length : index;
  if (!GROUP && role !== "start") items.push({ label: "Add before", run: () => openGap(at) });
  if (!GROUP && role !== "end") items.push({ label: "Add after", run: () => openGap(at + 1) });
  if (role === "waypoint") {
    if (index > 0) items.push({ label: "Move up", run: () => move(index, index - 1) });
    if (index < plan.waypoints.length - 1) items.push({ label: "Move down", run: () => move(index, index + 1) });
  }
  // Its note too: nothing's shown by pointing at the row here.
  if (OWN) items.push({ label: NOTE_WORDS.add, icon: !plan.markerNotes?.[markerKey(role, point)] && toolsLock() ? LOCK_ICON : "", run: () => openMarkerNote(role, point) });
  items.push({ label: role === "waypoint" ? `Remove this ${point.type === "stop" ? "stop" : "waypoint"}` : role === "start" ? "Remove the start" : "Remove the destination", run: () => removePoint(role, index) });
  const sheetNode = actionSheet({ title: rowName(point, role), items });
}

/// Stop or waypoint: a quiet dropdown beside the field.
function kindSwitch(point) {
  return kindSelect(point.type === "stop" ? "stop" : "marker", (type) => {
    edit(() => {
      point.type = type;
      if (type !== "stop") delete point.stayMinutes;
    }, { geometry: false });
    if (type === "stop" && !point.label) nameSpot(point);
  });
}

function kindSelect(value, onChange) {
  const wrap = el("span", "kind");
  const select = el("select");
  select.setAttribute("aria-label", "Stop or waypoint");
  select.append(new Option("Waypoint", "marker"), new Option("Stop", "stop"));
  select.value = value;
  select.addEventListener("change", () => {
    if (select.value === "stop" && stopCount() >= MAX_STOPS) {
      select.value = "marker";
      return toast(`A route has up to ${MAX_STOPS} stops.`, true);
    }
    onChange(select.value);
  });
  wrap.append(select);
  wrap.insertAdjacentHTML("beforeend", '<svg aria-hidden="true"><use href="#i-chev"/></svg>');
  return wrap;
}

/// How long a stop's stay is: a timer button, filled once there's a time.
function stayControl(point) {
  const stayText = (minutes) => `Stay ${stayDuration(minutes)}`;
  const stay = el("span", `stay${point.stayMinutes ? " set" : ""}`);
  stay.innerHTML = '<svg aria-hidden="true"><use href="#i-clock"/></svg>';
  stay.title = point.stayMinutes ? stayText(point.stayMinutes) : "Add stay time";
  const select = el("select");
  select.setAttribute("aria-label", point.stayMinutes ? `Time to stay: ${stayText(point.stayMinutes)}` : "Add stay time");
  select.append(new Option("No stay time", "0"));
  for (const minutes of stayChoices(point.stayMinutes)) select.append(new Option(stayText(minutes), String(minutes)));
  select.value = String(point.stayMinutes || 0);
  select.addEventListener("change", () => edit(() => {
    const minutes = Number(select.value);
    if (minutes) point.stayMinutes = minutes;
    else delete point.stayMinutes;
  }, { geometry: false }));
  stay.append(select);
  return stay;
}

/// What the next added place becomes; waypoint unless chosen otherwise.
let addType = "marker";

function addRow({ after = null, leg = null } = {}) {
  const li = el("li", "row");
  li.dataset.role = "add";
  const plus = el("span", "badge new", "+");
  if (OWN) plus.insertAdjacentHTML("beforeend", '<svg class="add-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  li.append(plus);
  const cell = el("div", "cell");
  const line = el("div", "field-line");
  cell.append(line);
  li.append(cell);
  if (OWN) emptyWords(cell, leg ? "Add a stop" : "Add a stop or waypoint");
  // A plain search field, like the start's and the destination's: a pick
  // becomes a waypoint, whose row then has the Stop/Waypoint dropdown; it
  // works before there's a start or a destination (the user, 2026-10-29).
  const wrap = el("span", "input-wrap");
  const input = el("input", "row-input empty");
  input.setAttribute("autocorrect", "off");
  input.placeholder = leg ? "Add a stop" : "Add a stop or waypoint";
  input.setAttribute("aria-label", leg ? "Add a stop" : "Add a stop or waypoint");
  input.dataset.focus = "add";
  wrap.append(input);
  line.append(wrap);
  li.append(el("span", "grip off"), el("span", "clear off"));
  // A phone: the field opens Add a stop (its own field there).
  if (!after && !leg) input.addEventListener("focus", () => {
    if (!document.documentElement.classList.contains("phone")) return;
    input.blur();
    phoneAddStop(true);
  });
  attachSearch(li, input, (place) => {
    adding = false;
    if (leg) { legSlot = leg; addType = "stop"; }
    choosePlace("add", undefined, place);
    after?.();
  }, () => {
    adding = false;
    // On to another field: drawn again once that's left, or the keyboard would be lost.
    if (typingInRows()) rowsWaiting = true;
    else renderRows();
  });
  return li;
}

function removePoint(role, index) {
  edit(() => {
    if (role === "start") plan.start = null;
    else if (role === "end") plan.end = null;
    else plan.waypoints.splice(index, 1);
  });
}

/// The start alone, close up: a few blocks around it (Mapbox zoom 14–14.5).
const START_ZOOM = 14.25;

function choosePlace(role, index, place) {
  if (role === "add" && plan.waypoints.length >= MAX_WAYPOINTS) {
    return toast(`A route holds up to ${MAX_WAYPOINTS} stops and waypoints.`, true);
  }
  const spot = { id: newUUID(() => crypto.randomUUID()), lat: place.lat, lon: place.lon, label: clip(place.name, MOST_LABEL_CHARACTERS), ...lineOfPlace(place) };
  const settingUp = !routable();
  // Into a gap: where it is, and the map and the add row stay as they were.
  const inGap = role === "add" && !!gap, byKey = !!gap?.picked, road = !!lineNow();
  edit(() => {
    if (role === "start") plan.start = spot;
    else if (role === "end") plan.end = spot;
    else if (role === "waypoint") Object.assign(plan.waypoints[index], { lat: spot.lat, lon: spot.lon, label: spot.label, road: null, town: spot.town, address: spot.address, exact: undefined, moved: undefined });
    else {
      const type = addType === "stop" && stopCount() < MAX_STOPS ? "stop" : "marker";
      if (addType === "stop" && type !== "stop") toast(`A route has up to ${MAX_STOPS} stops, so this one is a waypoint.`);
      addType = "marker";
      plan.waypoints.splice(bestSlot(spot), 0, { ...spot, type });
    }
  });
  // A town, or a place with no street in its address: looked up once.
  if (!GROUP && !isHouse(spot.label) && !isHouse(spot.address)) {
    const target = role === "waypoint" ? plan.waypoints[index] : pointOf(spot.id);
    if (target && target.type !== "marker") lookUp(target);
  }
  if (inGap) {
    sayAdded(spot.id, road);
    if (!byKey || onAPhone()) return;
    focusAfterRender = `[data-focus="w${plan.waypoints.findIndex((w) => w.id === spot.id)}"]`;
    return renderRows();
  }
  // Setting up the ends, the map goes to the place; after that, a place found
  // by search is only brought into view, at the zoom the planner chose. A
  // start with no destination yet: a few blocks around it (Chris, 11/10).
  // A place that came along (search's, an event's) is here before the map is: then, once it is.
  const show = () => {
    if (role === "start" && !plan.end) map.flyTo({ center: [spot.lon, spot.lat], zoom: START_ZOOM, padding: fitPadding(), duration: 800 });
    else if (settingUp) map.easeTo({ center: [spot.lon, spot.lat], zoom: Math.max(map.getZoom(), 9), padding: fitPadding() });
    else if (!inView(spot.lon, spot.lat)) map.easeTo({ center: [spot.lon, spot.lat], padding: fitPadding() });
  };
  if (mapReady) show();
  else mapReadyHooks.push(show);
  if (role === "add") {
    adding = true;
    focusAfterRender = '[data-focus="add"]';
    renderRows();
  }
}

// typeahead: three letters and a pause, then up to six places near the map.
// Suggestions say where they are only once picked: the pair is one Search
// Box session, which a pick ends.
/// Search asks for places with where they are (the planner's `places`,
/// Search Box /forward) and shows them as numbered pins on the map too
/// (the user, 11/7: free, in Plan a route and the group flow). A planner
/// function from before `places` gets today's suggestions instead.
let placesAction = true;

/// `stay`: what's typed and found stays when the field is left (a gap's: the
/// map is where to look next). → puts its results away.
function attachSearch(li, input, onPick, onLeave, { stay = false } = {}) {
  let timer = 0;
  let results = [];
  let active = 0;
  let list = null;
  let pins = [];
  let session = crypto.randomUUID();
  const original = input.value;
  // What the field held when drawn: text typed past it and not yet picked keeps a draft's name step waiting.
  input.dataset.committed = original;
  const pick = async (suggestion) => {
    // Already placed (an answer from before suggestions): nothing to look up.
    if (Number.isFinite(suggestion.lat) && Number.isFinite(suggestion.lon)) return onPick(suggestion);
    try {
      const data = await planner("place", { id: suggestion.id, session });
      session = crypto.randomUUID();
      onPick({ ...data.place, name: suggestion.name, address: suggestion.address || data.place.address });
    } catch (failure) {
      toast(failure.message, true);
    }
  };
  const clearPins = () => {
    for (const pin of pins) pin.remove();
    pins = [];
  };
  const close = () => {
    list?.remove();
    list = null;
    li.classList.remove("searching");
    clearPins();
  };
  const setActive = (i) => {
    active = i;
    if (list) [...list.children].forEach((item, n) => item.setAttribute("aria-selected", String(n === active)));
    for (const pin of pins) pin.getElement().classList.toggle("on", Number(pin.getElement().dataset.n) === active);
  };
  const located = () => results.map((place, i) => ({ place, i })).filter(({ place }) => Number.isFinite(place.lat) && Number.isFinite(place.lon));
  // The results on the map, numbered as in the list; out of view, the map
  // comes to them.
  const drawPins = () => {
    clearPins();
    if (!map || !mapReady) return;
    const here = located();
    for (const { place, i } of here) {
      const node = el("button", `search-pin${i === active ? " on" : ""}`, String(i + 1));
      node.type = "button";
      node.tabIndex = -1;
      node.dataset.n = String(i);
      node.setAttribute("aria-label", `${i + 1}: ${place.name}`);
      node.addEventListener("mousedown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
        pick(place);
      });
      node.addEventListener("mouseenter", () => setActive(i));
      pins.push(new maplibregl.Marker({ element: node, anchor: "center" }).setLngLat([place.lon, place.lat]).addTo(map));
    }
    const view = map.getBounds();
    if (here.length && !here.some(({ place }) => view.contains([place.lon, place.lat]))) {
      const bounds = here.reduce((b, { place }) => b.extend([place.lon, place.lat]), new maplibregl.LngLatBounds([here[0].place.lon, here[0].place.lat], [here[0].place.lon, here[0].place.lat]));
      // Clear of the hint at the top and the edges, with room for the pins.
      const pad = fitPadding();
      fitTo(map, bounds, { top: pad.top + 50, bottom: pad.bottom + 40, left: pad.left + 30, right: pad.right + 30 }, { maxZoom: 12, duration: 500 });
    }
  };
  const show = (query) => {
    close();
    li.classList.add("searching");
    list = el("ul", "suggest");
    list.setAttribute("role", "listbox");
    if (!results.length) {
      list.append(el("li", "none", "No places found"));
    }
    const numbered = located().length > 0;
    results.forEach((place, i) => {
      const item = el("li");
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(i === active));
      // With pins on the map, each result's number matches its pin.
      if (numbered && Number.isFinite(place.lat)) item.append(el("span", "num", String(i + 1)));
      else item.innerHTML = '<svg aria-hidden="true"><use href="#i-pin"/></svg>';
      const text = el("span");
      const name = el("span", "n");
      const lower = place.name.toLowerCase();
      const at = lower.indexOf(query.toLowerCase());
      if (at >= 0) {
        name.append(place.name.slice(0, at));
        name.append(el("b", "", place.name.slice(at, at + query.length)));
        name.append(place.name.slice(at + query.length));
      } else {
        name.textContent = place.name;
      }
      text.append(name, el("span", "a", place.address || ""));
      item.append(text);
      item.addEventListener("mousedown", (event) => {
        event.preventDefault();
        close();
        pick(place);
      });
      item.addEventListener("mouseenter", () => setActive(i));
      list.append(item);
    });
    li.append(list);
    // In the panel's own list, not over it: brought into view.
    // The field itself stays in sight (a phone's keyboard leaves little room for both).
    if (OWN) for (const it of [list, input]) it.scrollIntoView({ block: "nearest" });
    drawPins();
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const query = input.value.trim();
    if (query.length < SEARCH_MIN_CHARS) return close();
    timer = setTimeout(async () => {
      try {
        const center = mapReady ? map.getCenter() : null;
        const near = center ? { near: { lat: center.lat, lon: center.lng } } : {};
        let data = null;
        if (placesAction) {
          try {
            data = await planner("places", { query, ...near });
          } catch (failure) {
            // A planner from before `places`: suggestions from now on.
            if (!/Expected an action/.test(failure.message)) throw failure;
            placesAction = false;
          }
        }
        data ||= await planner("search", { query, session, ...near });
        // Nothing from the quick lookup: Search Box's suggestions reach
        // further (a named place far from the map: Chris, 11/10).
        if (!data?.places?.length && placesAction) data = await planner("search", { query, session, ...near });
        if (input.value.trim() !== query) return;
        results = data.places || [];
        active = 0;
        show(query);
      } catch (failure) {
        toast(failure.message, true);
      }
    }, SEARCH_DELAY_MS);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      close();
      input.value = original;
      input.blur();
      return;
    }
    if (!list || !results.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive((active + (event.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const place = results[active];
      close();
      pick(place);
    }
  });
  input.addEventListener("focus", () => input.select());
  input.addEventListener("blur", () => {
    if (stay) return;
    setTimeout(() => {
      if (document.activeElement === input) return;
      // Choosing stop or waypoint for a new row keeps the row open.
      if (document.activeElement?.closest?.(".kind") && li.contains(document.activeElement)) return;
      close();
      if (input.value !== original) input.value = original;
      onLeave?.();
      rowsAfterTyping();
    }, 120);
  });
  return close;
}

/// Version 1's road on the map (null hides it).
function showGhost(geometry) {
  if (!mapReady || !map.getSource("ghost")) return;
  map.getSource("ghost").setData(geometry?.length >= 2 ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: geometry } } : emptyLine());
}

/// The meeting place finder's results as numbered pins (the search pins'
/// look), brought into view. → { clear, setActive(i) }.
function spotPins(spots, onPick, onHover) {
  const markers = [];
  if (!map || !mapReady) return { clear() {}, setActive() {} };
  spots.forEach((spot, i) => {
    const node = el("button", "search-pin", String(i + 1));
    node.type = "button";
    node.tabIndex = -1;
    node.setAttribute("aria-label", `${i + 1}: ${spot.name}`);
    node.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onPick(spot, i);
    });
    node.addEventListener("mouseenter", () => onHover?.(i));
    markers.push(new maplibregl.Marker({ element: node, anchor: "center" }).setLngLat([spot.lon, spot.lat]).addTo(map));
  });
  if (spots.length) {
    const bounds = spots.reduce((b, s) => b.extend([s.lon, s.lat]), new maplibregl.LngLatBounds([spots[0].lon, spots[0].lat], [spots[0].lon, spots[0].lat]));
    const pad = fitPadding();
    fitTo(map, bounds, { top: pad.top + 50, bottom: pad.bottom + 40, left: pad.left + 30, right: pad.right + 30 }, { maxZoom: 15, duration: 500 });
  }
  return {
    clear: () => { for (const m of markers) m.remove(); markers.length = 0; },
    setActive: (n) => markers.forEach((m, i) => m.getElement().classList.toggle("on", i === n)),
  };
}

// drag to reorder the stops and waypoints (and the arrow keys on the handle)
let dragFrom = null;
function makeDraggable(li, grip, index) {
  grip.addEventListener("pointerdown", () => (li.draggable = true));
  li.addEventListener("dragstart", (event) => {
    dragFrom = index;
    li.classList.add("dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(index));
    gapPlus?.sync();
  });
  li.addEventListener("dragend", () => {
    dragFrom = null;
    gapPlus?.sync();
    li.draggable = false;
    li.classList.remove("dragging");
    document.querySelectorAll(".drop-before").forEach((n) => n.classList.remove("drop-before"));
  });
  acceptDrops(li, index);
  grip.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const to = Math.max(0, Math.min(index + (event.key === "ArrowUp" ? -1 : 1), plan.waypoints.length - 1));
    if (to === index) return;
    move(index, to);
    focusAfterRender = `[data-role="waypoint"][data-index="${to}"] .grip`;
    renderRows();
  });
}

/// A row a dragged stop or waypoint can be dropped on, landing before it
/// (the add row, the destination and Back to the start: after the last one).
function acceptDrops(li, slot) {
  li.addEventListener("dragover", (event) => {
    if (dragFrom === null) return;
    event.preventDefault();
    document.querySelectorAll(".drop-before").forEach((n) => n.classList.remove("drop-before"));
    li.classList.add("drop-before");
  });
  li.addEventListener("drop", (event) => {
    event.preventDefault();
    const from = dragFrom;
    dragFrom = null;
    if (from === null) return;
    const to = typeof slot === "function" ? slot() : slot;
    move(from, to > from ? to - 1 : to);
  });
}

/// Moves a stop or waypoint to another place between the ends.
function move(from, to) {
  const count = plan.waypoints.length;
  if (from < 0 || from >= count || to < 0 || to >= count || from === to) return;
  edit(() => {
    const [item] = plan.waypoints.splice(from, 1);
    plan.waypoints.splice(to, 0, item);
  });
}

// ── bringing a route in ──────────────────────────────────────────────

async function importLink(text) {
  const link = linkKind(text);
  if (!link || link.kind === "unknown") return toast("That link isn't one Carve can read. Try a Google Maps, Ride with GPS or Carve link.", true);
  busy(true, "Bringing it in…");
  try {
    if (link.kind === "rwgps") {
      // The track goes to the planner next: have the pass before asking.
      if (!session) await fetchPass();
      const response = await fetch(`${FUNCTIONS}/ride-with-gps`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
        body: JSON.stringify(link.ref),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 403) throw new Failure("That route is private. In Ride with GPS, export it as a GPX file and open that here.");
      if (!response.ok) throw new Failure(data.error === "Not found." ? "Ride with GPS couldn't find that route." : data.error || "Ride with GPS didn't answer. Try again.");
      const found = data.route;
      await importTrack({
        name: found.name,
        track: found.track_points.map((p) => [p.x, p.y]),
        places: (found.points_of_interest || []).map((p) => ({ lat: p.lat, lon: p.lng, name: p.name })),
      }, "Ride with GPS");
    } else if (link.kind === "google") {
      const near = mapReady ? map.getCenter() : null;
      const route = await planner("link", { url: link.url, ...(near ? { here: { lat: near.lat, lon: near.lng } } : {}) });
      loadStops(route, "Google Maps");
    } else if (link.kind === "carve") {
      await importCarve(link.token);
    }
    $("link-in").value = "";
    syncImportButton();
  } catch (failure) {
    toast(failure.message, true);
  } finally {
    busy(false);
  }
}

async function importTrack(track, source) {
  const epoch = planEpoch;
  const { route } = await planner("import", { track: track.track, places: track.places, name: track.name });
  if (epoch !== planEpoch) return;
  remember();
  settle();
  plan = {
    ...blankPlan(),
    name: route.name || track.name || "",
    start: spotFrom(route.start),
    end: route.trip === "roundTrip" ? null : spotFrom(route.end),
    waypoints: route.waypoints.map((w) => ({ ...spotFrom(w), type: w.type === "stop" ? "stop" : "marker" })),
    trip: route.trip === "roundTrip" ? "roundTrip" : "oneWay",
    style: route.style || "shortest",
    path: route.path,
    roads: route.roads || [],
    frozen: true,
    imported: { source, matched: route.matched !== false, turns: route.path.instructions.length },
  };
  // A place the track's maker named at an end names it ("BJ's Restaurants",
  // not the street it's on), as the importer's stops are named (the user,
  // 2026-10-29); the same 200 m as the importer's end reach.
  for (const spot of [plan.start, plan.end]) {
    const place = spot && (track.places || []).find((p) => p.name && meters(p, spot) <= 200);
    if (place) spot.label = clip(place.name, MOST_LABEL_CHARACTERS);
  }
  nameWaypointsByRoad();
  changed();
  fitOnRoute = !fitRoute();
}

function loadStops(route, source) {
  remember();
  settle();
  plan = {
    ...blankPlan(),
    name: route.name || "",
    start: spotFrom(route.start),
    end: route.trip === "roundTrip" ? null : spotFrom(route.end),
    waypoints: (route.waypoints || []).map((w) => ({ ...spotFrom(w), type: w.type === "stop" ? "stop" : "marker" })),
    trip: route.trip === "roundTrip" ? "roundTrip" : "oneWay",
    style: route.style || "balanced",
  };
  toast(`Brought in from ${source}.`);
  changed({ reroute: true });
  fitRoute();
  fitOnRoute = true; // and again when its road comes
}

// A point's own id kept when it has one (a saved route's stops and
// waypoints: their marker notes', stop timers' and pre-drive times' key, and
// the server's "stops changed" check, QA 11/30); a new point a new one.
const keptId = (id) => (typeof id === "string" && /^[0-9A-Za-z-]{1,64}$/.test(id) ? id : null);
const spotFrom = (p) => (p ? { id: keptId(p.id) || newUUID(() => crypto.randomUUID()), lat: p.lat ?? p.latitude, lon: p.lon ?? p.longitude, label: clip(p.name ?? p.label, MOST_LABEL_CHARACTERS) } : null);

/// Someone's Carve link: its current version, as a copy to plan from.
async function importCarve(token) {
  const epoch = planEpoch;
  const rows = await rest("/rest/v1/rpc/redeem_share_token", { method: "POST", body: { share_token: token } });
  if (epoch !== planEpoch) return;
  const payload = rows?.[0]?.payload;
  if (!payload) {
    // A club drive's route that's closed to them, as editShared.
    const day = await rpc("route_drive", { p_share_token: token }).catch((failure) => { throw [401, 403].includes(failure?.status) ? failure : new Failure("Couldn't open that route. Try again."); });
    if (epoch !== planEpoch) return;
    throw new Failure({ hidden: "That route is hidden.", locked: "Route unlocks soon.", organizers_only: "The organizers will share the route.",
      members_only: `Join ${day?.club_name || "the club"} to see the route.` }[day?.access?.state] || "That Carve link couldn't be found.");
  }
  loadPayload(payload, "a Carve link");
}

/// What the planner doesn't make but a route of yours it edits had: its
/// photo, its maker and the name Carve gave it, if it did (its note and leave time are the planner's own now).
function keptFrom(payload) {
  return {
    ...(payload.photo ? { photo: payload.photo } : {}),
    ...(payload.author ? { author: payload.author } : {}),
    ...(typeof payload.autoName === "string" && payload.autoName ? { autoName: payload.autoName } : {}),
    // A time the app set (a 1.7 plan), carried as it was: the planner never
    // writes its own (private) time to the route.
    ...(Number.isFinite(payload.leaveAt) ? { leaveAt: payload.leaveAt } : {}),
  };
}

const endLabel = (name) => (typeof name === "string" ? name : "");

/// A Carve route, as the app saves it, as a plan.
function planFromPayload(payload, source) {
  const all = payload.allWaypoints?.length > (payload.waypoints?.length || 0) ? payload.allWaypoints : payload.waypoints || [];
  return {
    ...blankPlan(),
    name: payload.name || "",
    // Its ends' names as it was saved with them (route-wire.js startName).
    start: spotFrom({ ...payload.start, label: endLabel(payload.startName) }),
    end: payload.tripType === "roundtrip" ? null : spotFrom({ ...payload.end, label: endLabel(payload.endName) }),
    waypoints: all.map((w) => ({
      ...spotFrom({ ...w.location, id: w.id, label: typeof w.label === "string" ? w.label : "" }),
      type: w.type === "stop" ? "stop" : "marker",
      // A stay is a whole number of minutes, whatever the link's route says.
      ...(Number.isInteger(w.stayMinutes) && w.stayMinutes > 0 && w.stayMinutes <= 1440 ? { stayMinutes: w.stayMinutes } : {}),
    })),
    trip: payload.tripType === "roundtrip" ? (payload.returnsSameWay ? "outAndBack" : "roundTrip") : "oneWay",
    style: payload.balancesRoads ? "balanced" : payload.routingPreference || "scenic",
    avoids: AVOIDS.filter((a) => Array.isArray(payload.avoids) && payload.avoids.includes(a)),
    // When its maker's leaving: Apple's seconds since 2001 to ms; a time
    // already gone by is Leave Now again. (Its note isn't read: gone, 11/30.)
    leaveAt: Number.isFinite(payload.leaveAt) && upcoming((payload.leaveAt + APPLE_EPOCH_SECONDS) * 1000) ? (payload.leaveAt + APPLE_EPOCH_SECONDS) * 1000 : null,
    path: payload.pathGeometry?.length ? {
      geometry: payload.pathGeometry.map((c) => [c.longitude, c.latitude]),
      instructions: payload.turnInstructions || [],
      distanceMeters: payload.pathDistanceMeters || 0,
      durationSeconds: payload.pathDurationSeconds || 0,
      // Whose line it is as saved, till an edit re-routes it (route-wire.js).
      savedAs: payload.id || null,
    } : null,
    frozen: !!payload.pathGeometry?.length,
    imported: { source, matched: true, turns: payload.turnInstructions?.length || 0 },
  };
}

/// A Carve route, as the app saves it, onto the planner.
function loadPayload(payload, source) {
  settle();
  remember();
  plan = planFromPayload(payload, source);
  // Its climb, measured when it was saved: the same road.
  if (OWN && plan.path) plan.elevationProfile = payload.elevationProfile || null;
  changed({ reroute: !plan.path });
  fitOnRoute = !(fitRoute() && plan.path);
}

/// Edit from a route's page (/plan/?edit=<token>): the owner's route, to
/// change and save in place; anyone else's, a copy to make their own.
async function editShared(token) {
  if (!/^[A-Za-z0-9]{10}$/.test(token)) return;
  busy(true, "Opening your route…");
  try {
    const rows = await rest("/rest/v1/rpc/redeem_share_token", { method: "POST", body: { share_token: token } });
    const row = rows?.[0];
    if (!row) {
      // A club drive's route that's closed to them: the drive's page, as editOwn.
      const day = await rpc("route_drive", { p_share_token: token }).catch((failure) => { throw [401, 403].includes(failure?.status) ? failure : new Failure("Couldn't open that route. Try again."); });
      if (day?.access && day.access.state !== "open") return location.replace(`/${encodeURIComponent(token)}`);
      throw new Failure("That route couldn't be found.");
    }
    // The share keeps its owner private: the routes table answers its owner.
    const owned = session ? await rest(`/rest/v1/routes?id=eq.${encodeURIComponent(String(row.id).toLowerCase())}&select=owner_id`).catch(() => null) : null;
    const mine = !!owned?.[0] && String(owned[0].owner_id).toLowerCase() === String(session.user.id).toLowerCase();
    // Someone else's route opened to edit is a new route of theirs (Plan Started); their own isn't.
    openingSaved = true;
    try { await importCarve(token); } finally { openingSaved = false; }
    if (!mine) countPlanStart();
    if (mine) {
      const payload = row.payload || {};
      plan.id = String(payload.id || row.id).toUpperCase();
      plan.token = token;
      plan.createdAt = payload.createdAt || null;
      plan.ownerId = session.user.id;
      plan.imported = null;
      plan.kept = keptFrom(payload);
      changed();
      driveBaseline = driveKey() || null;
      await loadMarkerNotes(token);
    } else {
      toast("That's someone else's route. Saving makes a copy of your own.");
    }
  } catch (failure) {
    toast(failure.message, true);
  } finally {
    busy(false);
  }
}

/// From My Drives (/plan/?route=<id>): one of the account's own routes,
/// made in the app or here, to change and save back (the user, 2026-11-01).
async function editOwn(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  busy(true, "Opening your route…");
  try {
    const rows = await rest(`/rest/v1/routes?id=eq.${id.toLowerCase()}&deleted_at=is.null&select=id,payload,origin_route_id,copied_from,shares(token,revoked_at)`);
    const row = rows?.[0];
    if (!row?.payload) throw new Failure("That route couldn't be found.");
    const payload = row.payload;
    // Kept from a club drive whose route is closed to them now: the drive's
    // page, as its card in Saved goes to, and nothing drawn here.
    const follows = payload.followsShareToken;
    const [day, hidden] = await Promise.all([
      follows ? rpc("route_drive", { p_share_token: follows }) : null,
      follows || row.origin_route_id || row.copied_from ? rpc("routes_hidden", { p_ids: [row.id] }) : null,
    ]).catch((failure) => { throw [401, 403].includes(failure?.status) ? failure : new Failure("Couldn't open that route. Try again."); });
    if (day?.access && day.access.state !== "open") return location.replace(`/${encodeURIComponent(follows)}`);
    // …or a copy that isn't on the drive's own link, which has no page to go to.
    if (hidden?.length) throw new Failure("That route is hidden.");
    openingSaved = true;
    try { loadPayload(payload, "Saved"); } finally { openingSaved = false; }
    // Its link stays its link; a route never shared gets one when it's saved.
    const share = (row.shares || []).find((s) => s.token && !s.revoked_at);
    plan.id = String(payload.id || row.id).toUpperCase();
    plan.token = share?.token || newShareToken((n) => crypto.getRandomValues(new Uint8Array(n)));
    plan.createdAt = payload.createdAt || null;
    plan.ownerId = session.user.id;
    plan.imported = null;
    plan.kept = keptFrom(payload);
    changed();
    driveBaseline = driveKey() || null;
    if (share?.token) await loadMarkerNotes(share.token);
  } catch (failure) {
    toast(failure.message, true);
  } finally {
    busy(false);
  }
}

/// A GPX file by its name or type (a .gpx, or XML a device saved).
const isGpxFile = (file) => /\.(gpx|xml)$/i.test(file?.name || "") || /gpx|xml/i.test(file?.type || "");

async function importFile(file) {
  if (!file) return;
  if (file.size > 50 * 1024 * 1024) return toast("That file is too big to be a drive.", true);
  busy(true, "Bringing it in…");
  try {
    const doc = new DOMParser().parseFromString(await file.text(), "application/xml");
    let track;
    try {
      track = readGPX(doc);
    } catch (error) {
      throw new Failure(error.message === "no-track" ? "That GPX file has no route or track in it." : "That file isn't a GPX file Carve can read.");
    }
    await importTrack(track, "a GPX file");
  } catch (failure) {
    toast(failure.message, true);
  } finally {
    busy(false);
  }
}

// ── saving ───────────────────────────────────────────────────────────

async function save() {
  if (libraryRefused || (!plan.path && !routable())) return;
  if (NEWDRIVE) return continueNewDrive();
  // One of Carve's drives, whole and untouched: never a copy (the user,
  // 2026-10-29). The web can't put a catalog road in Saved, so the planner
  // stays as it is and says how to make it your own (Product, 11/11).
  // Changed at all, it's the planner's own route.
  if (plan.fromRoad && plan.fromRoad.shape === roadShape()) {
    toast("Change the route to save your own copy, or plan it for a club.", true);
    return;
  }
  if (!plan.path && !(await lineReady())) return;
  readyToSave();
  if (!session || !(await accessToken())) {
    store.set(DRAFT_KEY, { plan, saved, draftId, changed: ownChanged(), resume: true });
    openAccount();
    return;
  }
  // No profile yet: one made, no question asked (ensureProfile); the
  // name form only if that couldn't be done.
  if (!(await ensureProfile())) {
    openAccount(nameStep());
    return;
  }
  $("save").disabled = true;
  busy(true, "Saving…");
  try {
    const first = await writeOwnRoute();
    await syncMarkerNotes(plan.id);
    saved = true;
    driveBaseline = driveKey();
    plan.notesBase = { ...notesSent.notes };
    store.remove(PENDING_SAVE_KEY);
    // A route now, in Saved: its draft goes.
    routeDrafts?.saved();
    saveDraft();
    showSaved();
    askForecast();
    // The planner's goal for the site's counting (carve-site.js), with the visit's campaign.
    window.carveTrack?.("Route Saved", { kind: first ? "new" : "update" });
    enrich();
    if (LIBRARY) await addToLibrary();
  } catch (failure) {
    toast(saveFailureText(failure), true, { stay: true });
  } finally {
    busy(false);
    $("save").disabled = false;
  }
}

/// The plan as a route of your own, with its link. → true when it's a new one.
async function writeOwnRoute() {
  const first = !plan.id || plan.ownerId !== session.user.id;
  if (first) {
    plan.id = newUUID(() => crypto.randomUUID());
    plan.token = newShareToken((n) => crypto.getRandomValues(new Uint8Array(n)));
    plan.createdAt = appleDate();
    plan.ownerId = session.user.id;
  }
  await writeRoute();
  await rest("/rest/v1/shares", {
    method: "POST",
    body: [{ token: plan.token, route_id: plan.id.toLowerCase() }],
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  });
  return first;
}

/// A name exactly as the route keeps it (route-wire.js; cut at a space, that
/// goes too): autoName has to match it.
const savedName = (name) => clip(clip(name, MOST_NAME_CHARACTERS), MOST_NAME_CHARACTERS);

// ── New Drive's Plan a New Route (NEWDRIVE) ──
let newDriveSaving = false;
let newDriveDay = null; // this route's day in the draft: its date and leave time
const signInForNewDrive = (saving) => openAccount("choose", { saving, title: "Sign in to plan your drive" });

/// The draft as it is on Carve now. → { club: false } when they don't
/// organize its club, { drive: null } when the draft has gone, else its
/// drive, this route's day (from 0) and how many it has.
async function readNewDrive() {
  const [clubs, got] = await Promise.all([rpc("orgs_mine", {}), rpc("draft_get", { p_id: NEWDRIVE.draft })]);
  const club = (clubs || []).some((o) => String(o.id).toLowerCase() === NEWDRIVE.org && o.role !== "member");
  const drive = got && String(got.org_id).toLowerCase() === NEWDRIVE.org ? driveInDraft(got.plan) : null;
  const count = drive?.days.length || 1;
  return { club, drive, day: Math.min(NEWDRIVE.day, count) - 1, count };
}

/// Opened: signed out, the sign-in; not theirs or gone, back to New Drive,
/// which says so. No answer keeps the planner: Continue asks again.
async function openNewDrive() {
  if (!session || !(await accessToken())) return signInForNewDrive(false);
  const at = await readNewDrive().catch(() => null);
  if (at && !(at.club && at.drive)) return leaveNewDrive(newDriveBack());
  newDriveDay = at?.drive?.days[at.day] || null;
}

/// Continue (ND-3): the route named after its drive, saved, and on its day.
async function continueNewDrive() {
  if (newDriveSaving || (!plan.path && !(await lineReady())) || newDriveLeft) return;
  newDriveSaving = true;
  $("save").disabled = true;
  busy(true, "Saving…");
  try {
    if (!session || !(await accessToken())) {
      store.set(DRAFT_KEY, { plan, saved: false, draftId: null });
      return signInForNewDrive(true);
    }
    if (!(await ensureProfile())) return openAccount(nameStep());
    const at = await readNewDrive();
    if (!at.club) return toast("This club isn't one you organize.", true, { stay: true });
    // Its climb goes with it, as a club day's does (driveDone).
    if (!plan.elevationProfile) {
      try {
        plan.profile ||= await planner("profile", { path: plan.path.geometry });
        plan.elevationProfile = plan.profile?.elevationProfile || null;
      } catch {
        // Saved without it.
      }
    }
    readyToSave();
    // No naming step: Carve's name, kept in step with the drive's at each of
    // its saves (app-new-drive-routes.js nameRoutes). A draft deleted since
    // doesn't lose the route: New Drive opens with it, not named yet.
    const name = savedName(routeNameFor(at.drive?.name, at.day, at.count));
    Object.assign(plan, { name, nameMade: false, madeName: null, kept: { ...plan.kept, autoName: name } });
    await writeOwnRoute();
    if (!(await syncMarkerNotes(plan.id))) return;
    leaveNewDrive(`${newDriveBack()}&route=${plan.id.toLowerCase()}&day=${at.day + 1}`);
  } catch (failure) {
    toast(saveFailureText(failure), true, { stay: true });
  } finally {
    newDriveSaving = false;
    // Said until the page goes, once it's going.
    if (!newDriveLeft) {
      busy(false);
      $("save").disabled = !plan.path;
      saveDraft();
    }
  }
}

/// ‹: asked first when there's a route to lose (the app's words), then the
/// draft as it was, no route saved.
function askLeaveNewDrive() {
  if (newDriveSaving) return;
  if (!plan.start && !plan.end && !plan.waypoints.length) return backToNewDrive();
  askExit();
}
function backToNewDrive() {
  let from = null;
  try { from = new URL(document.referrer); } catch {}
  leaveNewDrive(from?.origin === location.origin && from.pathname === "/club/new/" && window.history.length > 1 ? null : newDriveBack());
}
/// `to`, in this page's place (the browser's Back then never lands on an empty
/// planner), or the page before (null).
function leaveNewDrive(to) {
  newDriveLeft = true;
  clearTimeout(draftTimer);
  store.remove(DRAFT_KEY);
  if (to) location.replace(to);
  else window.history.back();
}

/// Library mode's panel (QA, 11/27): it says it's adding to the club's
/// routes, and only the club's organizers may: anyone else is told so on
/// arrival, before any work, with nothing to import or save.
let libraryRefused = false;
async function startLibrary() {
  const title = (words) => { $("intro").querySelector("h1").textContent = words; $("p-title").textContent = words; };
  title("Add a route to the club's routes");
  let club = null;
  if (session && (await accessToken())) {
    try {
      const mine = await rest("/rest/v1/rpc/clubs_mine", { method: "POST", body: {} });
      club = (Array.isArray(mine) ? mine : []).find((c) => String(c.id).toLowerCase() === LIBRARY) || null;
    } catch {
      club = null;
    }
    if (!club || club.role !== "organizer") {
      libraryRefused = true;
      title("Only the club's organizers can add routes");
      $("mode-note").textContent = club
        ? `Ask one of ${club.region_name || club.name}'s organizers to add it.`
        : "Ask one of the club's organizers to add it.";
      for (const id of ["tab-plan", "tab-import"]) $(id).hidden = true;
      document.documentElement.classList.add("library-refused");
      $("save").disabled = true;
      return;
    }
    title(`Add a route to ${club.region_name || club.name}'s routes`);
  }
  if (!plan.path && !saved) setStartMode("import");
  $("mode-note").textContent = "Paste a Google Maps or Ride with GPS link, or open a GPX file. Saved, it's added to the club's routes.";
}

/// A library route saved: into the club's routes, then back to the club (its
/// Routes). Refused (not an organizer any more, say): said, and it stays saved.
async function addToLibrary() {
  try {
    await rest("/rest/v1/rpc/club_route_add", { method: "POST", body: { p_org_id: LIBRARY, p_route_id: plan.id.toLowerCase() } });
    store.remove(DRAFT_KEY);
    // Back to the club's Routes, at the route just added.
    location.href = `/club/?org=${encodeURIComponent(LIBRARY)}#library-${plan.id.toLowerCase()}`;
  } catch (failure) {
    const why = failure?.data?.message === "not_organizer" ? "only the club's organizers can add routes." : failure.message;
    toast(`Saved to your routes, but not added to the club's: ${why}`, true);
  }
}

/// Before a save: the route's name, and an end as a saved route has one
/// (save, and a drive day's Done).
function readyToSave() {
  // A club drive's day has no Name field. Its route is named as /plan/ names
  // one, start → end ("From X" for a loop), and the name follows the route
  // (Product's E6-8, Chris's E2E 11/30); an import's own name, and any name
  // given by hand, stay. An old day-named one ("<drive>" or "<drive> · Day
  // N", never named by hand) takes the start → end name now. As in the apps,
  // a start → end name isn't the drive's to change later (no autoName).
  if (DRIVE && driveDay) {
    // Named after the drive by Carve (planned in New Drive): still is.
    if (plan.name && plan.kept?.autoName === plan.name && driveDay.isDayName(plan.name)) {
      plan.name = savedName(driveDay.routeName());
      plan.kept = { ...plan.kept, autoName: plan.name };
    } else if (!plan.name || driveDay.isDayName(plan.name) || (plan.nameMade && plan.name === plan.madeName)) {
      plan.name = plan.madeName = suggestedName();
      plan.nameMade = true;
    }
  }
  // A name the planner made follows the route ("From El Granada" moved to
  // Belmont is "From Belmont"); one they typed is theirs.
  const typed = clip($("route-name").value, MOST_NAME_CHARACTERS);
  // The field holds the made name until someone changes it.
  const madeHere = !DRIVE && (!typed || (plan.nameMade && typed === plan.madeName));
  if (!DRIVE) {
    plan.name = madeHere ? suggestedName() : typed;
    plan.nameMade = madeHere;
    plan.madeName = madeHere ? plan.name : null;
  }
  // A saved route has an end: with none chosen, the last stop or waypoint,
  // where the road already ends, becomes it.
  if (openEnded()) {
    const { type, stayMinutes, road, ...last } = plan.waypoints[plan.waypoints.length - 1];
    edit(() => {
      plan.waypoints.pop();
      plan.end = last;
    }, { geometry: false });
    if (madeHere || (DRIVE && plan.nameMade)) plan.name = plan.madeName = suggestedName();
  }
}

/// A group drive's leg, saved as the organizer's own route (never one of
/// Carve's drives: a copy is theirs). Another organizer's route on the
/// drive is edited in place through drive_route_update (0071): its id and
/// link stay, so version 2 is behind the link the drivers have. A
/// stranger's route on it (not_organizer) becomes your own copy.
/// → { route_id, share_token, plan }
async function saveGroupRoute(source) {
  const theirs = source.driveRoute && (!source.id || source.ownerId !== session.user.id) ? source.driveRoute : null;
  if (theirs) {
    try {
      return await updateDriveRoute(source, theirs);
    } catch (failure) {
      if (failure.data?.message !== "not_organizer") throw failure;
    }
  }
  const leg = JSON.parse(JSON.stringify(source));
  delete leg.fromRoad;
  delete leg.driveRoute;
  if (!leg.id || leg.ownerId !== session.user.id) {
    leg.id = newUUID(() => crypto.randomUUID());
    leg.token = newShareToken((n) => crypto.getRandomValues(new Uint8Array(n)));
    leg.createdAt = appleDate();
    leg.ownerId = session.user.id;
  }
  // A saved route has an end: the last stop, or where the road ends.
  endLeg(leg);
  const payload = routePayload(leg);
  await rest("/rest/v1/routes", {
    method: "POST",
    body: [routeRow(leg, session.user.id, payload)],
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  });
  await rest("/rest/v1/shares", {
    method: "POST",
    body: [{ token: leg.token, route_id: leg.id.toLowerCase() }],
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  });
  return { route_id: leg.id.toLowerCase(), share_token: leg.token, plan: leg };
}

/// Your routes for a club day (day-pick.js): this organizer's saved routes with a road, which of them are on a
/// live drive's day in the clubs they organize already (those are copied when picked, as the drive page did), and
/// the live links of the newest (their pictures).
async function loadYourRoutes() {
  const me = String(session?.user?.id || "").toLowerCase();
  if (!me) throw new Error("Sign in to see your routes.");
  const [all, orgs, on, { closedOf }] = await Promise.all([
    rest(`/rest/v1/routes?select=id,name,distance_meters,duration_seconds,updated_at,origin_route_id,copied_from,follows:payload->>followsShareToken&owner_id=eq.${encodeURIComponent(me)}&deleted_at=is.null&order=updated_at.desc&limit=500`),
    rpc("orgs_mine").then((x) => (x || []).filter((o) => o.role !== "member")).catch(() => []),
    rpc("routes_drives").catch(() => null),
    import("/assets/app-saved-in.js?v=8e88cda14b"),
  ]);
  // Not another club's that's closed to them, or may be (Carve didn't say).
  const closed = await closedOf(all, on), routes = (all || []).filter((r) => !closed.has(r.id));
  if (!routes.length && [...closed.values()].some((x) => !x.words)) throw new Error("Couldn't get your routes. Try again.");
  const onDrives = new Set();
  const drives = (await Promise.all(orgs.map((o) => rpc("org_drives", { p_org_id: o.id }).catch(() => [])))).flat().filter(Boolean)
    .filter((d) => d.status !== "cancelled" && (d.days || []).some((x) => x.routed));
  for (const list of await Promise.all(drives.map((d) => rpc("drive_routes", { p_drive_id: d.id }).catch(() => [])))) {
    for (const r of list || []) onDrives.add(String(r.route_id).toLowerCase());
  }
  const links = new Map();
  const newest = routes.filter((r) => Number(r.distance_meters) > 0).slice(0, 60).map((r) => String(r.id).toLowerCase());
  if (newest.length) {
    const shares = await rest(`/rest/v1/shares?select=token,route_id&revoked_at=is.null&route_id=in.(${newest.join(",")})`).catch(() => []);
    for (const x of shares || []) links.set(String(x.route_id).toLowerCase(), x.token);
  }
  return { routes, onDrives, links };
}

/// A route picked from Your routes, on the map (Club-Drive-Drafts-Web §2; the apps' Picked route): theirs and on
/// no other drive, the route itself (Save links the day to it, its link kept); else a copy, theirs at Save (its
/// marker notes come across with it). Choose another: the day as it opened.
async function pickDayRoute(row, why, link) {
  const got = await rest(`/rest/v1/routes?select=payload&id=eq.${encodeURIComponent(String(row.id).toLowerCase())}`);
  const payload = got?.[0]?.payload;
  if (!payload?.pathGeometry?.length) throw new Error("That route has no road to drive yet. Open it in the planner first.");
  const base = { ...planFromPayload(payload, "your drive"), kept: keptFrom(payload), elevationProfile: payload.elevationProfile || null, leaveAt: plan.leaveAt };
  // A copy is the club's: its maker's leave time stays theirs.
  if (why) delete base.kept.leaveAt;
  const next = why
    ? { ...base, id: null, token: null, ownerId: null, createdAt: null }
    : { ...base, id: String(row.id).toUpperCase(), token: link || newShareToken((n) => crypto.getRandomValues(new Uint8Array(n))), ownerId: session.user.id, createdAt: payload.createdAt ?? null };
  dayPicked = why || "";
  loadDayPlanNow(next);
  // Save always saves a pick (the day has no route yet).
  driveBaseline = null;
  if (link) loadMarkerNotes(link);
  dayPick.picked(why, () => {
    dayPicked = null;
    loadDayPlanNow(JSON.parse(JSON.stringify(dayBlank)));
  });
  render();
}

/// A leg's end, as a saved route needs one: the last stop, or where the
/// road ends (in place).
function endLeg(leg) {
  const loops = leg.trip === "roundTrip" || leg.trip === "outAndBack";
  if (!loops && !leg.end) {
    const last = leg.waypoints.length ? leg.waypoints.pop() : null;
    const [lon, lat] = leg.path.geometry[leg.path.geometry.length - 1];
    leg.end = last ? { lat: last.lat, lon: last.lon, label: last.label } : { lat, lon, label: "" };
  }
  return leg;
}

/// Another organizer's route on this drive, rewritten as this leg: the
/// owner, id and links are the server's to keep.
async function updateDriveRoute(source, theirs) {
  const leg = endLeg(JSON.parse(JSON.stringify(source)));
  delete leg.fromRoad;
  leg.id = theirs.id.toUpperCase();
  leg.token = theirs.token;
  const payload = routePayload(leg);
  const kept = await rpc("drive_route_update", { p_route_id: theirs.id.toLowerCase(), p_row: routeRow(leg, session.user.id, payload) });
  leg.token = kept?.share_tokens?.[0] || theirs.token;
  leg.ownerId = kept?.owner_id || null;
  return { route_id: theirs.id.toLowerCase(), share_token: leg.token, plan: leg };
}

/// An edge function, as the signed-in organizer. A failure carries the
/// answer (`data`) for its code.
async function callFunction(name, body) {
  const token = await accessToken();
  // The club functions are the backend's own, even on a local preview.
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token || SUPABASE_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Failure("Couldn't reach Carve. Check the connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = new Failure(data?.message || data?.error || "Couldn't send. Try again.");
    failure.status = response.status;
    failure.data = data;
    throw failure;
  }
  return data;
}

async function writeRoute() {
  const payload = routePayload(plan);
  await rest("/rest/v1/routes", {
    method: "POST",
    body: [routeRow(plan, session.user.id, payload)],
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  });
}

/// An end's town, for the drive's name (exact-places.js).
const town = (point) => townOf(point);

/// Town to town: "Escondido to Julian", never street to street.
function suggestedName() {
  const from = town(plan.start);
  const to = loops() ? null : town(plan.end);
  if (from && to) return `${from} to ${to}`;
  return from ? `From ${from}` : "My drive";
}

/// After the save: elevation and curves for the card, then the summary
/// the app shows, written by the same `describe` function and saved onto
/// the route so the phone has them too.
async function enrich() {
  // All of this is for the road just saved: an edit since (Edit, then a
  // change) or a new plan drops what arrives for the old one.
  const road = plan.path;
  const same = () => saved && plan.path === road;
  const path = road.geometry;
  try {
    if (!plan.profile) {
      const profiled = await planner("profile", { path });
      if (!same()) return;
      plan.profile = profiled;
    }
    plan.elevationProfile = plan.profile.elevationProfile || null;
    renderSavedFacts();
  } catch {
    // The card reads fine without them.
  }
  if (!same()) return;
  if (plan.blurb) return renderBlurb();
  try {
    const { facts } = await planner("facts", {
      name: plan.name,
      distanceMeters: plan.path.distanceMeters,
      durationSeconds: plan.path.durationSeconds,
      instructions: plan.path.instructions.map((t) => t.text),
      roads: plan.roads.map((r) => r.name),
      waypoints: plan.waypoints.map((w) => ({ type: w.type, ...(w.label ? { name: w.label } : {}) })),
      trip: plan.trip,
      style: plan.style,
      ...(plan.elevationProfile ? { elevationProfile: plan.elevationProfile } : {}),
    });
    // The gateway checks a real sign-in here, never the publishable key.
    const token = await accessToken();
    if (!token) throw new Error("signed out");
    const response = await fetch(`${FUNCTIONS}/describe`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify(facts),
    });
    const data = await response.json().catch(() => ({}));
    if (!same()) return;
    plan.blurb = clip(data.description, 600);
  } catch {
    if (!same()) return;
    plan.blurb = null;
  }
  renderBlurb();
  if (plan.blurb || plan.elevationProfile) {
    try {
      if (!same()) return;
      await writeRoute();
      saveDraft();
    } catch {
      // The route is saved; the extras arrive when the app opens it.
    }
  }
}

// ── the saved card ───────────────────────────────────────────────────

// A route on a club drive shares the drive's link and says so, its page a
// tap away (Chris, 11/30: one link per drive; routes_drives, 0160): the
// drive it's next on, else the latest, as Saved picks.
let onDrive = null;
// The route's own link, on a club drive too (Chris, 12/05); "Part of …" still opens the drive page.
const shareLink = () => `${SITE}/${plan.token}`;

async function driveOfPlan() {
  const id = String(plan.id || "").toLowerCase();
  onDrive = null;
  $("s-part").hidden = true;
  $("link-out").setAttribute("aria-label", "The route's link");
  if (!id || !session) return;
  const list = await rpc("routes_drives", {}).catch(() => null);
  if (!Array.isArray(list) || String(plan.id || "").toLowerCase() !== id) return;
  const { drive, day_date: day } = foldCopies([{ id }], list).drives.get(id)?.[0] || {};
  if (!drive?.token) return;
  onDrive = drive;
  $("s-part").textContent = partOf(drive, undefined, day);
  // The drive's Day 1 route page (the drive page is gone, Chris 12/08).
  const to = await dayLinkOf(drive.token);
  if (to) $("s-part").href = to;
  $("s-part").hidden = false;
}

function showSaved() {
  turns?.close();
  doneFixing();
  $("plan-view").hidden = true;
  $("legend").hidden = true;
  pills?.shown(false);
  layers?.shown(false);
  $("saved-view").hidden = false;
  closeClickMenu();
  closeGap();
  gapPlus?.sync();
  $("s-name").textContent = plan.name;
  const ends = [town(plan.start), loops() ? "back" : town(plan.end)].filter(Boolean).join(" → ");
  const tripWord = { oneWay: "One way", roundTrip: "Round trip", outAndBack: "Out and back" }[plan.trip];
  const stops = stopCount();
  // One way goes without saying on a phone (Chris, 11/16: it wrapped to an orphan "stop").
  const phoneSaved = document.documentElement.classList.contains("phone");
  $("s-sub").textContent = [ends, phoneSaved && plan.trip === "oneWay" ? null : tripWord, stops ? `${stops} stop${stops === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ");
  onDrive = null;
  $("link-out").value = shareLink().replace("https://", "");
  driveOfPlan().catch(() => {});
  // A phone (the mock's screen 4): Carve on this phone (open.carve.run: the
  // app if it's here, else its store), and the phone's own share sheet.
  const phone = document.documentElement.classList.contains("phone");
  $("s-drive").hidden = !phone || !plan.token;
  if (plan.token) $("s-drive").href = `https://open.carve.run/${encodeURIComponent(plan.token)}?ct=planner`;
  $("share-out").hidden = !phone || !navigator.share;
  drawQR();
  renderSavedFacts();
  renderWhen();
  renderForecast();
  renderBlurb(true);
  renderAlong();
  renderNearby();
}

/// The start, the stops and waypoints, the end, with the map's marks.
function renderAlong() {
  const list = $("along-unit").querySelector(".along-list");
  list.innerHTML = "";
  const labels = markerLabels(plan.waypoints);
  const row = (badge, name) => {
    const li = el("li");
    li.append(badge, el("span", "", name));
    list.append(li);
  };
  if (plan.start) row(placeBadge("start", plan.start, "the start"), plan.start.label || "Start");
  plan.waypoints.forEach((w, i) => row(waypointBadge(w, labels[i]), w.label || (w.type === "stop" ? `Stop ${labels[i]}` : w.road || `Waypoint ${labels[i]}`)));
  if (loops() && plan.start) row(placeBadge("dest", plan.start, "the end"), "Back to the start");
  else if (loops()) row(markBadge("dest"), "Back to the start");
  else if (plan.end) row(placeBadge("dest", plan.end, "the destination"), plan.end.label || "Destination");
  $("along-unit").hidden = list.childElementCount < 2;
}

/// Up to four of Carve's drives within about 250 km of the start
/// (drives/near.json, as a shared route's page lists them).
let nearbyAsk = 0;
async function renderNearby() {
  const ask = ++nearbyAsk;
  const box = $("near-cards");
  box.innerHTML = "";
  $("near-unit").hidden = true;
  if (!plan.start) return;
  try {
    const response = await fetch("/drives/near.json", { cache: "default" });
    if (!response.ok) return;
    const all = await response.json();
    if (ask !== nearbyAsk) return;
    const near = all
      .map((d) => [meters({ lat: d.a, lon: d.o }, plan.start), d])
      .filter(([m]) => m < 250000)
      .sort((x, y) => x[0] - y[0])
      .slice(0, 4);
    for (const [, d] of near) {
      const a = el("a");
      a.href = `/drives/${d.s}/`;
      const img = el("img");
      img.src = d.c;
      img.alt = "";
      img.loading = "lazy";
      const length = miles ? `${d.m} mi` : `${Math.round(d.m * 1.609344)} km`;
      a.append(img, el("span", "n", d.n), el("span", "m", length));
      const li = el("li");
      li.append(a);
      box.append(li);
    }
    $("near-unit").hidden = !near.length;
  } catch {
    // Nothing near, then.
  }
}

function renderSavedFacts() {
  const facts = $("s-facts");
  facts.innerHTML = "";
  $("elev-unit").hidden = true;
  $("curve-unit").hidden = true;
  const p = plan.profile;
  const label = p?.intensity?.title;
  if (label) {
    const chip = el("span", "chip", label);
    chip.style.background = { Leisurely: "#5E9E6E", Sweeping: "#C0860A", Twisty: "#D2591F", Intense: "#9B1C1C" }[label] || "#5D636C";
    facts.append(chip);
  }
  const distance = formatDistance(plan.path.distanceMeters, miles);
  // The figures in Oxanium, their units and words in Figtree (QA, 11/13).
  const add = (fact, rest) => {
    if (facts.childElementCount) facts.append(el("span", "sep"));
    const span = el("span");
    span.append(...figureNodes(fact), rest ? ` ${rest}` : "");
    facts.append(span);
  };
  add(distance.value, distance.unit === "miles" ? "mi" : "km");
  add(formatDuration(plan.path.durationSeconds));
  if (p?.climbMeters) add(heightText(p.climbMeters), "climb");
  // A phone: the same as the planner's totals (Chris, 11/16).
  const cell = (figure, word) => { const d = el("div"); const b = el("b"); b.append(...figureNodes(figure)); d.append(b, el("span", "", word)); return d; };
  const stops = stopCount();
  $("s-figs").replaceChildren(cell(distance.value, distance.unit), cell(figureTime(plan.path.durationSeconds), "drive time"), p?.climbMeters ? cell(heightText(p.climbMeters).replace(/ (ft|m)$/, ""), miles ? "ft climb" : "m climb") : cell(String(stops), stops === 1 ? "stop" : "stops"));
  $("s-figs").hidden = !document.documentElement.classList.contains("phone");
  if (p?.elevationProfile?.metersAboveSea?.length > 1) {
    $("elev-unit").hidden = false;
    $("elev-text").textContent = `↑ ${heightText(p.climbMeters || 0)} · ↓ ${heightText(p.descentMeters || 0)}`;
    drawElevation(p.elevationProfile.metersAboveSea);
  }
  if (p?.curves?.profile?.length) {
    $("curve-unit").hidden = false;
    $("curve-text").textContent = p.curves.summary || label || "";
    $("curve-bar").setAttribute("aria-label", `Curves along the drive: ${p.curves.summary || label || ""}`);
    $("curve-bar").style.background = curveGradient(p.curves.profile);
  }
}

/// A climb or descent (E6-4): "850 ft", from 1,000 "15.4K ft" (rounded down).
const heightText = (m) => (miles ? climbText(m * 3.28084, "ft") : climbText(m, "m"));

function drawElevation(samples) {
  const svg = $("elev");
  const lo = Math.min(...samples);
  const hi = Math.max(...samples);
  const span = Math.max(hi - lo, 1);
  const points = samples.map((v, i) => `${((i / (samples.length - 1)) * 372).toFixed(1)} ${(42 - ((v - lo) / span) * 38).toFixed(1)}`);
  svg.innerHTML = `<path d="M${points.join(" L")} V44 H0Z" fill="#0A84FF" fill-opacity=".16"/><path d="M${points.join(" L")}" fill="none" stroke="#0A84FF" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
}

/// The drive pages' colours: pale blue for gentle through pink for hairpins.
function curveGradient(values) {
  const stops = ["#8FD8FF", "#5B7CFA", "#9B4DEB", "#FF3D8B"];
  const colour = (v) => stops[Math.min(stops.length - 1, Math.floor(Math.max(0, Math.min(0.999, v)) * stops.length))];
  const parts = values.map((v, i) => `${colour(v)} ${((i / Math.max(values.length - 1, 1)) * 100).toFixed(1)}%`);
  return `linear-gradient(90deg, ${parts.join(", ")})`;
}

function renderBlurb(waiting = false) {
  const has = !!plan.blurb;
  $("blurb").hidden = !has;
  $("blurb").textContent = plan.blurb || "";
  $("shimmer").hidden = has || !waiting;
  $("about-state").textContent = has ? "" : waiting ? "Writing…" : "Couldn't write one this time";
  $("about").hidden = !has && !waiting && !plan.path;
  // Nothing written: no section on a phone (Chris, 11/16), not an error line.
  $("about").classList.toggle("none", !has && !waiting);
}

let qrModel = null;
function drawQR() {
  if (!window.qrcode) return;
  qrModel = qrcode(0, "M");
  // The code carries the visit's campaign to the phone that scans it (carve-site.js),
  // so an install that follows can be told from which campaign it came.
  qrModel.addData(window.carveCampaignLink ? window.carveCampaignLink(shareLink()) : shareLink());
  qrModel.make();
  const box = $("qr");
  box.innerHTML = qrModel.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  box.setAttribute("aria-label", `QR code for ${shareLink()}`);
}

function downloadQR() {
  if (!qrModel) return;
  window.carveTrack?.("QR Downloaded");
  const count = qrModel.getModuleCount();
  const scale = 24;
  const margin = 4 * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = count * scale + margin * 2;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111113";
  for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qrModel.isDark(r, c)) ctx.fillRect(margin + c * scale, margin + r * scale, scale, scale);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `${(plan.name || "carve-route").replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-") || "carve-route"}-qr.png`;
  a.click();
}

// ── printing: page 1 the QR sheet, page 2 the turns ──────────────────

const ARROWS = {
  start: '<circle cx="12" cy="12" r="7" fill="#2E9E52"/>',
  left: '<path d="M17 21V12a3 3 0 0 0-3-3H5M9 5L5 9l4 4" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  right: '<path d="M7 21V12a3 3 0 0 1 3-3h9M15 5l4 4-4 4" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  keepleft: '<path d="M15 21v-7L8 6M14 6H8v6" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  keepright: '<path d="M9 21v-7l7-8M10 6h6v6" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  straight: '<path d="M12 21V4M7 9l5-5 5 5" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  uturn: '<path d="M8 21V9a4 4 0 0 1 8 0v8M12 13l4 4 4-4" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  roundabout: '<circle cx="12" cy="10" r="4" fill="none" stroke="#111" stroke-width="2.4"/><path d="M12 21v-7" stroke="#111" stroke-width="2.6" stroke-linecap="round"/>',
  arrive: '<path d="M6 21V4M6 4h11l-2 4 2 4H6" fill="#111" stroke="#111" stroke-width="2.2" stroke-linejoin="round"/>',
  stop: '<circle cx="12" cy="12" r="8" fill="#E4731C"/>',
};
const escapeHTML = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/// "30 min", "2 hr", "1 hr 30": as the stop's timer lists it.
const stayWords = (minutes) => stayDuration(minutes);

function printDirections() {
  window.carveTrack?.("Directions Printed");
  const unitMeters = miles ? 1609.344 : 1000;
  const unit = miles ? "mi" : "km";
  const turns = plan.path.instructions;
  const labels = markerLabels(plan.waypoints);
  const stops = plan.waypoints.map((w, i) => ({ ...w, letter: labels[i] })).filter((w) => w.type === "stop");
  const rows = printRows(turns, stops).map(({ turn: t, n, stop, meters: at }) => {
    const mile = (at / unitMeters).toFixed(1);
    if (stop) return `<tr class="stoprow"><td class="n"></td><td class="ic"><svg viewBox="0 0 24 24">${ARROWS.stop}</svg></td><td>Stop ${stop.letter} · ${escapeHTML(stop.label || `Stop ${stop.letter}`)}${stop.stayMinutes ? ` · stay ${stayWords(Number(stop.stayMinutes))}` : ""}</td><td class="d"></td><td class="m">${mile}</td></tr>`;
    return `<tr><td class="n">${n}</td><td class="ic"><svg viewBox="0 0 24 24">${ARROWS[n === 1 ? "start" : turnKind(t.text)] || ARROWS.straight}</svg></td><td>${escapeHTML(t.text)}</td><td class="d">${t.arrives ? "" : `${(t.distanceMeters / unitMeters).toFixed(1)} ${unit}`}</td><td class="m">${mile}</td></tr>`;
  }).join("");
  const distance = formatDistance(plan.path.distanceMeters, miles);
  const sub = `${distance.value} ${distance.unit} · about ${formatDuration(plan.path.durationSeconds)}${$("s-sub").textContent ? ` · ${escapeHTML($("s-sub").textContent)}` : ""}`;
  const qr = qrModel ? qrModel.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) : "";
  const link = shareLink().replace("https://", "");
  $("printout").innerHTML = `
    <section class="pp">
      <svg class="wm"><use href="#i-wordmark"/></svg>
      <h1>${escapeHTML(plan.name)}</h1>
      <p class="sub">${sub}</p>
      <div class="scanrow"><div class="qrbig">${qr}</div><div><b>Scan with your phone's camera to drive it in Carve</b><span>Turn by turn on the exact roads.</span><span class="url">${link}</span></div></div>
      ${plan.blurb ? `<p style="margin-top:18pt;font-size:12pt;line-height:1.5">${escapeHTML(plan.blurb)}</p>` : ""}
      <p class="foot-note">No Carve yet? It's free on iPhone and Android. The link takes you to the store first.</p>
    </section>
    <section class="pp">
      <svg class="wm"><use href="#i-wordmark"/></svg>
      <h1 style="font-size:22pt">${escapeHTML(plan.name)}: turn by turn</h1>
      <p class="sub">${sub} · ${link}</p>
      <table><thead><tr><th></th><th></th><th>Direction</th><th style="text-align:right">Then</th><th style="text-align:right">${miles ? "Mile" : "Km"}</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="foot-note">Directions are the route as planned in Carve. Watch for road signs and closures.</p>
    </section>`;
  window.print();
}

// ── account dialog ───────────────────────────────────────────────────

let emailForCode = "";
/// Sign-in: to save the drive, or (`saving: false`) to keep planning
/// once a guest's share runs out.
let saveAfterSignIn = true;
/// A phone's /plan/: the app's pitch, and the site's sign-in.
let onPhone = false;
function openAccount(step = "choose", { saving = true, title } = {}) {
  saveAfterSignIn = saving;
  $("acc-title").textContent = title || (saving ? "Sign in to save your route" : "Keep planning");
  // What an account is for, in a line (the user, 2026-10-29).
  $("acc-sub").textContent = saving
    ? "Then it will be ready to drive in the Carve app with turn-by-turn, offline maps, CarPlay and Android Auto, and live group tracking."
    : "Then your routes will be ready to drive in the Carve app with turn-by-turn, offline maps, CarPlay and Android Auto, and live group tracking.";
  $("username-go").textContent = saving ? "Save the drive" : "Continue";
  const dialog = $("account");
  setStep(step);
  if (!dialog.open) dialog.showModal();
}
function setStep(step) {
  for (const node of $("account").querySelectorAll("[data-step]")) node.hidden = node.dataset.step !== step;
  // The question has Skip at the top right instead of a close (the user, 2026-11-04).
  $("acc-close").hidden = step === "intents";
  $("acc-error").hidden = true;
  if (step === "username") prefillName();
  const focus = { email: "email", code: "code", username: "username" }[step];
  // The question opens on its heading, not with its first choice already focused (the user, 2026-11-04).
  if (step === "intents") setTimeout(() => $("intents-form").querySelector("h2").focus(), 30);
  if (focus) setTimeout(() => $(focus).focus(), 30);
}

/// The name Google (or Apple) gave at sign-in, and a username made from it,
/// filled in to keep or change (the user, 2026-11-04: Ride with GPS does).
/// Email sign-ups start empty.
let suggestedUsername = "";
function prefillName() {
  const name = signInName;
  if (name && !$("display-name").value) $("display-name").value = name;
  suggestedUsername = usernameFrom(name);
  if (suggestedUsername && !$("username").value) $("username").value = suggestedUsername;
}
/// The sign-up question's answer: kept in this browser (the signed-in home
/// reads it to order itself) and on the account once it has a profile, so the
/// app doesn't ask again (profile_intents, 0053). Until that table is live a
/// refused write leaves the browser's copy.
const INTENTS_KEY = "carve.intents";
/// Kept as { id, intents }: the answer is the account's, so another account made
/// in this browser (or this one deleted and made again) is asked afresh (the user, 2026-11-04).
function storedIntents() {
  try {
    const kept = JSON.parse(localStorage.getItem(INTENTS_KEY) || "null");
    return kept && kept.id === session?.user?.id?.toLowerCase() && Array.isArray(kept.intents) ? kept.intents : null;
  } catch {
    return null;
  }
}
/// A new account's first step: the question, unless it has answered in this browser already.
function nameStep() {
  return storedIntents() ? "username" : "intents";
}
function keepIntents(list) {
  try { localStorage.setItem(INTENTS_KEY, JSON.stringify({ id: session.user.id.toLowerCase(), intents: list })); } catch {}
}
function saveIntents() {
  // The emails, as the apps have them: on by default in the US only (email-choice.js).
  import("/assets/email-choice.js?v=230b4905d6").then(({ keepEmailChoice }) => keepEmailChoice((name, body) => rpc(name, body))).catch(() => {});
  const list = storedIntents();
  if (!list || !session) return;
  // Their own table (0053), not a profiles column: profiles are readable by every account.
  rest("/rest/v1/profile_intents", {
    method: "POST", body: { id: session.user.id.toLowerCase(), intents: list },
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  }).catch(() => {});
}
/// "Ray Chen" → "raychen"; "" when there aren't 3 letters or numbers to make one from.
function usernameFrom(name) {
  const plain = String(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return plain.length >= 3 ? plain.slice(0, 18) : "";
}
function accountError(message) {
  $("acc-error").textContent = message;
  $("acc-error").hidden = false;
}

/// Safari shows Apple's own sheet a moment after the tap. A second tap in that
/// moment starts the sign-in over, and the sheet's answer goes nowhere (Chris,
/// 12/24): the same button waits, and says it's opening. Another way in works at once.
const HANDOFF_MS = 6000;
let handoff = null;
function handingOff(provider) {
  if (handoff?.provider === provider) return true;
  handoff?.end();
  const button = $(`with-${provider}`), words = button.lastChild, said = words.data;
  words.data = provider === "apple" ? "Opening Apple…" : "Opening Google…";
  button.setAttribute("aria-disabled", "true");
  const end = () => { clearTimeout(timer); removeEventListener("pageshow", back); words.data = said; button.removeAttribute("aria-disabled"); handoff = null; };
  const back = (event) => { if (event.persisted) end(); };
  const timer = setTimeout(end, HANDOFF_MS);
  addEventListener("pageshow", back);
  handoff = { provider, end };
  return false;
}
function oauth(provider) {
  if (storageWorks && handingOff(provider)) return;
  // (A club day signed out hasn't opened yet: nothing of it to keep.)
  if (!DRIVE || driveDay) store.set(DRAFT_KEY, { plan, saved, draftId, changed: ownChanged(), resume: true });
  store.set(PENDING_SAVE_KEY, saveAfterSignIn);
  if (!storageWorks) {
    accountError("This browser isn't keeping data, so signing in with " + (provider === "apple" ? "Apple" : "Google") + " would lose your route. Use email instead.");
    return;
  }
  // A return is only taken in the browser that set off this sign-in, within
  // a quarter hour (a link carrying someone else's tokens would sign the
  // visitor in as them: the QA pass, 2026-10-29). The return address stays
  // exactly the one allowed in Supabase.
  store.set(OAUTH_STATE_KEY, Date.now());
  try {
    if (DRIVE || LIBRARY || NEWDRIVE) sessionStorage.setItem(MODE_RETURN_KEY, JSON.stringify({ to: location.pathname + location.search }));
    else sessionStorage.removeItem(MODE_RETURN_KEY);
  } catch {}
  const back = `${location.origin}/plan/`;
  // Google asks which account every time (the user, 2026-11-04).
  const choose = provider === "google" ? "&prompt=select_account" : "";
  location.href = `${SUPABASE_URL}/auth/v1/authorize?provider=${provider}${choose}&redirect_to=${encodeURIComponent(back)}`;
}

/// A page that sent the visitor here to sign in with Apple or Google, to
/// go back to (carve-site.js carveSignIn), only once. Any page on this site
/// but the planner itself (Chris, 11/29: For Clubs' /club/?start=1 wasn't
/// on the old list, so a Google sign-in from there stayed here); never
/// another site's (as carve-site.js sameSitePath).
function signInReturn({ keep = false } = {}) {
  let to = null;
  try {
    to = sessionStorage.getItem("carve.signin.return");
    if (!keep) sessionStorage.removeItem("carve.signin.return");
  } catch {}
  if (typeof to !== "string" || !/^\/(?![\/\\])/.test(to) || /[\s\\]/.test(to)) return null;
  try {
    const u = new URL(to, location.origin);
    if (u.origin !== location.origin || u.pathname.startsWith("/plan/")) return null;
    return u.pathname + u.search + u.hash;
  } catch {
    return null;
  }
}

/// A new account back from Apple or Google that began on another page: the
/// question and its name are on the sign-up page (Chris, 12/27; join.js).
function finishOnJoin() {
  try {
    const to = sessionStorage.getItem("carve.signin.return");
    sessionStorage.removeItem("carve.signin.return");
    sessionStorage.setItem("carve.join.return", to || "/");
    sessionStorage.setItem("carve.join.name", signInName);
  } catch {}
  location.replace("/join/");
}

/// A new route pressed for: what an earlier press left in the browser goes,
/// unless this is the same visit again.
function startOver() {
  let signedInHere = false;
  try { signedInHere = !!JSON.parse(sessionStorage.getItem(MODE_RETURN_KEY) || "null")?.back; } catch {}
  if (!window.history.state?.begun && !signedInHere) store.remove(DRAFT_KEY);
  try { window.history.replaceState({ ...window.history.state, begun: true }, "", location.href); } catch {}
}

/// The planner address an Apple or Google sign-in left from, once: { to } on
/// /plan/ itself, then { back: "in" | "failed" } on that address.
function modeReturn() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(MODE_RETURN_KEY) || "null");
    sessionStorage.removeItem(MODE_RETURN_KEY);
    return kept && typeof kept === "object" ? kept : null;
  } catch {
    return null;
  }
}

/// Apple or Google sent the visitor back without signing them in (the
/// provider refused, or Carve's settings for it are wrong): true once, and
/// the address cleaned. Supabase puts the error in the hash or the query.
function readOAuthFailure() {
  const failed = /(^|[#&?])error=/.test(location.hash) || /(^|[?&])error=/.test(location.search);
  if (!failed) return false;
  store.remove(OAUTH_STATE_KEY);
  try { window.history.replaceState(null, "", location.pathname); } catch {}
  return true;
}
const SIGN_IN_FAILED = "Sign-in didn't finish. Try again, or sign in another way.";

/// After a failed sign-in: back to the page that asked, which says so
/// (share-plan.js reads the flag), or the sign-in again here.
function signInFailed() {
  // A route plan's page says so itself; from the home page, the error shows here.
  const back = signInReturn({ keep: true });
  if (back && back !== "/") {
    signInReturn();
    try { sessionStorage.setItem("carve.signin.failed", "1"); } catch {}
    location.replace(back.replace(/\?.*$/, ""));
    return true;
  }
  openAccount("choose", { saving: false, title: "Sign in" });
  accountError(SIGN_IN_FAILED);
  return false;
}

/// Club invitations waiting for this email join now (App Dev's contract
/// §1a), before the page moves on. Never holds a sign-in up.
const claimInvites = () => Promise.race([rpc("account_claim", {}).catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);

async function afterSignIn() {
  renderWho();
  await claimInvites();
  const found = await loadProfile().catch(() => null);
  // A new account: the one question, then its name (the user, 2026-11-04);
  // signing in to save, none: its profile made and the route saved (Chris,
  // E2E 11/30).
  if (!found && !(saveAfterSignIn && await ensureProfile())) return setStep(nameStep());
  const back = signInReturn();
  if (back) return location.replace(back);
  // A phone's resting place, signed in: the home page, which is theirs now.
  if (onPhone) return location.replace("/");
  $("account").close();
  const pendingEdit = store.get(PENDING_EDIT_KEY);
  if (pendingEdit) {
    store.remove(PENDING_EDIT_KEY);
    return editShared(pendingEdit);
  }
  if (GROUP) return group?.signedIn();
  // A club drive's day opened signed out: it opens now. One whose Save asked: that save.
  if (DRIVE && !driveDay) return location.reload();
  if (DRIVE) {
    const href = driveAfterName;
    driveAfterName = null;
    if (href && saveAfterSignIn) await driveDone(href);
    return;
  }
  if (NEWDRIVE && !saveAfterSignIn) return openNewDrive();
  drafts?.render();
  if (saveAfterSignIn) await save();
}

function renderWho() {
  const signedIn = !!session;
  checkSmart();
  checkTools();
  $("sign-in").hidden = signedIn;
  $("who").hidden = !signedIn;
  document.querySelector("header.bar").classList.toggle("out", !signedIn);
  $("site-links").hidden = signedIn;
  // Signed in, no bar and no menu (Chris 12/21): ‹ in the panel goes back.
  document.documentElement.classList.toggle("no-bar", signedIn && !GROUP);
  map?.resize();
  // "No account until you save" is for guests.
  if (signedIn) $("join").hidden = true;
  if (!signedIn) return;
  $("who-name").textContent = profile?.username || session.user.email?.split("@")[0] || "Account";
  const avatar = $("avatar");
  const url = profile?.avatar_url;
  if (url && /^https:\/\//.test(url)) {
    avatar.innerHTML = "";
    const img = el("img");
    img.alt = "";
    img.src = url;
    avatar.append(img);
  } else {
    avatar.innerHTML = '<svg aria-hidden="true"><use href="#i-car"/></svg>';
  }
}

// ── small things ─────────────────────────────────────────────────────

let toastTimer = 0;
/// `onMap`: on a phone, over the sheet, not over its foot.
function toast(message, bad = false, { stay = false, onMap = false } = {}) {
  const node = $("toast");
  node.textContent = message;
  node.classList.toggle("bad", bad);
  node.classList.toggle("on-map", onMap);
  node.hidden = false;
  clearTimeout(toastTimer);
  // A save that failed stays said until the next tap or key (QA S2 #7, 11/30:
  // gone after 6 seconds, it read as nothing happening).
  if (stay) {
    const off = () => { node.hidden = true; removeEventListener("pointerdown", off, true); removeEventListener("keydown", off, true); };
    setTimeout(() => { addEventListener("pointerdown", off, true); addEventListener("keydown", off, true); }, 0);
    return;
  }
  toastTimer = setTimeout(() => (node.hidden = true), bad ? 6000 : 3200);
}
let busyMessage = null;
function busy(on, message) {
  document.body.style.cursor = on ? "progress" : "";
  if (on && message) {
    busyMessage = message;
    toast(message);
    // Said until it's done, however long that takes.
    clearTimeout(toastTimer);
  } else if (!on && busyMessage && $("toast").textContent === busyMessage) {
    $("toast").hidden = true;
    busyMessage = null;
  }
}

function showPlan() {
  saved = false;
  $("saved-view").hidden = true;
  $("plan-view").hidden = false;
  pills?.shown(mapReady);
  layers?.shown(true);
  render();
  saveDraft();
}

function planAnother() {
  // Anything still on its way belongs to the plan being cleared.
  settle();
  plan = blankPlan();
  fitOnRoute = true;
  saved = false;
  history.back.length = 0;
  history.forward.length = 0;
  store.remove(DRAFT_KEY);
  routeDrafts?.startOver();
  showPlan();
}

/// The phone page's Continue in app: Carve if it's installed, else its store (home.js openApp).
/// carve-site.js counts the tap (Store Tap, with ct and landing) as it sees the link: the App
/// Store on an iPhone, /android/ on an Android phone. So this only goes; counting here too
/// counted each tap twice (2026-11-05).
function wireGateOpen() {
  if (isAndroid) $("gate-open").href = "https://play.google.com/store/apps/details?id=run.carve.app";
  $("gate-open").addEventListener("click", (event) => {
    event.preventDefault();
    if (isAndroid) {
      location.href = "intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=run.carve.app;S.browser_fallback_url="
        + encodeURIComponent("https://play.google.com/store/apps/details?id=run.carve.app") + ";end";
      return;
    }
    // Not carve://open: without the app Safari stops on "the address is invalid";
    // the App Store page offers Open when Carve is installed. The link is already tagged.
    location.href = event.currentTarget.href;
  });
}

function osAwareGetApp() {
  if (!isAndroid) return;
  document.querySelectorAll("[data-get-app]").forEach((a) => (a.href = "https://play.google.com/store/apps/details?id=run.carve.app"));
  document.querySelectorAll("[data-get-icon]").forEach((u) => u.setAttribute("href", "#i-android"));
  document.querySelectorAll("[data-get-label]").forEach((s) => (s.textContent = "Get Carve for Android"));
}

// ── wiring ───────────────────────────────────────────────────────────

function wire() {
  wireOptions();
  wireLeave();
  wireRowMenus();
  wireLit();
  startGapPlus();
  $("ics").addEventListener("click", downloadICS);
  loadFlagged();
  $("undo").addEventListener("click", undo);
  // A click anywhere off the map menu closes it (the map's own clicks do
  // that in onMapClick, so they don't also open a new one).
  document.addEventListener("pointerdown", (event) => {
    if ($("click-menu").hidden || $("click-menu").contains(event.target) || $("map").contains(event.target)) return;
    closeClickMenu();
  });
  $("redo").addEventListener("click", redo);
  wireBack();
  $("start-over").addEventListener("click", () => { closeOptions(); $("start-over-dialog").showModal(); });
  $("start-over-dialog").addEventListener("close", () => {
    if ($("start-over-dialog").returnValue !== "clear") return;
    planAnother();
    if (mapReady) map.easeTo({ zoom: Math.min(map.getZoom(), 9) });
  });
  $("exit-dialog").addEventListener("close", () => { if ($("exit-dialog").returnValue === "exit") NEWDRIVE ? backToNewDrive() : DRIVE ? exitDay(exitTo) : leaveOwn(); });
  $("details-dialog").addEventListener("close", () => {
    const to = $("details-dialog").returnValue;
    if (to === "save") driveDone(detailsHref());
    else if (to === "drop") exitDay();
  });
  // Forward to a planner already left, or back to a drive's day from its
  // details: a fresh one, not that page as it was.
  addEventListener("pageshow", (event) => { if (event.persisted && (newDriveLeft || DRIVE)) location.reload(); });
  document.addEventListener("keydown", (event) => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName);
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !typing && !saved && !turns?.open) {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
    if (event.key === "Escape" && !$("click-menu").hidden) closeClickMenu({ focus: true });
    // (One Escape, one thing: not when it has just closed Options.)
    else if (event.key === "Escape" && !event.defaultPrevented && gap?.row && !document.querySelector("dialog[open]")) closeGap({ focus: true });
    if (!$("click-menu").hidden && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      const items = [...$("click-menu").querySelectorAll('[role="menuitem"]:not(:disabled)')];
      const at = items.indexOf(document.activeElement), down = event.key === "ArrowDown";
      items[at < 0 ? (down ? 0 : items.length - 1) : (at + (down ? 1 : items.length - 1)) % items.length]?.focus();
      event.preventDefault();
    }
  });
  $("trip").addEventListener("change", () => setTrip($("trip").value));
  $("route-name").addEventListener("input", () => {
    plan.name = $("route-name").value;
    saveDraft();
  });
  $("import-dismiss").addEventListener("click", () => {
    if (plan.imported) plan.imported.dismissed = true;
    changed();
  });
  $("link-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if ($("link-in").value.trim()) importLink($("link-in").value);
  });
  // Import lights up green once there's a link to import (the user, 2026-10-29).
  $("link-in").addEventListener("input", syncImportButton);
  syncImportButton();
  $("gpx-btn").addEventListener("click", () => $("gpx").click());
  $("gpx").addEventListener("change", () => importFile($("gpx").files[0]));
  // On the Import tab its drop box lights up for a file; elsewhere the
  // whole window does. Dropped anywhere, a GPX comes in. Whatever happens
  // the overlay goes (Chris, 11/13: a file dragged on hung the page under
  // it): leaving the window, a drop of anything, Esc, a click, or no drag
  // heard for a moment (a leave some browsers never send).
  const dropBox = $("gpx-btn");
  let dragDepth = 0;
  let dragQuiet = null;
  const hasFiles = (event) => [...(event.dataTransfer?.types || [])].includes("Files");
  const dropOff = () => {
    dragDepth = 0;
    clearTimeout(dragQuiet);
    $("drop").hidden = true;
    dropBox.classList.remove("over");
  };
  const dropOn = () => {
    if (!$("bring").hidden && !saved) dropBox.classList.add("over");
    else $("drop").hidden = false;
    clearTimeout(dragQuiet);
    dragQuiet = setTimeout(dropOff, 1200);
  };
  window.addEventListener("dragenter", (event) => {
    if (!hasFiles(event)) return;
    dragDepth += 1;
    dropOn();
  });
  window.addEventListener("dragover", (event) => {
    if (!hasFiles(event)) return;
    // Never the browser's own drop (it would open the file in place of the page).
    event.preventDefault();
    dropOn();
  });
  window.addEventListener("dragleave", (event) => {
    if (!hasFiles(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth || !event.relatedTarget) dropOff();
  });
  window.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (hasFiles(event)) event.preventDefault();
    dropOff();
    if (!file || turns?.open) return;
    if (!isGpxFile(file)) return toast("Only GPX files can be imported.", true);
    importFile(file);
  });
  window.addEventListener("dragend", dropOff);
  $("drop").addEventListener("click", dropOff);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("drop").hidden) dropOff(); });
  // The connection back: the line it couldn't get.
  addEventListener("online", () => { if (!plan.path && routable() && !routing) askRoute(); });
  // A day saved: the drive page, on the next day without a route (E2-7).
  // A catalog road left as it came: save() turns it away with a word.
  $("save").addEventListener("click", () => {
    if (DRIVE) return driveDay && openSave(() => driveDone(driveDay && driveDay.saved()));
    // Not enough places for a route: it says what's missing.
    if (!plan.path && !routable()) return lineReady();
    if (plan.fromRoad && plan.fromRoad.shape === roadShape()) return save();
    openSave(save);
  });
  $("turns-open").addEventListener("click", openTurns);
  // Another row in use: they've seen the one Edit Here opened.
  for (const type of ["click", "keyup"]) $("rows").addEventListener(type, (event) => { if (turnFix && !event.target.closest(".turn-fix")) doneFixing(); });
  $("edit").addEventListener("click", showPlan);
  $("plan-another").addEventListener("click", planAnother);
  $("share-out").addEventListener("click", () => navigator.share?.({ title: plan.name || "A drive on Carve", url: shareLink() }).catch(() => {}));
  $("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(shareLink());
      toast("Link copied.");
      window.carveTrack?.("Link Copied");
    } catch {
      $("link-out").select();
      toast("Press ⌘C or Ctrl+C to copy.");
    }
  });
  $("qr-download").addEventListener("click", downloadQR);
  $("print").addEventListener("click", printDirections);

  $("sign-in").addEventListener("click", () => openAccount("choose", { saving: false, title: "Sign in" }));
  $("join-create").addEventListener("click", () => { if (!window.carveSignIn?.({ join: true, returnTo: "/plan/" })) openAccount("choose", { saving: false, title: "Create an account" }); });
  $("tab-plan").addEventListener("click", () => setStartMode("plan"));
  $("along-go").addEventListener("click", lookAlong);
  $("tab-import").addEventListener("click", () => setStartMode("import"));
  $("join-login").addEventListener("click", () => openAccount("choose", { saving: false, title: "Log in" }));
  $("who-btn").addEventListener("click", () => {
    const open = $("who-menu").hidden;
    $("who-menu").hidden = !open;
    $("who-btn").setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", (event) => {
    if (!$("who").contains(event.target)) $("who-menu").hidden = true;
  });
  $("sign-out").addEventListener("click", async () => {
    // Asked first (the user, 2026-11-04): carve-site.js's dialog.
    $("who-menu").hidden = true;
    if (window.carveConfirmSignOut && !(await window.carveConfirmSignOut())) return;
    const token = session?.access_token;
    signedOut();
    $("who-menu").hidden = true;
    // Signed out, the page starts again as a guest's (the user, 2026-10-29);
    // the plan comes back from the draft.
    store.set(DRAFT_KEY, { plan, saved, changed: ownChanged(), resume: true });
    const loggedOut = token
      ? fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(3000) }).catch(() => {})
      : Promise.resolve();
    loggedOut.finally(() => location.reload());
  });
  $("menu-btn").addEventListener("click", () => {
    const open = $("sheet").hidden;
    $("sheet").hidden = !open;
    $("menu-btn").setAttribute("aria-expanded", String(open));
  });

  $("acc-close").addEventListener("click", () => $("account").close());
  // Closing the sign-in without signing in forgets the route it was for.
  $("account").addEventListener("close", () => {
    if (!session) store.remove(PENDING_EDIT_KEY);
    // A draft's name step closed unnamed: a later Save's name step saves, as before.
    draftAfterName = false;
  });
  $("with-apple").addEventListener("click", () => oauth("apple"));
  $("with-google").addEventListener("click", () => oauth("google"));
  $("with-email").addEventListener("click", () => setStep("email"));
  $("account").querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => setStep(b.closest("[data-step]").dataset.step === "code" ? "email" : "choose")));
  $("email-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    emailForCode = $("email").value.trim().toLowerCase();
    try {
      await auth("otp", { email: emailForCode, create_user: true });
      $("code-to").textContent = emailForCode;
      $("code").value = "";
      setStep("code");
    } catch (failure) {
      accountError(failure.message);
    }
  });
  $("resend").addEventListener("click", async () => {
    try {
      await auth("otp", { email: emailForCode, create_user: true });
      toast("A new code is on its way.");
    } catch (failure) {
      accountError(failure.message);
    }
  });
  // One check of a code at a time: a second submit while one is out (a
  // double tap, or autofill submitting as the button's pressed) is
  // ignored, never "That code didn't work" (a new organizer, 11/18; Chris, 11/19).
  let verifying = false;
  $("code-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (verifying) return;
    verifying = true;
    try {
      const verified = await auth("verify", { type: "email", email: emailForCode, token: $("code").value.trim() });
      keepSession(verified);
      // A brand-new account, counted for the site (carve-site.js carveCountSignUp).
      window.carveCountSignUp?.(verified?.user);
      await afterSignIn();
    } catch (failure) {
      accountError(failure.message);
    } finally {
      verifying = false;
    }
  });
  // What brings you to Carve? Pick any, or skip; then the name.
  const picks = () => [...$("intents-form").querySelectorAll("input:checked")].map((box) => box.value);
  $("intents-form").addEventListener("change", () => { $("intents-go").disabled = !picks().length; });
  $("intents-form").addEventListener("submit", (event) => {
    event.preventDefault();
    keepIntents(picks());
    setStep("username");
  });
  $("intents-skip").addEventListener("click", () => {
    keepIntents([]);
    setStep("username");
  });
  // The username follows the name as it's typed, until they change it themselves.
  $("display-name").addEventListener("input", () => {
    if ($("username").value && $("username").value !== suggestedUsername) return;
    suggestedUsername = usernameFrom($("display-name").value);
    $("username").value = suggestedUsername;
  });
  $("username-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = $("username").value.trim();
    const displayName = $("display-name").value.trim().slice(0, 40);
    // A taken username is said, with a free one like it to pick; never
    // changed for them (the user, 2026-11-04: chris became chris2 unasked).
    try {
      const rows = await rest("/rest/v1/profiles", {
        method: "POST",
        body: { id: session.user.id.toLowerCase(), username, ...(displayName ? { display_name: displayName } : {}) },
        headers: { Prefer: "return=representation" },
      });
      profile = rows?.[0] || { username };
      saveIntents();
      // The home page's greeting has the name at once (home.js greet).
      try { localStorage.setItem("carve.first-name", JSON.stringify({ id: session.user.id.toLowerCase(), name: displayName.split(/\s+/)[0] || "" })); } catch {}
      // A draft that asked for the name: kept now; nothing else (no route saved, no page left).
      if (draftAfterName) {
        draftAfterName = false;
        renderWho();
        $("account").close();
        routeDrafts?.changed();
        return;
      }
      // A club day's Save that asked for the name: that save, now (E3-0).
      if (driveAfterName) {
        const href = driveAfterName;
        driveAfterName = null;
        renderWho();
        $("account").close();
        return driveDone(href);
      }
      if (DRIVE && !driveDay) return location.reload();
      const back = signInReturn();
      if (back) return location.replace(back);
      if (onPhone) return location.replace("/");
      renderWho();
      $("account").close();
      await save();
    } catch (failure) {
      if (failure.status !== 409) return accountError(failure.message);
      const free = await freeUsernameLike(username);
      accountError(`@${username} is taken. Try another${free ? `, like @${free}` : ""}.`);
      $("username").focus();
    }
  });
}

/// A free username like a taken one (name2…name9), to offer; null when none is.
async function freeUsernameLike(name) {
  const base = name.replace(/\d+$/, "").slice(0, 18) || name.slice(0, 18);
  const options = Array.from({ length: 8 }, (_, i) => `${base}${i + 2}`);
  try {
    // Usernames are unique whatever their case (lower(username)): ilike without wildcards
    // (an _ matches anything, which only ever passes over a free one).
    const rows = await rest(`/rest/v1/profiles?select=username&or=(${options.map((o) => `username.ilike.${o}`).join(",")})`);
    const taken = new Set((rows || []).map((r) => String(r.username).toLowerCase()));
    return options.find((o) => !taken.has(o.toLowerCase())) || null;
  } catch {
    return null;
  }
}

/// An account with no profile yet gets one at Save, without asking (Chris,
/// E2E 11/30: "I just want the route to be saved when I click Save Route"):
/// a username made from its sign-in name (Google or Apple), a free one like
/// it when taken; else "driver" and digits. Never from the email: others see
/// the username (organizers, members, crew), so no part of a private address
/// (DevOps, 11/30). The name, when the sign-in gave one. Changeable later on
/// their account. → the profile, or null when it couldn't be made.
async function ensureProfile() {
  if (profile) return profile;
  if (!session?.user?.id) return null;
  if (await loadProfile().catch(() => null)) return profile;
  const meta = session.user.user_metadata || {};
  const name = String(meta.full_name || meta.name || signInName || "").trim().slice(0, 40);
  const base = usernameFrom(name).slice(0, 16);
  const digits = (n) => String(Math.floor(10 ** (n - 1) + Math.random() * 9 * 10 ** (n - 1)));
  const tries = base
    ? [base, () => freeUsernameLike(base), () => `${base.slice(0, 14)}${digits(4)}`]
    : [() => `driver${digits(5)}`, () => `driver${digits(5)}`, () => `driver${digits(6)}`];
  for (const next of tries) {
    const username = typeof next === "function" ? await next() : next;
    if (!username) continue;
    try {
      const rows = await rest("/rest/v1/profiles", {
        method: "POST",
        body: { id: session.user.id.toLowerCase(), username, ...(name ? { display_name: name } : {}) },
        headers: { Prefer: "return=representation" },
      });
      profile = rows?.[0] || { username };
      saveIntents();
      renderWho();
      return profile;
    } catch (failure) {
      if (failure.status !== 409) return null;
      // Made meanwhile (another tab), or the name taken: look, then the next.
      if (await loadProfile().catch(() => null)) return profile;
    }
  }
  return null;
}

async function start() {
  // Club v2: the old group flow (Attendees, Invitations, Groups, Send) is
  // cut (Chris, 11/9); club drives are planned from /club/. Behind
  // CLUB_V2, nothing deleted.
  if (GROUP && CLUB_V2) {
    location.replace("/club/");
    return;
  }
  osAwareGetApp();
  const narrow = window.matchMedia(PHONE);
  // Arriving with a route (an edit link, a draft, a guide's road, the home
  // page's handoff): no first-visit tour.
  let arrived = ["edit", "route", "draft"].some((k) => new URLSearchParams(location.search).has(k));
  try { arrived ||= sessionStorage.getItem(HANDOFF_KEY) !== null; } catch {}
  // Phones plan here too since 11/15 (Chris). A phone signing in still gets
  // the sign-in alone: the bar's Sign in on every page comes to
  // /plan/#sign-in, and the phone goes back to Apple or Google from there.
  const oauthBack = /access_token=|error/.test(location.hash + location.search);
  let phoneSignIn = false;
  try {
    phoneSignIn = narrow.matches && (location.hash === "#sign-in" || (oauthBack && sessionStorage.getItem(PHONE_SIGN_IN) === "1"));
    sessionStorage.removeItem(PHONE_SIGN_IN);
  } catch {}
  if (phoneSignIn) {
    wire();
    wireGateOpen();
    // A window opened narrow and then widened gets the planner.
    narrow.addEventListener("change", (event) => { if (!event.matches) location.reload(); }, { once: true });
    // A signed-in phone goes on to the home page, which is theirs once
    // signed in (the user, 2026-11-04; was My Drives).
    onPhone = true;
    // Closing the sign-in leaves for the home page, not this page for computers.
    $("account").addEventListener("close", () => location.replace(signInReturn() || "/"));
    session = store.get(SESSION_KEY);
    if (readOAuthFailure()) return signInFailed();
    const cameBack = await readOAuthReturn().catch(() => false);
    if (cameBack) {
      await claimInvites();
      if (await loadProfile().catch(() => null)) return location.replace(signInReturn() || "/");
      return finishOnJoin();
    }
    // The bar's Sign in, here or (already on this page) the same address again.
    const signInHere = () => {
      if (location.hash !== "#sign-in") return;
      history_replace();
      // Apple or Google come back to /plan/: back to this sign-in, not the planner.
      try { sessionStorage.setItem(PHONE_SIGN_IN, "1"); } catch {}
      if (session) return location.replace("/");
      openAccount("choose", { saving: false, title: "Sign in" });
    };
    window.addEventListener("hashchange", signInHere);
    signInHere();
    // No sign-in to show after all: the page itself (index.html hid it while there might be).
    if (!$("account").open) document.documentElement.classList.remove("phone-account");
    return;
  }
  // /plan/ opens on a new route (the user, 2026-11-01: not the last one
  // made; those are on My Drives). A route still being made comes back, and
  // so does one kept across a sign-in or sign-out.
  if (ASKED_NEW) startOver();
  const draft = store.get(DRAFT_KEY);
  if (draft?.plan && draft.saved && !draft.resume) store.remove(DRAFT_KEY);
  else if (draft?.plan) {
    if (draft.resume) store.set(DRAFT_KEY, { plan: draft.plan, saved: draft.saved, draftId: draft.draftId || null, changed: draft.changed });
    plan = { ...blankPlan(), ...draft.plan };
    saved = !!draft.saved;
    draftId = draft.draftId || null;
    // A saved route of theirs, reloaded: ‹ still knows whether it was changed (ownChanged).
    if (OWN && plan.id && !saved) {
      driveBaseline = draft.changed ? "changed" : driveKey();
      notesSent = { route: plan.id.toLowerCase(), notes: { ...plan.notesBase } };
    }
  }
  session = store.get(SESSION_KEY);
  if (!GROUP && !DRIVE && !LIBRARY && !NEWDRIVE) {
    startRouteDrafts();
    // Opened from Drafts (/plan/?draft=…): that draft, in place of the last.
    const wanted = new URLSearchParams(location.search).get("draft");
    if (wanted && session) {
      const d = await routeDrafts.open(wanted);
      if (d) {
        plan = { ...blankPlan(), ...d.plan };
        saved = false;
        draftId = d.id;
        store.set(DRAFT_KEY, { plan, saved, draftId });
      }
      window.history.replaceState(null, "", "/plan/");
      if (!d) setTimeout(() => toast("That draft wasn't found. It may have been deleted.", true), 0);
    }
    // A route planned before signing in: kept as a draft now too.
    if (session && !draftId) routeDrafts.changed();
  }
  let failed = readOAuthFailure();
  let cameBack = await readOAuthReturn().catch(() => false);
  // Signed in from a club drive's day, a library or New Drive: back to it.
  const mode = modeReturn();
  if (DRIVE || LIBRARY || NEWDRIVE) {
    failed ||= mode?.back === "failed";
    cameBack ||= mode?.back === "in" && !!session;
  } else if ((cameBack || failed) && typeof mode?.to === "string" && mode.to.startsWith("/plan/?")) {
    try { sessionStorage.setItem(MODE_RETURN_KEY, JSON.stringify({ back: cameBack ? "in" : "failed" })); } catch {}
    return location.replace(mode.to);
  }
  // Signed in from another page (a route's plan): straight back to it, once
  // there's a username; without one, the sign-up page sends them on.
  let from = null;
  try { from = cameBack && sessionStorage.getItem("carve.signin.return"); } catch {}
  if (from) {
    if (!(await loadProfile().catch(() => null))) return finishOnJoin();
    const back = signInReturn();
    if (back) return location.replace(back);
  }
  if (failed && signInReturn({ keep: true }) && signInReturn({ keep: true }) !== "/") return signInFailed();
  startSuggest();
  startPills();
  wire();
  startPhone(narrow);
  renderWho();
  setUpMap();
  let dayOpened = null;
  if (GROUP) startGroup();
  else if (DRIVE) dayOpened = startDriveDay();
  // Club v2: drives are planned from the club's pages, so no group drafts here.
  else if (!CLUB_V2) startDrafts();
  if (CLUB_V2) $("pd-group-link").setAttribute("href", "/club/");
  // A Club organizer has Club: no "Upgrade to Carve Club" (a new organizer, 11/18).
  import("/assets/who.js?v=776469678f").then(({ who }) => who()).then(({ state }) => {
    if (state === "club") $("pd-group-link").closest(".pd-group").hidden = true;
  }).catch(() => {});
  render();
  if (LIBRARY) await startLibrary();
  // Back from signing in to save: that save looks at the draft itself.
  if (NEWDRIVE && !(cameBack && store.get(PENDING_SAVE_KEY))) openNewDrive();
  // A guest's check runs while they look at the map, not when they search.
  if (!session) fetchPass();
  if (failed) {
    openAccount("choose", { saving: false, title: "Sign in" });
    accountError(SIGN_IN_FAILED);
  }
  if (LOCAL) window.__planner = { get plan() { return plan; }, mapView: () => (mapReady ? { lon: map.getCenter().lng, lat: map.getCenter().lat, zoom: map.getZoom() } : null), jumpTo: (center, zoom) => map?.jumpTo({ center, zoom }), roadNear: (x, y) => { const b = map.getContainer().getBoundingClientRect(); return !!roadAt({ x: x - b.left, y: y - b.top }); }, roadOnScreen: () => { if (!mapReady || !map.getLayer("good-roads-hit")) return null; const box = map.getContainer().getBoundingClientRect(); const top = $("panel").getBoundingClientRect().top - box.top; for (const f of map.queryRenderedFeatures({ layers: ["good-roads-hit"] })) for (const c of f.geometry.type === "LineString" ? f.geometry.coordinates : f.geometry.coordinates.flat()) { const p = map.project(c); if (p.x > 40 && p.x < box.width - 40 && p.y > 80 && p.y < top - 40) return { x: p.x + box.left, y: p.y + box.top, t: f.properties.t }; } return null; }, layerIds: () => (mapReady ? map.getStyle().layers.map((l) => l.id) : []), attribution: () => document.querySelector(".maplibregl-ctrl-attrib")?.textContent || "", suggestedName, showSaved, enrich, render, importTrack, placeAt, printDirections };
  if (saved && plan.token) {
    showSaved();
    renderBlurb(false);
  } else if (routable() && !plan.path) {
    scheduleRoute();
  }
  if (session) {
    await loadProfile().catch(() => null);
    const pendingEdit = store.get(PENDING_EDIT_KEY);
    if (cameBack && pendingEdit) {
      store.remove(PENDING_EDIT_KEY);
      if (profile) await editShared(pendingEdit);
    } else if (cameBack && store.get(PENDING_SAVE_KEY)) {
      // Back from Google or Apple to save: saved, no question (save makes the
      // profile; awaited, so the question below sees it). A club day's: once it's open.
      if (DRIVE) {
        store.remove(PENDING_SAVE_KEY);
        await dayOpened;
        if (driveDay) await driveDone(driveDay.saved());
      } else await save();
    }
  }
  // A new account back from Google or Apple that came from anywhere else (the
  // home page's Join for free): the question, then its name. A computer showed
  // neither (the user, 2026-11-04).
  if (cameBack && session && !profile && !$("account").open) openAccount(nameStep(), { saving: false, title: "Create an account" });
  // From a route's page: its owner's Edit, or the bar's Sign in.
  const editing = new URLSearchParams(location.search).get("edit");
  const own = new URLSearchParams(location.search).get("route");
  if (own) {
    try { window.history.replaceState(null, "", "/plan/"); } catch {}
    if (session) await editOwn(own);
    else openAccount("choose", { saving: false, title: "Sign in to edit" });
  } else if (editing) {
    try { window.history.replaceState(null, "", "/plan/"); } catch {}
    if (!/^[A-Za-z0-9]{10}$/.test(editing)) toast("That edit link isn't a Carve route.", true);
    else if (session) await editShared(editing);
    else {
      store.set(PENDING_EDIT_KEY, editing);
      openAccount("choose", { saving: false, title: "Sign in to edit" });
    }
  } else if (!DRIVE && !NEWDRIVE && new URLSearchParams(location.search).has("import")) {
    // Home's Import a route (app-home.js). A route already begun here stays (render).
    try { window.history.replaceState(null, "", "/plan/"); } catch {}
    setStartMode("import");
  } else if (location.hash === "#sign-in") {
    try { window.history.replaceState(null, "", "/plan/"); } catch {}
    if (!session) openAccount("choose", { saving: false, title: "Sign in" });
  }
  if (!NEWDRIVE) await takeHandoff();
  tipsSetup({ arrived, narrow, dayOpened });
  if (!storageWorks) toast("This browser isn't keeping data, so a reload starts the route over.");
}

// ── tips, each when its step can be done (Product's E3-1/E3-2, Chris's E2E 11/30) ──
// No tour up front: each tip is a single tip (Got it) with its own cue, and
// waits for 3 seconds with no click, drag or typing and no menu or search
// open (E3-2: the card came up mid-action). Seen once shown, per browser:
// carve.tour.clubroute.<key> on a club day, carve.tour.plan.<key> on /plan/;
// a browser that saw the old tours (carve.tour.clubroute, carve.plan.tour)
// has seen them all. Computers only.

const TIP_IDLE = 3000;
let tipsBusyAt = Date.now();
let orderDue = null; // the order tip, its words, waiting for a quiet moment
/// Cues, in order; the earliest due shows, one at a time.
function tipsSetup({ arrived, narrow, dayOpened }) {
  let storage;
  try { storage = window.localStorage; } catch { return; }
  if (!storageWorks || GROUP) return;
  const group = DRIVE ? "clubroute" : "plan";
  const list = DRIVE ? CLUB_STEPS : STEPS.filter((s) => s.key !== "map" && !(NEWDRIVE && s.key === "save"));
  // The drive page's Show me how (&tour): the club route tips again, the first at once.
  if (DRIVE && new URLSearchParams(location.search).has("tour")) {
    try { for (const s of list) storage.removeItem(tipKey(`${group}.${s.key}`)); storage.removeItem(tipKey("clubroute")); } catch {}
  }
  const legacy = () => { try { return storage.getItem(DRIVE ? tipKey("clubroute") : TOUR_KEY) !== null; } catch { return true; } };
  const seen = (k) => legacy() || !unseen(`${group}.${k}`, storage);
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const phone = () => narrow.matches || document.documentElement.classList.contains("phone");
  let openedEmpty = null;
  // A great road in view: a still point for the card to stand beside.
  const anchor = el("div", "tip-anchor");
  Object.assign(anchor.style, { position: "fixed", width: "4px", height: "4px", pointerEvents: "none" });
  anchor.setAttribute("aria-hidden", "true");
  const busy = () => { tipsBusyAt = Date.now(); };
  for (const type of ["pointerdown", "keydown", "wheel", "dragstart"]) addEventListener(type, busy, { capture: true, passive: true });
  const cues = {
    rows: () => openedEmpty && !plan.start && !plan.end && !plan.waypoints.length && { target: () => $("rows") },
    map: () => !!plan.path && { target: () => (shown($("click-menu")) ? $("click-menu") : null), bodyNow: () => (shown($("click-menu")) ? list.find((s) => s.key === "map").menuBody : "") },
    pills: () => !!plan.path && shown($("place-pills")) && { target: () => $("place-pills") },
    roads: () => seen(DRIVE ? "map" : "pills") && greatRoadOnScreen() && {
      target: () => { const p = greatRoadOnScreen(); if (!p) return null; anchor.style.left = `${p.x - 2}px`; anchor.style.top = `${p.y - 2}px`; if (!anchor.isConnected) document.body.append(anchor); return anchor; },
    },
    note: () => plan.waypoints.length > 0 && !toolsLock() && $("rows").querySelector('li[data-role="waypoint"] .row-note') && { target: () => $("rows").querySelector('li[data-role="waypoint"] .row-note') },
    save: () => plan.waypoints.length > 0 && !!plan.path && (DRIVE ? seen("note") || !!toolsLock() : seen("pills")) && { target: () => [$("save"), $("db-done")].find(shown) || null },
  };
  const quiet = () => Date.now() - tipsBusyAt >= TIP_IDLE && !shown($("click-menu")) && !turns?.open && !document.querySelector("ul.suggest, dialog[open], .tour-card");
  let timer = 0;
  const tick = () => {
    if (!quiet()) return;
    // The order tip, phones too (its words say how there).
    if (orderDue) {
      const step = orderDue;
      orderDue = null;
      showTips("order", [step], { storage });
      return;
    }
    if (phone()) return;
    const left = list.filter((s) => !seen(s.key));
    if (!left.length) return;
    for (const s of left) {
      const cue = cues[s.key]?.();
      if (!cue) continue;
      showTips(`${group}.${s.key}`, [{ ...s, body: session && s.signedInBody ? s.signedInBody : s.body, ...cue }], { storage, onEnd: () => anchor.remove() });
      return;
    }
  };
  (async () => {
    await dayOpened?.catch(() => {});
    if (!session) await fetchPass();
    await new Promise((resolve) => (mapReady ? resolve() : mapReadyHooks.push(resolve)));
    openedEmpty = !arrived && !saved && !plan.start && !plan.end && !plan.waypoints.length && !plan.path;
    // The first (rows) at once on the drive page's Show me how.
    if (DRIVE && new URLSearchParams(location.search).has("tour")) tipsBusyAt = 0;
    timer = setInterval(tick, 500);
    tick();
  })();
}

/// The map not under the panel, in the window's coordinates.
function openMapBox() {
  const box = map.getContainer().getBoundingClientRect();
  const left = Math.max(box.left, $("panel").getBoundingClientRect().right);
  return new DOMRect(left, box.top, Math.max(0, box.right - left), box.height);
}

/// A point on a great road in the open map, clear of what's over it (the
/// place pills, the key, the check, the map's buttons), the one nearest
/// its middle; null with none in view.
function greatRoadOnScreen() {
  if (!mapReady || !map.getLayer("good-roads-hit") || map.getZoom() < GOOD_ROADS_ZOOM) return null;
  const box = map.getContainer().getBoundingClientRect();
  const open = openMapBox();
  const over = ["place-bar", "legend", "bot-check", "layers", "toast", "click-menu"].map((id) => $(id)).filter((n) => n && !n.hidden && n.getClientRects().length).map((n) => n.getBoundingClientRect());
  const controls = map.getContainer().querySelector(".maplibregl-ctrl-top-right")?.getBoundingClientRect();
  if (controls) over.push(controls);
  const clear = (x, y) => x > open.left + 40 && x < open.right - 40 && y > open.top + 80 && y < open.bottom - 60 && !over.some((r) => x > r.left - 24 && x < r.right + 24 && y > r.top - 24 && y < r.bottom + 24);
  const mx = open.left + open.width / 2, my = open.top + open.height / 2;
  let best = null;
  for (const f of map.queryRenderedFeatures({ layers: ["good-roads-hit"] })) {
    const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const line of lines) {
      for (let i = 0; i < line.length; i++) {
        const at = [line[i], ...(i + 1 < line.length ? [[(line[i][0] + line[i + 1][0]) / 2, (line[i][1] + line[i + 1][1]) / 2]] : [])];
        for (const c of at) {
          const p = map.project(c);
          const x = p.x + box.left, y = p.y + box.top;
          if (!clear(x, y)) continue;
          const d = (x - mx) ** 2 + (y - my) ** 2;
          if (best && d >= best.d) continue;
          // Not under the route: the ring would point at their own line.
          if (map.queryRenderedFeatures([[p.x - 20, p.y - 20], [p.x + 20, p.y + 20]], { layers: ["route-line"] }).length) continue;
          best = { x, y, d };
        }
      }
    }
  }
  return best && { x: best.x, y: best.y };
}

/// A road from its guide. Signed in: a new plan with the road, and the one
/// before stays in Drafts. Signed out there are no drafts, so the road goes
/// into the route being planned (nothing lost), or is the plan when there's
/// none.
async function planRoad(slug) {
  if (typeof slug !== "string" || !slug) return;
  let road = catalogRoads.find((r) => r.s === slug);
  if (!road) {
    try {
      const response = await fetch("/drives/roads.json", { cache: "default" });
      const rows = response.ok ? await response.json() : [];
      road = Array.isArray(rows) ? rows.find((r) => r.s === slug) : null;
    } catch {
      // Not found, then.
    }
  }
  if (!road) return toast("That road couldn't be found.", true);
  if (session || saved) planAnother();
  driveWholeRoad(road);
}

// What the home page's front door sent along (assets/home.js handOff; the
// user, 2026-10-29): a link (Google Maps, Ride with GPS, a Carve drive), a
// GPX file's text, a start and destination as typed, or a spot clicked on its map. Kept in this tab's
// sessionStorage, never the address bar, and used once.
const HANDOFF_KEY = "carve.plan.handoff";

async function takeHandoff() {
  let handoff = null;
  try {
    handoff = JSON.parse(sessionStorage.getItem(HANDOFF_KEY) || "null");
    sessionStorage.removeItem(HANDOFF_KEY);
  } catch {
    return;
  }
  if (!handoff || !(Date.now() - handoff.at < 10 * 60 * 1000)) return;
  if (handoff.kind === "link" && handoff.url) return importLink(handoff.url);
  if (handoff.kind === "gpx" && handoff.text) return importFile(new File([handoff.text], handoff.name || "route.gpx"));
  // A spot clicked on the home page's map, as this map's own menu places one
  // (the user, 2026-11-04), seen the way the home page's map showed it.
  if (handoff.kind === "place") {
    if (!Number.isFinite(handoff.lat) || !Number.isFinite(handoff.lon) || !["start", "wp", "stop", "end"].includes(handoff.role)) return;
    const view = handoff.view;
    if (view && Number.isFinite(view.lat) && Number.isFinite(view.lon) && Number.isFinite(view.zoom)) map.jumpTo({ center: [view.lon, view.lat], zoom: view.zoom });
    return placeAt(handoff.role === "end" && loops() ? "wp" : handoff.role, { lat: round(handoff.lat), lon: round(handoff.lon) });
  }
  // A road's guide (Plan a drive on this road, board N7; DevOps 11/11).
  if (handoff.kind === "road") return planRoad(handoff.slug);
  if (handoff.kind !== "stops") return;
  // Each typed place becomes the search's best answer near the map; one it
  // can't find stays typed in its row, to search from there.
  const missed = [];
  for (const [role, query] of [["start", handoff.from], ["end", handoff.to]]) {
    if (!query) continue;
    // Already a place (the home page's start, from where the visitor is): placed as it is.
    if (typeof query === "object") {
      if (Number.isFinite(query.lat) && Number.isFinite(query.lon)) choosePlace(role, undefined, { name: query.name || "Start", lat: query.lat, lon: query.lon });
      continue;
    }
    try {
      // One search session per place, as the rows' typeahead has (attachSearch).
      const searchSession = crypto.randomUUID();
      const near = mapReady ? map.getCenter() : null;
      const found = (await planner("search", { query, session: searchSession, ...(near ? { near: { lat: near.lat, lon: near.lng } } : {}) })).places?.[0];
      if (!found) throw new Failure("");
      const place = Number.isFinite(found.lat) ? found : { ...(await planner("place", { id: found.id, session: searchSession })).place, name: found.name };
      choosePlace(role, undefined, place);
    } catch {
      missed.push([role, query]);
    }
  }
  missed.forEach(([role, query], i) => {
    const input = document.querySelector(`[data-focus="${role}"]`);
    if (!input) return;
    input.value = query;
    if (!i) { input.focus(); input.dispatchEvent(new Event("input")); }
  });
}

start();
