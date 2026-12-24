// Start a Club's words and rules (mockups StartClub1, StartClub2, ClubReady;
// the 2.0 app's NewClub and ClubReady): matching a name typed with Carve's
// club list, the look saved, the ready window's rows, and which part of
// /club/ an address asks for. Node-safe (app-start-words.test.mjs).

export const PRICE = "US $499";
/// The price from org-billing's or plans.js's cents.
export const priceWords = (cents) => (Number.isFinite(cents) && cents > 0 ? `US $${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}` : PRICE);

export const START = {
  name: "What’s your club called?",
  lead: "Your club’s first drive is free. No card needed.",
  rest: (price = PRICE) => `Every driver on your drives gets Carve Apex at no cost. After your first drive, Club is ${price} a year.`,
  claimHint: "Is this your club? Claim it instead of starting a new one.",
  taken: "This club is already on Carve. Ask its organizers for a link to join.",
  nameEmpty: "Add your club’s name.",
  emailHint: "Your club’s receipts come here. Its organizers can see this address.",
  emailEmpty: "Add an email address first.",
  emailBad: "That email doesn’t look right.",
  look: "Make it yours",
  lookLine: "Your club’s cover, logo and color show on its page, its drives and its buttons. You can change them later in Club settings.",
  login: "This account isn’t an organizer of a club yet. Start one below, or ask your club’s organizer to add you.",
};

/// The mockup's twelve colors, with the apps' own beside each: a club keeps
/// whichever it was given, and either shows its circle picked.
export const COLORS = [
  ["#6FD39A", "Carve green", "#6FD39A"], ["#2F6FE0", "Blue", "#2F6FD6"], ["#1E3A8A", "Navy", "#1E3A8A"], ["#B5132E", "Red", "#B3162B"],
  ["#7A1220", "Maroon", "#8F0E1E"], ["#E0561F", "Orange", "#E2561B"], ["#E0A030", "Gold", "#E0A12E"], ["#94761B", "Bronze", "#9C7A1C"],
  ["#0B5D1E", "Racing green", "#0B5D1E"], ["#8B6BD9", "Purple", "#8C6BD8"], ["#5B5B60", "Slate", "#5C5C62"], ["#D5DBDD", "Silver", "#D8DDE0"],
];
/// The check on a chosen circle: white, dark on one too pale for it (Silver).
export const checkInk = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 190 ? "#141815" : "#fff"; };
export const sameColor = ([hex, , app], color) => [hex, app].includes(String(color || "").toUpperCase());

/// A name folded for matching: lower case, no accents, "&" as "and", words only (club-names.js).
export const fold = (text) => String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
export const longEnough = (name) => fold(name).replace(/ /g, "").length >= 2;
const namesOf = (e) => [e.name, e.club_name ? `${e.club_name} ${e.name}` : ""].filter(Boolean).map(fold);

/// What stands under the name typed, from club_search's rows: a Carve club of
/// that exact name first ({ kind: "taken", mine }), else a catalog club or
/// chapter nobody has ({ kind: "claim" }), else null.
export function matchName(typed, rows = [], mine = new Set()) {
  if (!longEnough(typed)) return null;
  const want = fold(typed);
  const hits = rows.filter((e) => namesOf(e).includes(want));
  const taken = hits.find((e) => e.kind === "carve");
  if (taken) return { kind: "taken", entry: taken, mine: mine.has(taken.org_id) };
  const open = hits.find((e) => e.kind === "club" && e.club_id) || hits.find((e) => e.kind === "region" && e.club_id && e.region_id);
  return open ? { kind: "claim", entry: open } : null;
}
/// "Palo Alto, CA · already on Carve" (the mockup's words for a club in Carve's list).
export const matchLine = (m) => [m.entry.place, m.mine ? "your club" : "already on Carve"].filter(Boolean).join(" · ").replace(/^[a-z]/, (c) => c.toUpperCase());

/// An address of its own (0214: a stand-in reads as none), or why not.
export function emailProblem(email) {
  const v = String(email || "").trim();
  return !v ? START.emailEmpty : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) || /\.invalid$/i.test(v) ? START.emailBad : "";
}

