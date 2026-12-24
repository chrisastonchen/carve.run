// The join step (0143, phase 2; Chris 11/26): a club drive's day link, on
// a computer, to someone who isn't in the club yet: the drive (name, date,
// meet time) over the route, "Join <club> on Carve", and Join or Skip to
// the route. Phones hand off to the app (club-open.js), where joining
// happens. Members, organizers and past drives never see it (join_step
// says), and it shows once per drive in this browser (a local marker,
// never sent to Carve).
//
// The route always opens without an account (Chris's rule): the step is
// laid over a page that's already there, Skip and Escape close it, and any
// failure (no answer, an older server) shows no step at all. Join is never
// the default: the dialog itself takes the focus, so Enter does nothing.
// Signed out, Join signs in (or up) and comes back here, then joins.

import { forgetWho } from "/assets/who.js?v=776469678f";
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { ensureProfile } from "/assets/club-api.js?v=7bd1db9778";
import { count } from "/assets/site-events.js?v=a350325606";

const PHONE = "(max-width: 699px), (max-height: 560px)";
const PENDING = "carve.join.pending";
const seenKey = (drive) => `carve.join.seen.${drive}`;
export const JOIN_LINE = "See the club's drives and routes. Add and view your photos to the drive's album.";
export const JOIN_WORDS = {
  past: "This drive is over, so it can't be joined from here.",
  no_email: "Your account has no email address, so it can't join a club yet.",
  pending_invite: "You've been invited to organize this club. Accept the invite in your email.",
  sign_in: "Sign in to join.",
};

const store = {
  get: (k, s = localStorage) => { try { return s.getItem(k); } catch { return null; } },
  set: (k, v, s = localStorage) => { try { s.setItem(k, v); } catch {} },
  drop: (k, s = localStorage) => { try { s.removeItem(k); } catch {} },
};

async function call(name, body) {
  const token = await accessToken().catch(() => null);
  // Joining needs an account: signed out, straight to sign-in, nothing asked (QA W3).
  if (!token && name === "club_join") throw Object.assign(new Error("sign_in"), { code: "sign_in" });
  // Joining: a profile first, so the club never shows them blank (Product, 11/30).
  if (name === "club_join") await ensureProfile().catch(() => false);
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token || SUPABASE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(data?.message || "failed"), { code: data?.message });
  return { data, signedIn: !!token };
}

/// Join from a page's own button (the club page, carve.run/club/<token>):
/// club_join, or, signed out, sign in or up and back here (the join waits
/// in this tab, never in the URL). → the join's answer, or null while
/// signing in; throws with the refusal's code otherwise.
export async function joinOrSignIn(token) {
  try {
    const { data, signedIn } = await call("club_join", { p_token: token });
    if (!signedIn) throw Object.assign(new Error("sign_in"), { code: "sign_in" });
    count("Club Joined", { via: "club_page" });
    forgetWho(); // the bar's My Clubs ▾ with it (Chris 12/08)
    return data;
  } catch (failure) {
    if (failure.code !== "sign_in" && !/JWT|permission denied/i.test(failure.message || "")) throw failure;
    store.set(PENDING, token, sessionStorage);
    if (!window.carveSignIn?.({ join: true, returnTo: location.pathname + location.search })) {
      store.drop(PENDING, sessionStorage);
      throw Object.assign(new Error("Signing in isn't available here. Try again in a moment."), { code: "no_sign_in" });
    }
    return null;
  }
}

/// (0223, §8b) An Approval club's request, as its club page reads it (club_page's request: pending, declined
/// with again_after, or none), without asking; and Cancel Request. `orgId`: drive_view's org_id.
export async function requestState(orgId) {
  const { data } = await call("club_page", { p_org: orgId });
  return data?.role ? { state: "member" } : data?.request || { state: "none" };
}
export async function cancelRequest(orgId) {
  return (await call("club_request_cancel", { p_org: orgId })).data;
}

/// Whether a join for `token` waits (back from signing in), without taking it.
export const joinWaiting = (token) => store.get(PENDING, sessionStorage) === token;

/// Back from signing in: whether a join for `token` waits (taken once).
export function takePendingJoin(token) {
  const waiting = store.get(PENDING, sessionStorage) === token;
  if (waiting) store.drop(PENDING, sessionStorage);
  return waiting;
}

/// "Sat, Dec 12" and "8:00 AM", from the server's date and "HH:MM".
export const dayWords = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || "")
  ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }) : "");
export const timeWords = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  return m ? `${Number(m[1]) % 12 || 12}:${m[2]} ${Number(m[1]) < 12 ? "AM" : "PM"}` : "";
};
/// Text on the club's color: dark on a light one, white on a dark one (as club-look.js).
export function inkOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#0E1210";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#0E1210" : "#FFFFFF";
}

