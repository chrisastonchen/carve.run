// Settings' words and rules (mockups SettingsAccount, SettingsClub,
// PhoneSettings; the 2.0 app's garage and Club settings): which section an
// address asks for, a car's name and what's wrong with it, the plan's row and
// an organizer's. No page here: scripts/plan-tests/app-settings-words.test.mjs.
import { billingLine, freeDrivePanel, onFreeDrive, trialStatus } from "/assets/club-words.js?v=e72691bedb";
import { APPS_2_0 } from "/plan/club-flags.js?v=8";
import { BY_TIER } from "/assets/plans.js?v=b09e29c7f1";

export const SETTINGS = {
  title: "Settings", account: "Account", club: "Club settings",
  signIn: { title: "Sign in to open Settings", line: "Your name, picture and garage, your emails, and the clubs you organize." },
  failed: "Couldn’t load your settings. Check your connection and try again.", again: "Try Again",
  push: APPS_2_0 ? "Push notifications are set in the Carve app." : "", // not in 1.7.8
  promo: "Promotional emails", promoLine: "News and offers from Carve. Club and drive emails are under Email notifications.",
  saved: "Saved", saving: "Saving…", notSaved: "Couldn’t save that. Try again.",
  bothNames: "Add your first and last name.",
  signOut: "Sign out", signOutAsk: "Sign out?", signOutLine: "Your routes stay on your account, ready when you sign in again.",
  noClub: "You don’t organize a club yet.",
};
/// Each email's name, in the order shown; the push ones are the app's.
export const EMAILS = [["join_requests", "Join requests"], ["invites_answered", "Invites answered"], ["request_answers", "Answers to your join requests"], ["drive_photos", "Drive photos"]];

