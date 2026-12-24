// Notifications' words and links (board Notifications; the rest as the apps'
// ClubNotificationWords). The server sends data, never wording. No page here:
// scripts/plan-tests/app-notifications-words.test.mjs.
import { clock, dayWords, line } from "/assets/app-data.js?v=e7a0bda6f4";
import { itemWords } from "/assets/notification-words.js?v=77becf3ba2";

export const NOTES = {
  title: "Notifications", fresh: "NEW", earlier: "EARLIER", more: "Show earlier",
  emptyTitle: "No notifications yet", empty: "Updates to your routes and clubs show up here.",
  offline: "Couldn’t reach Carve. Check your connection and try again.", failed: "Something went wrong. Try again.", again: "Try Again",
  answerFailed: "Couldn’t send your answer. Try again.",
  signIn: { title: "Sign in to see your notifications", line: "Your invitations, your drives’ updates and your clubs’ news." },
};

/// "Just now", "12 min ago", "3h ago", then the day: "Sat, Dec 12".
export function timeOf(at, now = Date.now()) {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return "";
  const m = Math.floor((now - t) / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  return new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
const day = (iso) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
/// "Tess L. and 1 other": the newest, and how many more.
export const people = (names, one, count) => { const who = names?.[0] || one || "Someone", n = Math.max(1, Number(count) || 1) - 1; return n ? `${who} and ${n} ${n === 1 ? "other" : "others"}` : who; };
/// carve.run's own pages by their path, so a preview stays on the preview.
const here = (address) => String(address || "").replace(/^https:\/\/carve\.run(?=\/)/, "");
const b = (words) => ({ b: words });

/// An item as the page shows it: `title`, words and { b: bold words }; `sub`;
/// `to`, where a press goes; `drive`, on a server before 0263 (no route_token),
/// the drive whose page that is, found by its id, with `at` after it; `picture`: drive or club; `act`: invite or
/// request, answered here. null for a kind this page doesn't know.
export function words(item, now = Date.now()) {
  const d = item.drive || {}, x = item.data || {}, org = item.org || null;
  const club = org?.name || d.club || "your club", drive = d.name || x.drive || "your drive";
  const when = timeOf(item.at, now);
  const page = org?.share_token ? `/club/${encodeURIComponent(org.share_token)}` : org?.id ? `/club/?org=${encodeURIComponent(org.id)}` : "";
  const settings = org?.id ? `/settings/?org=${encodeURIComponent(org.id)}` : "";
  const requests = page && `${page}#requests`; // the club's page has the list; Settings has none
  const toClub = (title, o = {}) => ({ title, sub: when, to: page, picture: "club", ...o });
  const day1 = /^[A-Za-z0-9]{10}$/.test(d.route_token || "") ? `/${d.route_token}` : ""; // the drive's page: its first day's route link
  const unasked = "route_token" in d ? "" : d.id || "";
  const toDrive = (title, sub, at = "") => ({ title, sub, to: day1 ? day1 + at : page, drive: unasked, at, picture: "drive" });
  const person = page && x.person ? `${page}${page.includes("?") ? "&" : "?"}person=${encodeURIComponent(x.person)}` : page;
  switch (item.kind) {
    case "join_request": {
      const who = people(x.names, x.name, x.status === "pending" ? x.count : 1);
      const title = [b(who), " asked to join ", b(club)];
      if (x.status === "pending") return toClub(title, { to: requests, act: (Number(x.count) || 1) === 1 && x.id ? "request" : "" });
      return toClub(title, { sub: line(answered(x), when), to: x.status === "approved" ? person : requests });
    }
    case "invite_answered":
      if (!x.accepted) return toClub([b(people(x.names, x.who, 1)), " declined your invite to ", b(club)]);
      return toClub(x.role === "organizer" ? [b(people(x.names, x.who, 1)), " is now an organizer of ", b(club)] : [b(people(x.names, x.who, x.count)), " joined ", b(club)], { to: person });
    case "club_invite": {
      const what = x.role === "organizer" ? "to be an organizer of " : "to join ";
      return toClub(x.inviter ? [b(x.inviter), ` invited you ${what}`, b(club)] : [`You’re invited ${what}`, b(club)], { act: "invite" });
    }
    case "join_answer":
      if (x.approved) return toClub(["You joined ", b(club)]);
      return toClub([b(club), " didn’t accept your request"], { sub: line(x.again_after && `Ask again after ${day(x.again_after)}`, when) });
    case "note_added": {
      const n = Number(x.count) || 1;
      return toDrive([b(n === 1 ? x.who || "Someone" : `${n} new notes`), n === 1 ? " left a note on " : " on ", b(drive)], line(org?.name || d.club, when));
    }
    case "new_drive":
      return { ...toDrive([b("New drive:"), ` ${drive}`], line(org?.name || d.club, dayWords(d.first_day), d.meet && `Meet ${clock(d.meet)}`)), picture: "club" };
    case "drive_photos": {
      const n = Number(x.photos) || 1;
      return toDrive([b(people(x.names, x.who, x.count)), ` added ${n} ${n === 1 ? "photo" : "photos"} to `, b(drive)], when, "#album");
    }
    case "review":
      return toDrive(["How was ", b(drive), "?"], line(d.club, when), "?review");
    case "setup_groups":
      return toDrive([b("Set up driving groups"), " for ", b(drive)], line(org?.name || d.club, when), "?groups");
    case "drive_pass":
      return { title: ["Apex is on for ", b(drive)], sub: line(x.until && `Through ${dayWords(x.until)}`, when), to: here(item.url) || day1, picture: "drive", drive: item.url ? "" : unasked, at: "" };
    case "trial_ending":
      return toClub([`Free trial ends ${day(x.ends_at)}`], { sub: "Then billed yearly. Cancel before to pay nothing.", to: `${settings}&section=plan` });
    case "free_drive_ended":
      return toClub(["The free drive for ", b(club), " is over"], { sub: line(d.name || x.drive, "Choose a plan to keep making drives"), to: `${settings}&section=plan` });
    case "contact_moved":
      return toClub(["You’re now the contact for ", b(club)], { sub: line(x.email && `Receipts go to ${x.email}`, when), to: `${settings}#contact` });
    case "contact_needed":
      return toClub([b(club), " needs a contact email"], { sub: line("For its receipts", when), to: `${settings}#contact` });
    case "join_model":
      return toClub([b(club), " is Open: anyone signed in can join"], { sub: line("Change it in Club settings", when), to: `${settings}#joining` });
    default: {
      // The older kinds, as the bell's pane words them.
      const old = itemWords(item);
      return old && { title: [b(old.title)], sub: line(old.detail, when), to: /\/club\/drive\/report\//.test(item.url || "") ? page : here(item.url), picture: d.id ? "drive" : "club" };
    }
  }
}
/// "Approved by Dana": who answered a request.
export function answered(x) {
  const by = x?.answered_by ? ` by ${x.answered_by}` : "";
  return x?.status === "approved" ? `Approved${by}` : x?.status === "declined" ? `Declined${by}` : "";
}
/// An invitation this page couldn't answer: why, and whether it's over.
export function refusal(code) {
  if (code === "invite_expired") return { said: "This invitation has expired.", over: true };
  if (["not_found", "invite_used", "invite_declined"].includes(code)) return { said: "This invitation isn’t open any more.", over: true };
  if (code === "too_many") return { said: "Too many tries. Wait a while and try again.", over: false };
  return { said: code === "sign_in" ? "Please sign in again." : NOTES.answerFailed, over: false };
}
export const joined = (item) => (item.data?.role === "organizer" ? `You’re an organizer of ${item.org?.name || "the club"}.` : `You joined ${item.org?.name || "the club"}.`);
