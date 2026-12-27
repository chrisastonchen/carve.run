// What's Club's after a club's first drive (Chris, 12/26): Preview Turns, new
// notes on a route, setting up driving groups, and a new date for a drive
// that's over. What's made already stays. Who has them, and the words of the
// window that says so (boards LockPlanner … PhoneLockTurns). Node-safe
// (club-lock-words.test.mjs).
import { PRICE, readyKind, readySheet } from "/assets/app-start-words.js?v=2b7b7e4c49";

/// An org of orgs_mine without them: no plan, and its free drive over or none
/// to have. One this can't tell about isn't locked.
const without = (org) => !["club", "group"].includes(org?.tier) && ["done", "none"].includes(org?.free_drive_state);
/// → null, they have the tools; { org } the club that needs its plan, or
/// { org: null }, no club yet. `id`: the club it's for (a drive's), else any
/// club they organize will do.
export function lockOf(orgs, id = "") {
  const mine = (orgs || []).filter((o) => o?.role !== "member" && o?.kind !== "solo");
  if (id) {
    const org = mine.find((o) => String(o.id).toLowerCase() === String(id).toLowerCase());
    return org && without(org) ? { org } : null;
  }
  if (mine.some((o) => !without(o))) return null;
  return { org: mine.find((o) => o.owner) || mine[0] || null };
}

/// The window's six, each with its icon.
export const TOOLS = [
  ["turn", "Preview Turns", "Hear every turn before the day"], ["pencil", "Notes on the route", "Where to park, where to regroup"],
  ["people", "Driving groups", "Put drivers in groups before the day"], ["eye", "Route Visibility", "Choose who sees the route, and when"],
  ["photo", "Drive albums", "Everyone’s photos in one place"], ["star", "Apex for every driver", "On all of your club’s drives"],
];
export const LOCKED = {
  turns: { title: "Preview every turn", sub: "See and fix what drivers will hear, before the day.", map: "/assets/lock-turns.jpg?v=fadae38081" },
  notes: { title: "Leave notes on the route", sub: "Where to park, where to regroup. Drivers get them on the way.", map: "/assets/lock-notes.jpg?v=e9a5428988", note: "Regroup here. Restrooms on the left." },
  groups: { title: "Set up driving groups", sub: "Put drivers in groups, each with a Lead and a Sweep." },
  reuse: { title: "Keep planning drives", sub: "This drive is over. Upgrade to give it a new date." },
};

/// The window for `tool`: with no club, how to start one; else what readySheet
/// says of the club's plan, under the tool's own title.
export function lockSheet(tool, org, { price = PRICE, owner = true, off = false, drive = "" } = {}) {
  const { title, sub, map = "", note = "" } = LOCKED[tool];
  if (!org) {
    return { title, sub, map, note, eyebrow: "CARVE CLUB", box: "How it works", later: "Not Now", go: "Start a Club", line: "", fine: "",
      rows: [["Today", "Start your club, free"], ["First drive", "Free with every Club tool, no card needed"], ["After it", `${price} a year to keep planning drives`]] };
  }
  const s = readySheet(readyKind(org), { price, owner, off, drive: org.free_drive?.name || "" });
  return { ...s, title, map, note, sub: tool === "reuse" && drive ? sub.replace("This drive", () => drive) : sub, eyebrow: map ? `Carve Club for ${org.name}`.toUpperCase() : s.eyebrow };
}
