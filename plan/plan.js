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
} from "./route-wire.js?v=9";
import { fitRoad, isOnRoute, level, lineOf, roadPoints, routedVerdict, wholeRoad } from "./good-roads.js?v=11";
import { addPins } from "/assets/events.js?v=b133592880";
import { closures, closureTitle, closureWords } from "./closures.js?v=6";
import { initGroup } from "./group.js?v=15";
import { initDraftsEntry } from "./drives-list.js?v=2";
import { initDriveDay } from "./drive-day.js?v=14";
import { breakLine, clock, legLine, scheduleOf, stayChoices } from "./schedule.js?v=5";
import { figureNodes } from "./figures.js?v=1";
import { CLUB_V2 } from "./club-flags.js?v=6";
import { ALONG_TABS, alongCard } from "./stops.js?v=3";
import { initSuggest } from "./suggest.js?v=20";
import { WORDS as NOTE_WORDS, editNote, markerKey, markerNotesOf, mergeNotes, notesToSend, presentKeys, reversedNotes } from "./marker-notes.js?v=4";
import { fitTo } from "./fit.js?v=1";
import { drawRoadNames, stretches } from "/assets/road-names.js?v=45fdbd4cb0";
import { foldCopies, partOf } from "/assets/saved-words.js?v=5184469614";
import { drivePath } from "/assets/drive-words.js?v=449171fdf9";
import { initPills } from "./place-pills.js?v=17";
import { initLayers } from "./layers.js?v=2";
import { initDraftsSync } from "./drafts-sync.js?v=3";
import { alongLine, insertionIndex, meters } from "./slots.js?v=2";
import { climbText } from "/assets/time-words.js?v=051422b3e1";
import { PHONE, actionSheet, initPhoneChoice, initPhoneSheet, initRowDrag } from "./phone.js?v=5";
import { CLUB_STEPS, STEPS, TOUR_KEY, showTips, tipKey, unseen } from "./tour.js?v=5";

// The route, impossible to miss (Chris, 11/15: thin white and blue melted
// into the tan roads near Saratoga): a vivid blue core in a dark casing,
// both wider as the map zooms in; under the labels, over every road.
const ROUTE_BLUE = "#2F8CFF";
const ROUTE_CASING = "#0A2B5C";
const ROUTE_WIDTH = ["interpolate", ["exponential", 1.4], ["zoom"], 5, 3.5, 10, 5.5, 13, 7.5, 16, 11, 19, 16];
const ROUTE_CASING_WIDTH = ["interpolate", ["exponential", 1.4], ["zoom"], 5, 6.5, 10, 9, 13, 12, 16, 16.5, 19, 23];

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
// A club drive's day is dark either way, its map too (index.html's html.night; club flow mock v11).
const LIGHT_DEVICE = !document.documentElement.classList.contains("night") && !window.matchMedia("(prefers-color-scheme: dark)").matches;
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
const DRIVE = (() => {
  const q = new URLSearchParams(location.search);
  const id = q.get("drive");
  return !GROUP && id && /^[0-9a-f-]{36}$/i.test(id) ? { id, day: Math.max(1, parseInt(q.get("day"), 10) || 1) } : null;
})();
/// An older route for a club's library (0146, phase 2): /plan/?library=<club>
/// opens on Import; saved, it's added to the club's routes and back to the club.
const LIBRARY = (() => {
  const id = new URLSearchParams(location.search).get("library");
  return !GROUP && !DRIVE && id && /^[0-9a-f-]{36}$/i.test(id) ? id.toLowerCase() : null;
})();
const DRAFT_KEY = GROUP ? "carve.group.plan" : DRIVE ? `carve.drive.${DRIVE.id}.${DRIVE.day}` : LIBRARY ? `carve.library.${LIBRARY}` : "carve.plan.draft";
const SESSION_KEY = "carve.plan.session";
const PENDING_SAVE_KEY = "carve.plan.pending-save";
const PENDING_EDIT_KEY = "carve.plan.pending-edit";
const OAUTH_STATE_KEY = "carve.plan.oauth-state";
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
const typingInRows = () => document.activeElement?.tagName === "INPUT" && !!document.activeElement.closest("#rows");
function rowsAfterTyping() {
  if (!rowsWaiting || typingInRows()) return;
  rowsWaiting = false;
  renderRows();
}

let draftTimer = 0;
/// A club day left without its changes: nothing kept after that.
let dayLeft = false;
function saveDraft() {
  clearTimeout(draftTimer);
  if (dayLeft) return;
  draftTimer = setTimeout(() => store.set(DRAFT_KEY, { plan, saved, draftId }), 250);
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
      store.set(DRAFT_KEY, { plan, saved, draftId });
    },
  });
}

// ── network ──────────────────────────────────────────────────────────

class Failure extends Error {}

