// The club pages' calls (club v2, 11/9 night): App Dev's RPCs and
// org-billing as the signed-in organizer, with failures said plainly.
// club-org.js (v1, behind CLUB_V2) keeps its own copy.

import { SUPABASE_KEY, SUPABASE_URL, SESSION_KEY, accessToken } from "/assets/carve-session.js?v=9a2cb34985";

export class Failure extends Error {}

/// Clubs one account can create (org_create, 0058; 5 on production, 11/15).
export const CLUBS_PER_ACCOUNT = 5;

export const WORDS = {
  sign_in: "Please sign in again.",
  not_admin: "Only the club's admins can change this.",
  not_organizer: "Only the club's organizers can do that.",
  organizer_cap: "Club has no room for more organizers.",
  not_owner: "Only the club's owner can change the plan and billing.",
  bad_input: "Something in that didn't work. Check it and try again.",
  not_found: "That wasn't found. It may have been deleted.",
  subscribed: "Your club already has a plan.",
  full: "You've added 20 photos, the most for one driver.",
  has_plan: "This club has a plan now, so it can't be deleted here. Cancel it in Club settings.",
  not_configured: "Plans can't be bought yet. Try again soon.",
  needs_plan: "This needs a plan. Start one in Club settings.",
  date_taken: "That day has a drive already.",
};

async function call(url, body, method = "POST", { orKey = false } = {}) {
  const token = (await accessToken().catch(() => null)) || (orKey ? SUPABASE_KEY : null);
  if (!token) throw Object.assign(new Failure(WORDS.sign_in), { code: "sign_in" });
  let response;
  try {
    response = await fetch(url, {
      method, cache: "no-store", // on Back a browser gives the last answer again, however old
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Failure("Couldn't reach Carve. Check the connection and try again.");
  }
  const data = await response.json().catch(() => null);
  // Carve no longer takes this sign-in (it ended while the page was open):
  // said as signing in again, so pages can offer Sign in (QA 11/23).
  if (response.status === 401) throw Object.assign(new Failure(WORDS.sign_in), { code: "sign_in" });
  if (!response.ok) {
    const code = data?.error || data?.message;
    if (code === "bad_input" && /the owner/.test(String(data?.details || data?.detail || ""))) throw Object.assign(new Failure("The club's owner can't be removed."), { code: "owner" });
    // At the club limit (QA 11/15): org_create counts the clubs an account
    // made (0058's "too many organizations", 5 on production) and says no
    // number, so the limit is named here.
    if (code === "bad_input" && /too many organizations/.test(String(data?.details || data?.detail || ""))) throw Object.assign(new Failure(`You can create up to ${CLUBS_PER_ACCOUNT} clubs.`), { code: "club_cap" });
    // The baseline's past pre-run date (drive_prerun_set, detail prerun_past).
    if (code === "bad_input" && /prerun_past/.test(String(data?.details || data?.detail || data?.hint || ""))) throw Object.assign(new Failure("Pick a pre-drive date from today on."), { code: "prerun_past" });
    // No drive in the past (0061, drive_day_put and drive_create): said as the form says it.
    const past = code === "bad_input" && /\b(day_past|meet_soon)\b/.exec(String(data?.details || data?.detail || data?.hint || ""));
    if (past) throw Object.assign(new Failure(past[1] === "day_past" ? "Pick a date from today on." : "Meet at least 30 minutes from now."), { code: past[1] });
    // One plan (Chris, 11/10): the server's limit (organizer_cap's details { limit, used }), no upgrade.
    if (code === "organizer_cap") {
      let limit = null;
      try { limit = JSON.parse(data?.details || "{}").limit ?? null; } catch {}
      if (limit != null) throw Object.assign(new Failure(`Club has room for ${limit} organizers.`), { code, details: data?.details });
    }
    throw Object.assign(new Failure(WORDS[code] || "Something went wrong. Try again."), { code, details: data?.details });
  }
  return data;
}

export const rpc = (name, body = {}) => call(`${SUPABASE_URL}/rest/v1/rpc/${name}`, body);
/// For a page opened by its link (the drive and club pages): signed in or
/// not, with the refusal's code (not_found) as rpc gives it.
export const linkRpc = (name, body = {}) => call(`${SUPABASE_URL}/rest/v1/rpc/${name}`, body, "POST", { orKey: true });
export const billing = (body) => call(`${SUPABASE_URL}/functions/v1/org-billing`, body);
/// The organizer invite email (App Dev's org-invite-send, 0094): {org_id, email}.
export const inviteSend = (body) => call(`${SUPABASE_URL}/functions/v1/org-invite-send`, body);
/// Rows into a table as the organizer (a duplicated drive's routes and shares).
export const insert = (table, rows) => call(`${SUPABASE_URL}/rest/v1/${table}`, rows);
/// Rows the organizer may read (RLS), e.g. their own routes' last saves.
export const select = (table, query) => call(`${SUPABASE_URL}/rest/v1/${table}?${query}`, null, "GET");
/// Rows the organizer may change (RLS): PATCH, e.g. their own route's note.
export const update = (table, query, row) => call(`${SUPABASE_URL}/rest/v1/${table}?${query}`, row, "PATCH");

/// A call anyone may make, signed out too (0100's invite preview), with the
/// site's key. → the answer, or null when it couldn't be asked.
export async function publicRpc(name, body = {}) {
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/// Signed in with a live token (the site's own session).
export async function signedIn() {
  return !!localStorage.getItem(SESSION_KEY) && !!(await accessToken().catch(() => null));
}

/// The signed-in account's email, from the stored session.
export function sessionEmail() {
  try { const e = JSON.parse(localStorage.getItem(SESSION_KEY) || "{}")?.user?.email || ""; return /\.invalid$/i.test(e.trim()) ? "" : e; } catch { return ""; }
}

/// The signed-in account's id, from the stored session.
export function sessionUserId() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "{}")?.user?.id || ""; } catch { return ""; }
}