/// org_create's arguments: a claim is a 'club' with the list's ids, anything else a 'group'.
export function createArgs(name, email, claim) {
  const linked = claim && claim.kind !== "carve" && claim.club_id ? claim : null;
  return { p_kind: linked ? "club" : "group", p_name: String(name).trim(), p_contact_email: email, p_club_id: linked?.club_id || null, p_region_id: linked?.region_id || null };
}
/// org_update's look: only what was chosen (a half-made club made again keeps the rest).
export function lookPatch({ color, logo, cover } = {}) {
  const patch = {};
  if (/^#[0-9a-f]{6}$/i.test(color || "")) patch.color = color.toUpperCase();
  if (logo) patch.logo_url = logo;
  if (cover) { patch.cover_url = cover; patch.cover_y = null; }
  return patch;
}

/// The window over a club's page: after Create, and wherever a plan is asked for.
export function readySheet(kind, { price = PRICE, owner = true, off = false, drive = "", made = false } = {}) {
  const buys = owner && !off;
  const next = [`Upgrade`, "plan every drive after it"];
  const then = ["Then", `${price} a year, renews until the owner cancels`];
  const base = { eyebrow: "CARVE CLUB", box: "What happens next", later: "Not Now", go: buys ? "Upgrade" : "",
    line: buys ? "" : off ? "Upgrade to plan your next drive." : "Ask your club’s owner to upgrade.",
    fine: buys ? `${price} a year. Renews each year until the club’s owner cancels.` : "" };
  const cap = (rows) => rows.map(([a, b]) => [a, b[0].toUpperCase() + b.slice(1)]);
  if (kind === "ready") return { ...base, title: "Your club is ready", sub: `First drive free, then ${price} a year`, box: "How your free drive works", later: "Do This Later", go: buys ? "Upgrade Now" : "",
    rows: [["Today", "Your club is ready"], ["First drive", "Free, no card needed"], ["After it", `${price} a year to keep planning drives`]] };
  if (kind === "none") return { ...base, title: made ? "Your club is ready" : "Upgrade to plan drives", sub: "You’ve used your free drive on another club already.",
    rows: cap([["Today", "your club is ready"], ["Upgrade", "plan its first drive"], then]) };
  if (kind === "lapsed") return { ...base, title: "Keep planning drives", sub: "Your Carve Club plan has ended. Upgrade to plan drives again.",
    rows: cap([["Ended", "your club’s Carve Club plan"], next, then]) };
  if (kind === "planned") return { ...base, title: "Keep planning drives", sub: "Your free drive is planned. Upgrade to plan more.",
    rows: cap([["Free", drive || "your club’s first drive"], next, then]) };
  return { ...base, title: "Keep planning drives", sub: "Your free drive is done. Upgrade to plan the next one.",
    rows: cap([["Done", ["your free drive", drive].filter(Boolean).join(", ")], next, then]) };
}
/// Which of them a club without a plan gets (orgs_mine's free_drive_state and had_plan).
export const readyKind = (org) => (org?.had_plan ? "lapsed" : org?.free_drive_state === "open" ? "ready" : org?.free_drive_state === "planned" ? "planned" : org?.free_drive_state === "none" || !org?.free_drive_state ? "none" : "keep");

export const FEATURES = [
  ["map", "Plan drives together", "Routes, stops, dates and meet times"], ["people", "Driving groups", "Put drivers in groups before the day"],
  ["eye", "Route Visibility", "Choose who sees the route, and when"], ["photo", "Drive albums", "Everyone’s photos in one place"],
  ["star", "Apex for every driver", "On all of your club’s drives"], ["link", "One link to share", "It opens in the app or on the web"],
];

/// What /club/'s address asks for, signed in (the mails', Stripe's and the
/// apps' addresses all come here). → { page, org, … }
export function clubRoute(search, { invite = false } = {}) {
  const q = new URLSearchParams(search);
  const org = q.get("org") || "";
  if (invite) return { page: "invite", org };
  if (q.has("paid") && org) return { page: "paid", org };
  if (q.has("customize") && org) return { page: "go", to: `/settings/?org=${encodeURIComponent(org)}&section=customize` };
  if (org) return { page: "club", org, then: q.has("ready") ? "ready" : q.has("pay") ? "pay" : q.has("startclub") ? "upgrade" : "" };
  if (q.has("add") || q.has("start") || q.has("login") || q.has("claim")) return { page: "start", claim: q.get("claim") || q.get("club") || "", login: q.has("login") };
  return { page: "mine", org: "" };
}
/// A claim's catalog id is a slug, nothing else.
export const isSlug = (s) => /^[a-z0-9][a-z0-9-]{0,95}$/.test(s || "");