/// The planner, as this planner: their account when signed in, otherwise
/// a guest with this hour's pass (fetched again once if it's turned down).
async function planner(action, body = {}, retried = false) {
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
  if (data.needsPass && !retried) {
    guestPass = null;
    store.remove(PASS_KEY);
    if (await fetchPass()) return planner(action, body, true);
    openAccount("choose", { saving: false });
    throw new Failure("Couldn't check this browser. Sign in to keep planning. It's free.");
  }
  // Turned away while signed in: refresh once and ask again before asking
  // them to sign in.
  if (data.signIn && token && response.status === 401 && !retried) {
    if (await accessToken({ force: true })) return planner(action, body, true);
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
    method,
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
    slots: () => [...$("rows").querySelectorAll('li[data-role="waypoint"], li[data-role="end"]')].map((li) => [li, li.dataset.role === "end" ? plan.waypoints.length : Number(li.dataset.index)]),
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
    root.classList.toggle("phone", phone);
    if (phone) nameBox.append(...named);
    else $("save").before(...named);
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
  if (narrow.matches && !DRIVE && !GROUP) initPhoneChoice({ gate: document.querySelector(".phone-gate"), store, onBrowser: () => sheet.set("half") });
}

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
    map.addSource("route", { type: "geojson", data: emptyLine() });
    map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ROUTE_CASING, "line-width": ROUTE_CASING_WIDTH } }, firstLabel);
    map.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ROUTE_BLUE, "line-width": ROUTE_WIDTH } }, firstLabel);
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
  map.getSource("route").setData(line.length >= 2
    ? { type: "Feature", geometry: { type: "LineString", coordinates: line }, properties: {} }
    : emptyLine());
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
  $("options-btn").classList.toggle("on", (plan.style || "balanced") !== "balanced" || (plan.avoids || []).length > 0);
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
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeOptions({ focus: true }); });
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
let driveSaving = false;
// The day's route as it opened (its payload, less what saving stamps or the
// planner fills in by itself): Done saves only when it's different. Null:
// changes kept from before, so there's something to save.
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
  const day = initDriveDay({
    ids: DRIVE, $, el, rpc,
    userId: () => session?.user?.id || null,
    // What the planner doesn't make but the day's route has (its photo, its
    // maker, an app's leave time) kept through a save: a route moved onto
    // the day from someone's saved routes is still theirs (Chris, 11/25).
    planFromPayload: (payload) => ({ ...planFromPayload(payload, "your drive"), kept: keptFrom(payload) }),
    hasDraft: () => !!store.get(DRAFT_KEY)?.plan,
    loadPlan: (next) => {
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
      for (const spot of [plan.start, plan.end]) if (spot && !spot.label) nameSpot(spot);
    },
    done: (href) => driveDone(href, true),
  });
  try {
    const got = await day.load();
    driveDay = day;
    // The day's route's marker notes (yours, or another organizer's).
    loadMarkerNotes(plan.token || plan.driveRoute?.token);
    // The drive page's Import a route (Chris, 11/25; &import) and a day's
    // Replace route ▾ Plan a new route (&new): the day opens empty, on Import
    // or on Plan, whatever route or start it would have had. Done with
    // nothing made changes nothing; one made is a new route on the day.
    // Changes kept from before stay as they are.
    // They win over changes kept from before (Chris, 11/25 night: Import
    // opened on Plan, a visit's draft kept in its place).
    const fresh = new URLSearchParams(location.search);
    const empty = fresh.has("import") || fresh.has("new");
    if (empty) {
      settle();
      plan = { ...blankPlan(), name: "", leaveAt: plan.leaveAt };
      if (fresh.has("import")) startMode = "import";
    }
    // Nothing to show yet: the club's area, else this browser's, else US West.
    if (!plan.start && !plan.end && !plan.path) openNear(got.near || (await browserSpot()));
    driveBaseline = got.kept && !empty ? null : driveKey();
    if (got.kept && !empty) toast("Your changes to this day are back. Save route saves them.");
  } catch (failure) {
    toast(failure.message || "Couldn't open this drive.", true);
  }
  render();
  if (startMode === "import") setStartMode("import");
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
/// where it goes once the username is claimed.
let driveAfterName = null;
/// Exit without saving? Yes goes to `to`. → false: not saved.
let exitTo = null;
function askExit(to) {
  exitTo = to;
  $("exit-dialog").returnValue = "";
  $("exit-dialog").showModal();
  return false;
}
function exitDay(to) {
  dayLeft = true;
  clearTimeout(draftTimer);
  store.remove(DRAFT_KEY);
  location.href = to;
}
/// `leaving`: ‹ or a day pill, which may go without saving when there's no line to save (asked).
async function driveDone(href = driveDay?.back(), leaving = false) {
  if (!driveDay || driveSaving) return;
  // Places of theirs with no line yet (not a day that opened without one, as
  // it was) are a change like any other: the line first. One place alone, on
  // a day with no route, can't have one: nothing to save.
  const unlined = !plan.path && !!(plan.start || plan.end || plan.waypoints.length) && (driveBaseline !== "" || history.back.length > 0);
  const hadRoute = driveBaseline || plan.id || plan.driveRoute;
  if (unlined && (routable() || hadRoute)) {
    if (!(await lineReady(leaving && href)) || driveSaving) return;
  }
  const unchanged = driveBaseline !== null && driveKey() === driveBaseline;
  if (!plan.path || (unchanged && plan.elevationProfile)) {
    // Nothing to save: no draft left behind either. A day left empty (Start
    // over, then back) keeps its route, and opens on it next time (Chris,
    // 11/25 night: Edit route opened blank, the day's route unchanged).
    // Its markers' notes changed alone still go to its route.
    const id = plan.id || plan.driveRoute?.id;
    if (plan.path && id && !(await syncMarkerNotes(id))) return;
    return exitDay(href);
  }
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
  busy(true, "Saving…");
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
    const out = await saveGroupRoute(plan);
    await driveDay.setRoute(out);
    if (!(await syncMarkerNotes(out.route_id))) return;
    clearTimeout(draftTimer);
    store.remove(DRAFT_KEY);
    location.href = href;
  } catch (failure) {
    toast(saveFailureText(failure), true, { stay: true });
    $("save").disabled = false;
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
  $("leave-btn").addEventListener("click", () => ($("leave").hidden ? openLeave($("leave-btn")) : closeLeave()));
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
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeLeave({ focus: true }); });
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
  const spot = { id: newUUID(() => crypto.randomUUID()), lat: place.lat, lon: place.lon, label: clip(place.name, MOST_LABEL_CHARACTERS), type };
  edit(() => plan.waypoints.splice(bestSlot(spot), 0, spot));
  toast(`${spot.label} is a stop now.`);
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
  const where = s ? [[point.x - s, point.y - s], [point.x + s, point.y + s]] : point;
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
  const road = event && !saved ? roadAt(event.point) : null;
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
    const marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([point.lon, point.lat]).addTo(map);
    el.addEventListener("mouseenter", () => showPinTip(point, kind, label, marker));
    el.addEventListener("mouseleave", hidePinTip);
    // A click (not a drag) on the pin: its note.
    let dragged = false;
    marker.on("dragstart", () => { dragged = true; });
    el.addEventListener("click", (e) => { e.stopPropagation(); if (dragged) { dragged = false; return; } openMarkerNote(role, point); });
    marker.on("dragstart", hidePinTip);
    marker.on("dragend", () => {
      const { lng, lat } = marker.getLngLat();
      edit(() => onMove(round(lat), round(lng)));
      if (kind === "stop" || kind === "start" || kind === "dest") nameSpot(point);
    });
    pins.push(marker);
  };
  if (plan.start) add(plan.start, "start", "", (lat, lon) => Object.assign(plan.start, { lat, lon, label: plan.start.label }), "Start: drag to move");
  plan.waypoints.forEach((w, i) => add(w, w.type === "stop" ? "stop" : "wp", labels[i], (lat, lon) => Object.assign(w, { lat, lon, road: null, ...(w.type === "stop" ? {} : { label: null }) }), w.type === "stop" ? "Stop: drag to move" : "Waypoint: drag to move"));
  if (plan.end && !loops()) add(plan.end, "dest", "", (lat, lon) => Object.assign(plan.end, { lat, lon }), "Destination: drag to move");
}