/// A profile for a signed-in account that has none (Product, 11/30, after
/// Chris's E2E: Start a club, accepting an invite, Join; as the planner's
/// Save does), so others never see a blank: a username from the sign-in's
/// name (Google or Apple), one like it when taken; else "driver" and
/// digits. Never from the email: others see the username (DevOps, 11/30).
/// Nothing asked; → false when it couldn't (the action goes on anyway).
export async function ensureProfile() {
  const id = sessionUserId().toLowerCase();
  if (!id) return false;
  const has = async () => ((await select("profiles", `id=eq.${id}&select=id`)) || []).length > 0;
  try { if (await has()) return true; } catch { return false; }
  let meta = {};
  try { meta = JSON.parse(localStorage.getItem(SESSION_KEY) || "{}")?.user?.user_metadata || {}; } catch {}
  const name = String(meta.full_name || meta.name || "").trim().slice(0, 40);
  const base = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16);
  const digits = (n) => String(Math.floor(10 ** (n - 1) + Math.random() * 9 * 10 ** (n - 1)));
  const tries = base.length >= 3 ? [base, `${base.slice(0, 15)}2`, `${base.slice(0, 14)}${digits(4)}`] : [`driver${digits(5)}`, `driver${digits(5)}`, `driver${digits(6)}`];
  for (const username of tries) {
    try {
      await insert("profiles", { id, username, ...(name ? { display_name: name } : {}) });
      return true;
    } catch {
      // Taken, or made meanwhile (another tab): look, then the next.
      try { if (await has()) return true; } catch { return false; }
    }
  }
  return false;
}

export const $ = (id) => document.getElementById(id);

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/// The club pages' orgs: yours, organizers and admins only (members plan nothing).
export async function myOrgs() {
  return ((await rpc("orgs_mine")) || []).filter((o) => o.role !== "member");
}

/// An armed "Remove for good" goes back to "Remove" after a few seconds,
/// or when focus leaves it (QA, 11/27).
export function armReset(button, isArmed, disarm) {
  if (!isArmed) return;
  const back = () => { if (isArmed) { isArmed = false; disarm(); } };
  const timer = setTimeout(back, 4000);
  button.addEventListener("blur", () => { clearTimeout(timer); back(); }, { once: true });
  button.addEventListener("click", () => clearTimeout(timer), { once: true });
  queueMicrotask(() => button.focus({ preventScroll: true }));
}