/// The club's name as its page sets it large: the region's, else its own.
export const clubName = (club) => club?.region_name || club?.name || "the club";

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/// The step's dialog. `words`: the day link's join step by default; the
/// drive page's cover screen passes its own (Chris, 11/30).
function dialog(step, words = null) {
  const club = step.club || {};
  const drive = step.drive || {};
  const dlg = el("dialog", "jn-dlg");
  dlg.setAttribute("aria-labelledby", "jn-h");
  dlg.tabIndex = -1;
  if (club.color) {
    dlg.style.setProperty("--jn", club.color);
    dlg.style.setProperty("--jn-ink", inkOn(club.color));
  }
  const top = el("div", "jn-top");
  const logo = el("span", "jn-logo");
  if (club.logo_url) {
    const img = el("img");
    img.alt = "";
    img.src = club.logo_url;
    logo.append(img);
  } else logo.textContent = clubName(club).charAt(0).toUpperCase();
  const when = [dayWords(drive.date), drive.meet ? `Meet ${timeWords(drive.meet)}` : ""].filter(Boolean).join(" · ");
  const about = el("div", "jn-drive");
  about.append(el("b", "", drive.name || "A club drive"), el("span", "", when));
  top.append(logo, about);
  const h = el("h2", "jn-h", words?.h ?? `Join ${clubName(club)} on Carve`);
  h.id = "jn-h";
  const line = el("p", "jn-line", words?.line ?? JOIN_LINE);
  const said = el("p", "jn-said");
  said.setAttribute("role", "status");
  const join = el("button", "jn-join", words?.join ?? "Join");
  join.type = "button";
  const skip = el("button", "jn-skip", words?.skip ?? "Skip to the route");
  skip.type = "button";
  const row = el("div", "jn-row");
  row.append(join, skip);
  dlg.append(top, h, line, row, said);
  if (words?.fine) dlg.append(el("p", "jn-line jn-fine", words.fine));
  return { dlg, h, line, said, join, skip, row };
}

function joined(ui, club) {
  ui.h.textContent = `You joined ${clubName(club)}`;
  ui.line.textContent = "Open Carve on your phone to see the club's drives and routes.";
  ui.join.remove();
  ui.skip.textContent = "Go to the route";
  ui.said.textContent = "";
  ui.dlg.focus();
}

/// Shows the step for this day link when it should; never throws.
export async function joinStep(token) {
  try {
    if (!token || window.matchMedia(PHONE).matches || typeof HTMLDialogElement === "undefined") return;
    const pending = store.get(PENDING, sessionStorage) === token;
    let step;
    try { step = (await call("join_step", { p_token: token })).data; } catch { return; }
    if (!step?.drive?.id) return;
    // Back from signing in to join: join now (once).
    if (pending) {
      store.drop(PENDING, sessionStorage);
      if (step.role) return; // already in the club
      const ui = dialog(step);
      document.body.append(ui.dlg);
      wire(ui, step, token);
      ui.dlg.showModal();
      ui.dlg.focus();
      await doJoin(ui, step, token);
      return;
    }
    if (!step.show || store.get(seenKey(step.drive.id))) return;
    store.set(seenKey(step.drive.id), "1");
    const ui = dialog(step);
    document.body.append(ui.dlg);
    wire(ui, step, token);
    ui.dlg.showModal();
    ui.dlg.focus();
  } catch {
    // The route is there already; no step.
  }
}

function wire(ui, step, token, onJoined = null) {
  const close = () => { ui.dlg.close(); ui.dlg.remove(); };
  ui.skip.addEventListener("click", close);
  // Escape skips; nothing on the keyboard joins.
  ui.dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  ui.join.addEventListener("click", () => doJoin(ui, step, token, onJoined && (() => { close(); onJoined(); })));
}

/// The drive page's cover screen (carve.run/drive/<token>; Chris, 11/30):
/// this step's dialog over the page, on any screen, for a guest, once per
/// drive in this browser: the drive, Sign up or Log in (joining the club,
/// through sign-in and back when signed out) or Continue as Guest. `step`:
/// { club, drive: { name, date, meet } } from drive_view; `words`: the
/// Final copy; `onJoined`: the page again, now a member's.
export async function coverStep(token, step, words, onJoined) {
  try {
    if (!token || typeof HTMLDialogElement === "undefined") return;
    const pending = store.get(PENDING, sessionStorage) === token;
    if (!pending && store.get(seenKey(token))) return;
    store.set(seenKey(token), "1");
    const ui = dialog(step, words);
    // The cover's line: above the buttons, full strength (Product's E6-1).
    ui.line.classList.add("jn-cover-line");
    ui.failed = words?.failed || null;
    document.body.append(ui.dlg);
    wire(ui, step, token, onJoined);
    ui.dlg.showModal();
    ui.dlg.focus();
    if (pending) {
      store.drop(PENDING, sessionStorage);
      await doJoin(ui, step, token, () => { ui.dlg.close(); ui.dlg.remove(); onJoined(); });
    }
  } catch {
    // The page is there already; no cover.
  }
}

async function doJoin(ui, step, token, onJoined = null) {
  ui.join.disabled = true;
  ui.said.textContent = "Joining…";
  try {
    const { data, signedIn } = await call("club_join", { p_token: token });
    if (!signedIn) throw Object.assign(new Error("sign_in"), { code: "sign_in" });
    count("Club Joined", { via: "drive_page" });
    forgetWho(); // the bar's My Clubs ▾ with it (Chris 12/08)
    if (onJoined) return onJoined();
    joined(ui, data?.club || step.club);
  } catch (failure) {
    ui.join.disabled = false;
    if (failure.code === "sign_in" || /JWT|permission denied/i.test(failure.message || "")) {
      // Sign in or up, back here, then join (the step shows again for it).
      store.set(PENDING, token, sessionStorage);
      ui.said.textContent = "";
      if (!window.carveSignIn?.({ join: true, returnTo: location.pathname + location.search })) {
        store.drop(PENDING, sessionStorage);
        ui.said.textContent = "Signing in isn't available here. Try again in a moment.";
      }
      return;
    }
    ui.said.textContent = JOIN_WORDS[failure.code] || ui.failed || "Couldn't join. Try again, or skip to the route.";
  }
}