const round = (n) => Math.round(n * 1e6) / 1e6;

/// Over a pin: what it is, its place, a stop's stay, and that it moves.
function showPinTip(point, kind, label, marker) {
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
  if (!mapReady || !plan.path?.geometry?.length || !plan.roads?.length) return;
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

let menuAt = null;
let pressedAt = 0;
function onMapClick(event, { press = false } = {}) {
  if (saved) return;
  // The finger lifting after a long press isn't a tap that closes its menu.
  if (!press && Date.now() - pressedAt < 800) return;
  // A click away from an open menu only closes it.
  if (!$("click-menu").hidden) return closeClickMenu();
  // A phone's tap pans and picks out, and its long press is the menu; but a
  // tap on a great road opens it too, the road first (Chris, 11/16: he
  // tapped Skyline to add it and nothing came).
  if (document.documentElement.classList.contains("phone") && !press && !roadAt(event.point)) return;
  const { lng, lat } = event.lngLat;
  menuAt = { lat: round(lat), lon: round(lng) };
  // The marks the rows use: flags for the ends, the next letter or number.
  // Theirs is the one the new point will have: between 3 and 4 it's the new 4,
  // not one past the last (Chris, 12/23).
  const slot = slotFor(menuAt);
  const markOf = (type) => markerLabels([...plan.waypoints.slice(0, slot.index), { type }])[slot.index];
  // Always in this order; the likeliest lit (the user, 2026-10-29).
  const choices = [
    { key: "start", label: "Start here", icon: `<span class="badge start">${MARKS.start}</span>` },
    { key: "wp", label: "Add a waypoint", icon: `<span class="badge wp">${markOf("marker")}</span>` },
    { key: "stop", label: "Add a stop", icon: `<span class="badge stop">${markOf("stop")}</span>` },
  ];
  if (!loops()) choices.push({ key: "end", label: "End here", icon: `<span class="badge dest">${MARKS.dest}</span>` });
  const likeliest = !plan.start ? "start" : !plan.end && !loops() ? "end" : "wp";
  const menu = $("click-menu");
  menu.innerHTML = "";
  const item = (html, onPick, className = "") => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "menuitem");
    if (className) button.className = className;
    button.innerHTML = html;
    button.addEventListener("click", () => {
      closeClickMenu();
      onPick();
    });
    menu.append(button);
    return button;
  };
  // On one of Carve's drives: the road first, then what to do here.
  const point = event.point;
  const road = roadAt(point);
  menu.classList.toggle("with-road", !!road);
  if (road) menu.append(roadHeader(road));
  let lit = null;
  for (const choice of choices) {
    const button = item(`${choice.icon}<span>${choice.label}</span>`, () => placeAt(choice.key, menuAt, slot));
    if (choice.key === likeliest) (lit = button).classList.add("on");
  }
  for (const choice of group?.menuChoices() || []) {
    const at = menuAt;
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
  const box = map.getContainer().getBoundingClientRect();
  menu.hidden = false;
  const width = menu.offsetWidth, height = menu.offsetHeight;
  // Beside the spot, kept on the map.
  menu.style.left = `${point.x + 18 + width <= box.width - 8 ? point.x + 18 : Math.max(8, point.x - 18 - width)}px`;
  menu.style.top = `${Math.max(12, Math.min(point.y - (road ? 160 : 110), box.height - height - 12))}px`;
  $("road-hover").hidden = true;
  tempPin?.remove();
  tempPin = new maplibregl.Marker({ element: pinElement("temp", "") }).setLngLat([lng, lat]).addTo(map);
  (lit || menu.querySelector("button")).focus();
}