const CLUB_PARTS = { plan: "plan", billing: "plan", contact: "contact", name: "contact", joining: "joining", search: "search", organizers: "organizers", members: "members", customize: "customize", look: "customize", delete: "delete", "route-visibility": "" };
const ACCOUNT_PARTS = { name: "name", picture: "picture", garage: "garage", notifications: "emails", emails: "emails", marketing: "promo", ...Object.fromEntries(EMAILS.map(([type]) => [type, "emails"])) };
/// Which tab, club and section an address asks for: today's addresses
/// (?org=, ?section=, #<section>, /profile/notifications/#<type>) too.
export function settingsRoute(search = "", hash = "") {
  const q = new URLSearchParams(search), org = q.get("org") || "";
  const asked = (q.get("section") || hash.replace(/^#/, "").split("&")[0] || "").toLowerCase();
  const own = (map) => (Object.hasOwn(map, asked) ? map[asked] : null);
  if (org || q.get("tab") === "club" || (own(CLUB_PARTS) !== null && own(ACCOUNT_PARTS) === null)) return { tab: "club", org, section: own(CLUB_PARTS) || "" };
  return { tab: "account", org: "", section: own(ACCOUNT_PARTS) || "" };
}

// ── The garage (the apps' Garage.swift) ──
export const CARS_MOST = 5;
export const MAKES = {
  car: [["Acura", "Alfa Romeo", "Aston Martin", "Audi", "BMW", "Chevrolet", "Dodge", "Ferrari", "Ford", "Genesis", "Honda", "Jaguar", "Lamborghini", "Lexus", "Lotus", "Maserati", "Mazda", "McLaren", "Mercedes-Benz", "MINI", "Mitsubishi", "Nissan", "Porsche", "Subaru", "Tesla", "Toyota", "Volkswagen"],
    ["Bentley", "Buick", "Cadillac", "Chrysler", "Fiat", "GMC", "Hyundai", "Infiniti", "Jeep", "Kia", "Land Rover", "Lincoln", "Lucid", "Polestar", "Ram", "Rivian", "Rolls-Royce", "Volvo"]],
  motorcycle: [["Aprilia", "BMW", "Ducati", "Harley-Davidson", "Honda", "Indian", "Kawasaki", "KTM", "MV Agusta", "Royal Enfield", "Suzuki", "Triumph", "Yamaha"],
    ["Benelli", "Buell", "Can-Am", "CFMOTO", "GasGas", "Husqvarna", "LiveWire", "Moto Guzzi", "Norton", "Ural", "Victory", "Zero"]],
};
export const GARAGE = {
  add: "+ Add a car", main: { car: "Your main car", motorcycle: "Your main motorcycle" }, edit: "Edit",
  none: "Add what you drive or ride", noneLine: "Up to five cars and motorcycles",
  addTitle: "Add a Vehicle", editTitle: "Edit Vehicle", remove: "Remove from Garage",
  photoFailed: "Couldn’t upload the photo. Check your connection and try again.",
  full: "Up to five cars and motorcycles.",
};
/// "2019 Porsche 718 Cayman GTS"; a Base trim isn't part of it.
export const carName = (v) => [v?.year, v?.make, v?.model, v?.trim].map((x) => String(x ?? "").trim()).filter(Boolean).join(" ");
/// Next year's models down to 1950.
export const years = (now = new Date()) => Array.from({ length: now.getFullYear() + 1 - 1950 + 1 }, (_, i) => now.getFullYear() + 1 - i);
export function carProblem(v) {
  if (!v.year) return "Pick the year.";
  if (!String(v.make || "").trim()) return "Add the make.";
  if (!String(v.model || "").trim()) return "Add the model.";
  return "";
}
/// The row as the table has it (0036): what the app sends, and nothing longer than it takes.
export const carRow = (v) => ({
  id: v.id, kind: v.kind === "motorcycle" ? "motorcycle" : "car", year: Number(v.year), make: v.make.trim().slice(0, 60), model: v.model.trim().slice(0, 80),
  trim: v.trim == null ? null : v.trim.trim().slice(0, 80), position: Math.max(0, Math.min(4, v.position | 0)), photo_at: v.photo_at || null,
});
/// The first place nobody has.
export const freeSpot = (cars) => [0, 1, 2, 3, 4].find((n) => !cars.some((c) => c.position === n)) ?? -1;

// ── A club ──
export const CLUB_SET = {
  contactHelp: "Your club’s receipts come here. Its organizers can see this address.",
  noName: "Add the name.", noContact: "Add an email address first.", badContact: "That email doesn’t look right.",
  needsContact: (club) => `${club} needs a contact email. Add one so its receipts reach you.`,
  customize: "Customize", customizeLine: "Cover, logo and color",
  open: ["Open", "Anyone can join right away: from a drive’s link, its QR code or by finding the club."],
  approval: ["Approval", "People ask to join, and an organizer approves each request."],
  listed: ["Show in club search", "Anyone can find your club in search and Clubs in your region."],
  addOrganizer: "+ Add an organizer", invite: "+ Invite members", noMembers: "No members yet. Drivers join from a drive’s link, or by your invite.",
  notOwner: "Only the club’s owner can change the plan and billing.",
  remove: "Delete this club", removeLine: "Only for a club that never had a plan and has no drives.",
};
/// Why a club can't be deleted, "" when it can: `drives` is how many it has (null: not known).
export function deleteStop(o, drives) {
  if (!neverPaid(o)) return `${o.name} has had a plan, so it can’t be deleted.`;
  if (drives == null) return "Couldn’t check the club’s drives. Try again.";
  return drives ? `${o.name} has drives. Delete them first.` : "";
}
export const isOwner = (o) => (typeof o?.owner === "boolean" ? o.owner : o?.role === "admin");
export const onPlan = (o) => BY_TIER[o?.tier]?.for === "organizers";
/// Never on a plan or a trial; its drives are asked for (org_drives).
export const neverPaid = (o) => !onPlan(o) && !o?.trial_ends_at && !o?.had_plan;

/// "ORGANIZERS · 2 OF 5".
export function organizersHead(cap, tier, count) {
  const limit = cap?.limit ?? BY_TIER[tier]?.organizers ?? null, used = cap?.used ?? count;
  return limit == null ? "ORGANIZERS" : `ORGANIZERS · ${used} OF ${limit}`;
}
/// No room left: its line, else "".
export function organizersFull(cap) {
  if (cap?.limit == null || cap.used < cap.limit) return "";
  const room = `room for ${cap.limit} ${cap.limit === 1 ? "organizer" : "organizers"}.`;
  return cap.used > cap.limit ? `Your plan has ${room} Everyone here stays, but no one new can be added.` : `Club has ${room}`;
}
export const organizerState = (m) => (m.owner ? "Owner" : m.joined ? "Organizer" : m.status === "declined" ? "Declined" : "Invited · waiting");

/// The plan's row: { name, line, act: "portal" | "upgrade" | "" }.
export function planRow(org, status, price) {
  const owner = isOwner(org);
  if (onPlan(org)) {
    const when = billingLine(status?.trial_ends_at || status?.renews_at ? status : trialStatus(org)).replace(/\.$/, "");
    return { name: `${BY_TIER[org.tier].name} plan`, line: [`${price} a year`, when].filter(Boolean).join(" · "), act: owner ? "portal" : "" };
  }
  if (onFreeDrive(org)) {
    const free = freeDrivePanel(org);
    return { name: free.label, line: curly(free.text || free.done), act: owner ? "upgrade" : "" };
  }
  return { name: "No plan yet", line: `Club is ${price} a year`, act: owner ? "upgrade" : "" };
}
/// The site's older words in the 2.0 pages' apostrophes.
export const curly = (text) => String(text || "").replace(/'/g, "’");