function closeClickMenu() {
  $("click-menu").hidden = true;
  tempPin?.remove();
  tempPin = null;
}

function placeAt(kind, at, slot = null) {
  const spot = { id: newUUID(() => crypto.randomUUID()), lat: at.lat, lon: at.lon, label: null };
  if (kind === "start") edit(() => (plan.start = spot));
  else if (kind === "end") edit(() => (plan.end = spot));
  else {
    if (plan.waypoints.length >= MAX_WAYPOINTS) return toast(`A route holds up to ${MAX_WAYPOINTS} stops and waypoints.`, true);
    let type = kind === "stop" ? "stop" : "marker";
    if (type === "stop" && stopCount() >= MAX_STOPS) {
      type = "marker";
      toast(`A route has up to ${MAX_STOPS} stops, so this is a waypoint.`);
    }
    edit(() => plan.waypoints.splice(bestSlot(spot, slot), 0, { ...spot, type }));
  }
  if (kind !== "wp") nameSpot(spot);
}

/// Where a new point goes (Product's E3-6, Chris's E2E 11/30): by its place
/// along the drawn route within 500 m of it, else where it adds the least
/// distance (then its order is a guess: the order tip's cue). Its row lights
/// up once drawn.
let slotGuess = null;
let flashId = null;
/// A leg's Add a stop (E3-7): its place goes in that leg, between its two points.
let legSlot = null;
function slotFor(p) {
  const at = insertionIndex({ start: plan.start, waypoints: plan.waypoints, end: loops() ? plan.start : plan.end, line: plan.path?.geometry }, p);
  return { ...at, order: orderNow() };
}
const orderNow = () => [plan.start, ...plan.waypoints, plan.end].map((w) => (w ? `${w.id}@${w.lat},${w.lon}` : "")).join("|");
/// `said`: the place the map's menu showed; kept unless the order changed since.
function bestSlot(p, said = null) {
  let { index, guess } = said?.order === orderNow() ? said : slotFor(p);
  if (legSlot) {
    index = Math.min(legSlot.hi, Math.max(legSlot.lo, index));
    guess = false;
    legSlot = null;
  }
  slotGuess = guess;
  flashId = p.id;
  return index;
}

/// A place clicked on the map gets a name to show in the list.
async function nameSpot(spot) {
  try {
    const { name, town } = await planner("reverse", { at: { lat: spot.lat, lon: spot.lon } });
    const target = [plan.start, plan.end, ...plan.waypoints].find((p) => p && p.id === spot.id);
    if (target && name) {
      target.label = clip(name, MOST_LABEL_CHARACTERS);
      if (town) target.town = town;
      else delete target.town;
      changed({ keepTyping: true });
    }
  } catch {
    // Unnamed is fine: the row says what it is.
  }
}

/// The start's and destination's towns, for the drive's name: looked up
/// once for an end that came without one (a Google link's, an import's).
function findTowns() {
  for (const end of [plan.start, plan.end]) {
    if (!end || end.town || end.townAsked) continue;
    end.townAsked = true;
    planner("reverse", { at: { lat: end.lat, lon: end.lon } })
      .then(({ town }) => {
        if (!town) return;
        end.town = town;
        changed({ keepTyping: true });
      })
      .catch(() => {});
  }
}

// ── routing ──────────────────────────────────────────────────────────

let routeTimer = 0;
let routeAsk = 0;
/// The ask that's out for the plan as it is (→ why it failed), else null.
let routing = null;
const askRoute = () => (routing = route());
function scheduleRoute() {
  clearTimeout(routeTimer);
  // An ask still out is for the places as they were: its line isn't this plan's.
  routeAsk++;
  routing = null;
  plan.path = null;
  plan.roads = [];
  drawRoute();
  renderFigures();
  if (!routable()) return;
  routeTimer = setTimeout(askRoute, ROUTE_DELAY_MS);
}

async function route() {
  clearTimeout(routeTimer);
  const ask = ++routeAsk;
  const open = openEnded();
  const end = loops() ? plan.start : open ? plan.waypoints[plan.waypoints.length - 1] : plan.end;
  const via = open ? plan.waypoints.slice(0, -1) : plan.waypoints;
  try {
    const result = await planner("route", {
      start: { lat: plan.start.lat, lon: plan.start.lon },
      end: { lat: end.lat, lon: end.lon },
      waypoints: via.map((w) => ({ lat: w.lat, lon: w.lon })),
      // planner v6 (1.8): markers go to the router as via points, stops as stops
      waypointTypes: via.map((w) => (w.type === "stop" ? "stop" : "marker")),
      style: plan.style || "balanced",
      trip: plan.trip,
      avoids: plan.avoids || [],
    });
    if (ask !== routeAsk) return;
    plan.path = result.path;
    plan.roads = result.roads || [];
    nameWaypointsByRoad();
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
  for (const w of repeated) {
    if (townAsks >= 8) return;
    townAsks += 1;
    w.townAsked = true;
    planner("reverse", { at: { lat: w.lat, lon: w.lon } }).then(({ town } = {}) => {
      if (!town || !plan.waypoints.includes(w)) return;
      w.town = town;
      changed({ keepTyping: true });
    }).catch(() => {});
  }
}

/// A waypoint with no name of its own is called by the road it sits on.
function nameWaypointsByRoad() {
  const line = plan.path?.geometry;
  if (!line?.length || !plan.roads?.length) return;
  for (const w of plan.waypoints) {
    if (w.label || w.type === "stop") continue;
    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < line.length; i += 1) {
      const d = (line[i][0] - w.lon) ** 2 + (line[i][1] - w.lat) ** 2;
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    const road = plan.roads.find((r) => r.from <= nearest && nearest <= r.to);
    w.road = road?.name || null;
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
  $("intro").hidden = begun;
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
  $("ctls").hidden = importing || !plan.start;
  if ($("ctls").hidden) { closeOptions(); closeLeave(); }
  syncOptions();
  syncLeave();
  // The figures, the name and Save are there from the start, Save greyed
  // until there's a route; "Sign up or log in" stays under them for a guest
  // (the user, 2026-10-29).
  $("foot").hidden = importing;
  $("join").hidden = !!session;
  $("trip").value = plan.trip;
  if (document.activeElement !== $("route-name")) $("route-name").value = plan.name || "";
  renderNotice();
  if (keepTyping && typingInRows()) rowsWaiting = true;
  else {
    rowsWaiting = false;
    renderRows();
  }
  renderFigures();
  renderClosures();
  drawRoute();
  drawPins();
  findTowns();
  // A drive's day: Done, back to the drive page, with or without a route.
  $("save").disabled = lineWaiting || (DRIVE ? !driveDay : !plan.path || libraryRefused);
  if (DRIVE) $("db-done").disabled = $("save").disabled;
  // One label for a club day and your own route (Chris, 11/15: was Done on a day).
  // A club drive's day: Save route, one click back to the drive page at
  // its day (Chris, 11/30; no Save window any more).
  $("save").textContent = DRIVE ? "Save route" : !plan.id ? "Save Route" : "Save changes";
  for (const hook of planHooks) hook();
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
  list.innerHTML = "";
  const labels = markerLabels(plan.waypoints);
  suggest?.changed();
  pills?.changed();
  // The Suggest links are off the rows (Chris, 11/29: they go with marker notes).
  // A club day's start is its meet place (Product's E2-1, Chris's E2E 11/30).
  list.append(placeRow({ role: "start", point: plan.start, placeholder: DRIVE ? "Meet place" : "Choose a start" }));
  // Under each marker's row, "Add note • Mile N" (Chris, 12/02): how far along the route it is.
  const line = plan.path?.geometry;
  const along = (p) => (p && line?.length > 1 ? alongLine(line, p).along : undefined);
  plan.waypoints.forEach((w, i) => list.append(placeRow({ role: "waypoint", point: w, index: i, label: labels[i], meters: along(w) })));
  // The point just added, lit up for a moment where it landed (E3-6).
  if (flashId) {
    const at = plan.waypoints.findIndex((w) => w.id === flashId);
    flashId = null;
    const li = at >= 0 && list.querySelector(`li[data-role="waypoint"][data-index="${at}"]`);
    if (li) {
      li.classList.add("just-added");
      requestAnimationFrame(() => li.scrollIntoView({ block: "nearest" }));
      setTimeout(() => li.classList.remove("just-added"), 1500);
    }
  }
  // Always there, even empty, so the list reads start, stops, destination
  // (the user, 2026-10-29).
  list.append(addRow());
  if (loops()) {
    const li = el("li", "row dest");
    li.append(markBadge("dest"), textCell(plan.trip === "outAndBack" ? "Back the same way to the start" : "Back to the start"));
    list.append(li);
  } else {
    list.append(placeRow({ role: "end", point: plan.end, placeholder: "Choose a destination", meters: along(plan.end) }));
  }
  if (DRIVE) scheduleRows(list);
  // The empty panel already says to search or click the map.
  $("rows-hint").hidden = plan.waypoints.length < 2 || startMode === "import";
  $("rows-hint").textContent = document.documentElement.classList.contains("phone") ? "Press and hold a row to move it." : "Drag a row to reorder.";
  if (focusAfterRender) {
    const target = list.querySelector(focusAfterRender);
    focusAfterRender = null;
    target?.focus();
  }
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
  const legNote = (li, i, lead = "") => {
    const leg = plan_.legs[i];
    if (!leg) return;
    li.append(el("div", "leg-next", `${lead}${legLine(leg, miles)}`));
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
      li.prepend(time(plan_.leave, "leave"));
      legNote(li, 0);
    } else if (role === "waypoint" && plan.waypoints[index]?.type === "stop") {
      const s = plan_.stops[stop];
      li.prepend(time(s.arrive, "arrive"));
      stop += 1;
      legNote(li, stop, s.stay ? `Leave ${clock(s.leave)} · ` : "");
    } else if (role === "end" || (li.classList.contains("dest") && !role)) {
      li.prepend(time(plan_.arrive, "arrive"));
    } else if (role !== "waypoint" && !li.classList.contains("suggest-row")) {
      // The add row keeps the column; a suggest line lines up with the fields by its own indent.
      // A waypoint has no clock and no empty column either (Chris, 12/02: no extra left indent).
      li.prepend(el("span", "clock"));
    }
  }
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

function rowName(point, role) {
  if (!point) return "";
  if (point.label) return point.label;
  if (role === "waypoint") return point.type === "stop" ? "Stop" : point.road || "Waypoint";
  return role === "start" ? "Start" : "Destination";
}

/// Under a marker's row: its note, or Add note (Chris, 11/30), then "• Mile N"
/// where it is on the route (Chris, 12/02; none for the start).
function noteLine(role, point, meters) {
  const text = plan.markerNotes?.[markerKey(role, point)] || "";
  const b = el("button", `linkish row-note${text ? " has" : ""}`, text || NOTE_WORDS.add);
  b.type = "button";
  b.addEventListener("click", () => openMarkerNote(role, point));
  const sub = el("div", "row-sub");
  sub.append(b);
  if (Number.isFinite(meters)) sub.append(el("span", "row-mile", `• ${mileWords(meters)}`));
  return sub;
}

/// "Mile 15" ("Km 24" in kilometres), from the start along the route.
function mileWords(meters) {
  return miles ? `Mile ${Math.round(meters / 1609.344)}` : `Km ${Math.round(meters / 1000)}`;
}

/// A marker's note, in its window; kept on the plan (Undo has it), sent when
/// the route is saved.
async function openMarkerNote(role, point) {
  if (!point) return;
  const key = markerKey(role, point);
  if (!key) return;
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
  if (role === "start") li.append(markBadge("start"));
  else if (role === "end") li.append(markBadge("dest"));
  else li.append(el("span", `badge ${point.type === "stop" ? "stop" : "wp"}`, label));

  const cell = el("div", "cell");
  const wrap = el("span", "input-wrap");
  const input = el("input", `row-input${point ? "" : " empty"}`);
  input.type = "text";
  input.autocomplete = "off";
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
  // A placed marker's note line (Chris, 11/30).
  if (point && (point.lat != null)) cell.append(noteLine(role, point, role === "start" ? undefined : meters));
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
    if (index > 0) items.push({ label: "Move up", run: () => move(index, index - 1) });
    if (index < plan.waypoints.length - 1) items.push({ label: "Move down", run: () => move(index, index + 1) });
  }
  items.push({ label: role === "waypoint" ? `Remove this ${point.type === "stop" ? "stop" : "waypoint"}` : role === "start" ? "Remove the start" : "Remove the destination", danger: true, run: () => removePoint(role, index) });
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
  li.append(el("span", "badge new", "+"));
  const cell = el("div", "cell");
  const line = el("div", "field-line");
  cell.append(line);
  li.append(cell);
  // A plain search field, like the start's and the destination's: a pick
  // becomes a waypoint, whose row then has the Stop/Waypoint dropdown; it
  // works before there's a start or a destination (the user, 2026-10-29).
  const wrap = el("span", "input-wrap");
  const input = el("input", "row-input empty");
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
    renderRows();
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
  const spot = { id: newUUID(() => crypto.randomUUID()), lat: place.lat, lon: place.lon, label: clip(place.name, MOST_LABEL_CHARACTERS), ...(place.town ? { town: place.town } : {}) };
  const settingUp = !routable();
  edit(() => {
    if (role === "start") plan.start = spot;
    else if (role === "end") plan.end = spot;
    else if (role === "waypoint") Object.assign(plan.waypoints[index], { lat: spot.lat, lon: spot.lon, label: spot.label, road: null });
    else {
      const type = addType === "stop" && stopCount() < MAX_STOPS ? "stop" : "marker";
      if (addType === "stop" && type !== "stop") toast(`A route has up to ${MAX_STOPS} stops, so this one is a waypoint.`);
      addType = "marker";
      plan.waypoints.splice(bestSlot(spot), 0, { ...spot, type });
    }
  });
  // Setting up the ends, the map goes to the place; after that, a place found
  // by search is only brought into view, at the zoom the planner chose. A
  // start with no destination yet: a few blocks around it (Chris, 11/10).
  if (mapReady && role === "start" && !plan.end) map.flyTo({ center: [spot.lon, spot.lat], zoom: START_ZOOM, padding: fitPadding(), duration: 800 });
  else if (mapReady && settingUp) map.easeTo({ center: [spot.lon, spot.lat], zoom: Math.max(map.getZoom(), 9), padding: fitPadding() });
  else if (mapReady && !inView(spot.lon, spot.lat)) map.easeTo({ center: [spot.lon, spot.lat], padding: fitPadding() });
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

function attachSearch(li, input, onPick, onLeave) {
  let timer = 0;
  let results = [];
  let active = 0;
  let list = null;
  let pins = [];
  let session = crypto.randomUUID();
  const original = input.value;
  const pick = async (suggestion) => {
    // Already placed (an answer from before suggestions): nothing to look up.
    if (Number.isFinite(suggestion.lat) && Number.isFinite(suggestion.lon)) return onPick(suggestion);
    try {
      const data = await planner("place", { id: suggestion.id, session });
      session = crypto.randomUUID();
      onPick({ ...data.place, name: suggestion.name });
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
  });
  li.addEventListener("dragend", () => {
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
/// (the destination's row: after the last one).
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
    move(from, slot > from ? slot - 1 : slot);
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
  // Ends with no name of their own: look them up for the list.
  if (!plan.start.label) nameSpot(plan.start);
  if (plan.end && !plan.end.label) nameSpot(plan.end);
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
  if (!payload) throw new Failure("That Carve link couldn't be found.");
  loadPayload(payload, "a Carve link");
}

/// What the planner doesn't make but a route of yours it edits had: its
/// photo and its maker (its note and leave time are the planner's own now).
function keptFrom(payload) {
  return {
    ...(payload.photo ? { photo: payload.photo } : {}),
    ...(payload.author ? { author: payload.author } : {}),
    // A time the app set (a 1.7 plan), carried as it was: the planner never
    // writes its own (private) time to the route.
    ...(Number.isFinite(payload.leaveAt) ? { leaveAt: payload.leaveAt } : {}),
  };
}

/// A Carve route, as the app saves it, as a plan.
function planFromPayload(payload, source) {
  const all = payload.allWaypoints?.length > (payload.waypoints?.length || 0) ? payload.allWaypoints : payload.waypoints || [];
  return {
    ...blankPlan(),
    name: payload.name || "",
    start: spotFrom(payload.start),
    end: payload.tripType === "roundtrip" ? null : spotFrom(payload.end),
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
    if (!row) throw new Failure("That route couldn't be found.");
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
    const rows = await rest(`/rest/v1/routes?id=eq.${id.toLowerCase()}&deleted_at=is.null&select=id,payload,shares(token,revoked_at)`);
    const row = rows?.[0];
    if (!row?.payload) throw new Failure("That route couldn't be found.");
    const payload = row.payload;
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
  if (!plan.path || libraryRefused) return;
  // One of Carve's drives, whole and untouched: never a copy (the user,
  // 2026-10-29). The web can't put a catalog road in Saved, so the planner
  // stays as it is and says how to make it your own (Product, 11/11).
  // Changed at all, it's the planner's own route.
  if (plan.fromRoad && plan.fromRoad.shape === roadShape()) {
    toast("Change the route to save your own copy, or plan it for a club.");
    return;
  }
  readyToSave();
  if (!session || !(await accessToken())) {
    store.set(DRAFT_KEY, { plan, saved, draftId, resume: true });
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
    await syncMarkerNotes(plan.id);
    saved = true;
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

/// Library mode's panel (QA, 11/27): it says it's adding to the club's
/// routes, and only the club's organizers may: anyone else is told so on
/// arrival, before any work, with nothing to import or save.
let libraryRefused = false;
async function startLibrary() {
  $("intro").querySelector("h1").textContent = "Add a route to the club's routes";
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
      $("intro").querySelector("h1").textContent = "Only the club's organizers can add routes";
      $("mode-note").textContent = club
        ? `Ask one of ${club.region_name || club.name}'s organizers to add it.`
        : "Ask one of the club's organizers to add it.";
      for (const id of ["tab-plan", "tab-import"]) $(id).hidden = true;
      document.documentElement.classList.add("library-refused");
      $("save").disabled = true;
      return;
    }
    $("intro").querySelector("h1").textContent = `Add a route to ${club.region_name || club.name}'s routes`;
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
  // N", never named by hand) takes the start → end name now.
  if (DRIVE && driveDay) {
    if (!plan.name || driveDay.isDayName(plan.name) || (plan.nameMade && plan.name === plan.madeName)) {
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

/// "Main Street, Ramona" is Ramona when a place stands for a whole end.
/// An end's town: the one it was found in, or (until that's known) its
/// name up to the first comma.
const town = (point) => point?.town || (point?.label ? point.label.split(",")[0].trim() : null) || null;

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
  const drive = foldCopies([{ id }], list).drives.get(id)?.[0]?.drive;
  if (!drive?.token) return;
  onDrive = drive;
  $("s-part").textContent = partOf(drive);
  $("s-part").href = drivePath(drive.token);
  $("s-part").hidden = false;
}

function showSaved() {
  $("plan-view").hidden = true;
  $("legend").hidden = true;
  pills?.shown(false);
  layers?.shown(false);
  $("saved-view").hidden = false;
  closeClickMenu();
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
  const list = $("along-list");
  list.innerHTML = "";
  const labels = markerLabels(plan.waypoints);
  const row = (badge, name) => {
    const li = el("li");
    li.append(badge, el("span", "", name));
    list.append(li);
  };
  if (plan.start) row(markBadge("start"), plan.start.label || "Start");
  plan.waypoints.forEach((w, i) => row(el("span", `badge ${w.type === "stop" ? "stop" : "wp"}`, labels[i]), w.label || (w.type === "stop" ? `Stop ${labels[i]}` : w.road || `Waypoint ${labels[i]}`)));
  if (loops()) row(markBadge("dest"), "Back to the start");
  else if (plan.end) row(markBadge("dest"), plan.end.label || "Destination");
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
  // Each stop goes in after the turn nearest to it.
  const stopsAfter = new Map();
  plan.waypoints.forEach((w, i) => {
    if (w.type !== "stop") return;
    let best = 0;
    let nearest = Infinity;
    turns.forEach((t, k) => {
      const d = meters({ lat: t.location.latitude, lon: t.location.longitude }, w);
      if (d < nearest) {
        nearest = d;
        best = k;
      }
    });
    if (!stopsAfter.has(best)) stopsAfter.set(best, []);
    stopsAfter.get(best).push({ label: labels[i], name: w.label || `Stop ${labels[i]}`, stay: w.stayMinutes });
  });
  let mile = 0;
  let rows = "";
  turns.forEach((t, k) => {
    const kind = k === 0 ? "start" : turnKind(t.text);
    rows += `<tr><td class="n">${k + 1}</td><td class="ic"><svg viewBox="0 0 24 24">${ARROWS[kind] || ARROWS.straight}</svg></td><td>${escapeHTML(t.text)}</td><td class="d">${t.arrives ? "" : `${(t.distanceMeters / unitMeters).toFixed(1)} ${unit}`}</td><td class="m">${(mile / unitMeters).toFixed(1)}</td></tr>`;
    for (const stop of stopsAfter.get(k) || []) {
      rows += `<tr class="stoprow"><td class="n"></td><td class="ic"><svg viewBox="0 0 24 24">${ARROWS.stop}</svg></td><td>Stop ${stop.label} · ${escapeHTML(stop.name)}${stop.stay ? ` · stay ${stayWords(Number(stop.stay))}` : ""}</td><td class="d"></td><td class="m">${((mile + t.distanceMeters) / unitMeters).toFixed(1)}</td></tr>`;
    }
    mile += t.distanceMeters;
  });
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

function oauth(provider) {
  store.set(DRAFT_KEY, { plan, saved, draftId, resume: true });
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
    return u.pathname + u.search;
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
  drafts?.render();
  if (saveAfterSignIn) await save();
}

function renderWho() {
  const signedIn = !!session;
  checkSmart();
  $("sign-in").hidden = signedIn;
  $("who").hidden = !signedIn;
  // "No account until you save" is for guests.
  if (signedIn) $("join").hidden = true;
  if (!signedIn) return;
  import("/assets/notify-bell.js?v=2a018e46b6").then((m) => m.mountBell()).catch(() => {});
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
function toast(message, bad = false, { stay = false } = {}) {
  const node = $("toast");
  node.textContent = message;
  node.classList.toggle("bad", bad);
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
  $("start-over").addEventListener("click", () => $("start-over-dialog").showModal());
  $("exit-dialog").addEventListener("close", () => { if ($("exit-dialog").returnValue === "exit") exitDay(exitTo); });
  $("start-over-dialog").addEventListener("close", () => {
    if ($("start-over-dialog").returnValue !== "clear") return;
    planAnother();
    if (mapReady) map.easeTo({ zoom: Math.min(map.getZoom(), 9) });
  });
  document.addEventListener("keydown", (event) => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName);
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !typing && !saved) {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
    if (event.key === "Escape") closeClickMenu();
    if (!$("click-menu").hidden && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      const items = [...$("click-menu").querySelectorAll("button")];
      const at = items.indexOf(document.activeElement);
      items[(at + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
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
    if (!file) return;
    if (!isGpxFile(file)) return toast("Only GPX files can be imported.", true);
    importFile(file);
  });
  window.addEventListener("dragend", dropOff);
  $("drop").addEventListener("click", dropOff);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("drop").hidden) dropOff(); });
  // A day saved: the drive page, on the next day without a route (E2-7).
  // A catalog road left as it came: save() turns it away with a word.
  $("save").addEventListener("click", () => {
    if (DRIVE) return driveDay && openSave(() => driveDone(driveDay && driveDay.saved()));
    if (!plan.path) return;
    if (plan.fromRoad && plan.fromRoad.shape === roadShape()) return save();
    openSave(save);
  });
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
  $("join-create").addEventListener("click", () => openAccount("choose", { saving: false, title: "Create an account" }));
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
    store.set(DRAFT_KEY, { plan, saved, resume: true });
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
  $("account").addEventListener("close", () => { if (!session) store.remove(PENDING_EDIT_KEY); });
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
      // A club day's Save that asked for the name: that save, now (E3-0).
      if (driveAfterName) {
        const href = driveAfterName;
        driveAfterName = null;
        renderWho();
        $("account").close();
        return driveDone(href);
      }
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
      return openAccount(nameStep(), { saving: false, title: "Sign in" });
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
  const draft = store.get(DRAFT_KEY);
  if (draft?.plan && draft.saved && !draft.resume) store.remove(DRAFT_KEY);
  else if (draft?.plan) {
    if (draft.resume) store.set(DRAFT_KEY, { plan: draft.plan, saved: draft.saved, draftId: draft.draftId || null });
    plan = { ...blankPlan(), ...draft.plan };
    saved = !!draft.saved;
    draftId = draft.draftId || null;
  }
  session = store.get(SESSION_KEY);
  if (!GROUP && !DRIVE && !LIBRARY) {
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
  const failed = readOAuthFailure();
  const cameBack = await readOAuthReturn().catch(() => false);
  // Signed in from another page (a route's plan): straight back to it, once
  // there's a username; without one, the username step sends them on.
  if (cameBack && signInReturn({ keep: true })) {
    if (await loadProfile().catch(() => null)) return location.replace(signInReturn());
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
  import("/assets/who.js?v=814f91f535").then(({ who }) => who()).then(({ state }) => {
    if (state === "club") $("pd-group-link").closest(".pd-group").hidden = true;
  }).catch(() => {});
  render();
  if (LIBRARY) await startLibrary();
  // A guest's check runs while they look at the map, not when they search.
  if (!session) fetchPass();
  if (failed) {
    openAccount("choose", { saving: false, title: "Sign in" });
    accountError(SIGN_IN_FAILED);
  } else if (cameBack && !profile && signInReturn({ keep: true })) {
    openAccount(nameStep(), { saving: false, title: "Sign in" });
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
      // profile; awaited, so the question below sees it).
      await save();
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
  } else if (location.hash === "#sign-in") {
    try { window.history.replaceState(null, "", "/plan/"); } catch {}
    if (!session) openAccount("choose", { saving: false, title: "Sign in" });
  }
  await takeHandoff();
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
  const list = DRIVE ? CLUB_STEPS : STEPS.filter((s) => s.key !== "map");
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
    note: () => plan.waypoints.length > 0 && $("rows").querySelector('li[data-role="waypoint"] .row-note') && { target: () => $("rows").querySelector('li[data-role="waypoint"] .row-note') },
    save: () => plan.waypoints.length > 0 && !!plan.path && seen(DRIVE ? "note" : "pills") && { target: () => [$("save"), $("db-done")].find(shown) || null },
  };
  const quiet = () => Date.now() - tipsBusyAt >= TIP_IDLE && !shown($("click-menu")) && !document.querySelector("ul.suggest, dialog[open], .tour-card");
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
          if (!best || d < best.d) best = { x, y, d };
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
