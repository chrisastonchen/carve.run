// Our words for each item in the Notifications feed (0067's
// notifications_mine: {id, kind, at, unread, url, drive, org, data}). The
// server sends data, never wording; the apps will write their own. Pure,
// so node can test it: scripts/plan-tests/notification-words.test.mjs.

/// "2026-12-12" → "Sat, Dec 12": the drive's own day, as club-pages.js
/// shows it.
export const dayText = (date) => {
  const [y, m, d] = String(date).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
};
/// "08:45" → "8:45 AM".
export const timeText = (hhmm) => {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "";
  return new Date(Date.UTC(2026, 0, 1, h, m)).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
};

/// When it happened: "Just now", "12 min ago", "3 h ago", then the day.
export function whenText(at, now = Date.now()) {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return "";
  const minutes = Math.floor((now - t) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/// "Xb, Xa and Lee"; more than three: "Xb, Xa, Lee and 2 more".
export function namesText(names = [], count = names.length) {
  const shown = names.filter(Boolean).slice(0, 3);
  const more = Math.max(0, count - shown.length);
  if (!shown.length) return "";
  if (more) return `${shown.join(", ")} and ${more} more`;
  return shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

/// One day's group in a line: "Group 1, leaving at 8:45 AM. You're the lead."
export function groupLine(day, many = false) {
  if (!day) return "";
  const on = many && day.date ? ` on ${dayText(day.date)}` : "";
  // Never a place on the waitlist (Chris, 11/9: attendees don't see their position).
  if (day.waitlisted) return `You're on the waitlist${on}.`;
  if (day.group == null) return "";
  const role = day.role === "lead" ? " You're the lead." : day.role === "sweep" ? " You're the sweep." : "";
  return `Group ${day.group}, leaving at ${timeText(day.leave)}${on}.${role}`;
}

const groupsText = (days = []) => days.map((d) => groupLine(d, days.length > 1)).filter(Boolean).join(" ");

/// The Individual price for the offer, from plans.js: "$49.99 a year".
const soloPrice = (plans = []) => {
  const solo = plans.find((p) => p.plan === "solo");
  return solo ? `$${solo.year} a year` : "";
};

/// An item's words: { title, detail, answer } where `answer` is true when
/// Going? can be answered here (one day, not yet answered, still ahead);
/// `join` when it's a club invitation with Join and Ignore; `request` when
/// it's an open join request with Approve and Decline (0204).
export function itemWords(item, { plans = [] } = {}) {
  const d = item.drive || {};
  const data = item.data || {};
  const drive = d.name || "your drive";
  const club = d.club || item.org?.name || "";
  const days = d.first_day && d.last_day && d.first_day !== d.last_day ? `${dayText(d.first_day)} to ${dayText(d.last_day)}` : dayText(d.first_day);
  switch (item.kind) {
    case "invite": {
      const answered = { going: "You said Going.", registered: "You're registered.", maybe: "You said Maybe.", no: "You said No." }[data.status];
      return {
        title: club ? `${club} invited you to ${drive}` : `You're invited to ${drive}`,
        detail: [days, data.needs_answer ? "Going?" : answered].filter(Boolean).join(". "),
        answer: !!data.needs_answer && d.first_day === d.last_day,
      };
    }
    case "details":
      return { title: `Your details for ${drive}`, detail: groupsText(data.days) || [days, "Your meet time and place are on the drive's page."].filter(Boolean).join(". ") };
    case "update": {
      const changes = data.changes || [];
      const shown = changes.slice(0, 2).join(". ");
      return {
        title: `${drive} changed`,
        detail: changes.length > 2 ? `${shown}. And ${changes.length - 2} more.` : shown ? `${shown}.` : "The organizer sent an update.",
      };
    }
    case "reminder":
      return { title: `${drive} is tomorrow`, detail: groupsText((data.days || []).filter((x) => !data.day || x.date === data.day)) || "See you there." };
    case "cancelled":
      return { title: `${drive} is off`, detail: club ? `${club} cancelled it.` : "The organizer cancelled it." };
    case "drive_pass":
      return { title: `Apex for ${drive}`, detail: `Offline maps, road conditions and 3D previews on the drive's routes, through ${dayText(data.until)}.` };
    case "solo_offer": {
      const price = soloPrice(plans);
      return { title: "Keep Apex for your own drives", detail: `Your Apex for ${drive} has ended. Individual is Carve Apex for one driver${price ? `, ${price} in the Carve app` : ""}.` };
    }
    case "review": {
      const routes = (data.routes || []).map((r) => r.label).filter(Boolean);
      return { title: `How was ${drive}?`, detail: `Rate ${routes.length === 1 ? routes[0] : "its routes"} in the Carve app.` };
    }
    case "going":
      return {
        title: `${data.count === 1 ? "1 new Going" : `${data.count} new Going`} on ${drive}`,
        detail: namesText(data.names, data.count),
      };
    case "waitlist":
      return { title: `${data.count} more on the waitlist for ${drive}`, detail: "They're waiting for a place." };
    case "org_approved":
      return { title: `${item.org?.name || "Your club"} is approved`, detail: "Plan a drive and send it from the planner." };
    case "route_unsent": {
      // 0070's alert, the morning before: the email's words.
      const weekday = new Date(`${data.day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
      const n = data.coming ?? 0;
      return {
        title: `You haven't sent the route for ${weekday}'s drive`,
        detail: `${drive}: ${n === 1 ? "1 person is" : `${n} people are`} going and haven't been sent the route. Send it from the planner.`,
      };
    }
    case "club_invite": {
      // 0155: an invitation waiting for Join or Ignore. The inviter by name,
      // never an address (none if their account is gone).
      const name = item.org?.name || "a club";
      const by = data.inviter;
      const title = data.role === "organizer"
        ? (by ? `${by} invited you to be an organizer of ${name}.` : `You're invited to be an organizer of ${name}.`)
        : (by ? `${by} invited you to join ${name}.` : `You're invited to join ${name}.`);
      return { title, detail: "", join: true };
    }
    case "invite_answered": {
      // 0121/0157: an answer to an invitation this account sent. The one who
      // answered by name (else the address typed), never their own address.
      const name = item.org?.name || "your club";
      const who = data.who || "Someone";
      if (!data.accepted) return { title: `${who} declined your invitation to ${name}.`, detail: "" };
      return { title: data.role === "organizer" ? `${who} is now an organizer of ${name}.` : `${who} joined ${name}.`, detail: "" };
    }
    // 0204: someone asked to join a club this account organizes (Club-Search-Join §4): Approve | Decline
    // here while it's open; once answered (here or by another organizer), who answered. The name as the
    // member list shows it, never an address.
    case "join_request": {
      const name = item.org?.name || "your club";
      const title = `${data.name || "Someone"} asked to join ${name}.`;
      if (data.status === "pending") return { title, detail: "", request: true };
      const by = data.answered_by || "an organizer";
      return { title, detail: data.status === "approved" ? `Approved by ${by}` : data.status === "declined" ? `Declined by ${by}` : "" };
    }
    // 0204: the answer to this account's request (Product's words, §3).
    case "join_answer": {
      const name = item.org?.name || "the club";
      if (data.approved) return { title: `You're in ${name}`, detail: "Its upcoming drives and albums are in My Clubs." };
      const again = data.again_after ? new Date(data.again_after).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
      return { title: `${name} didn't accept your request`, detail: again ? `You can ask again after ${again}.` : "" };
    }
    case "trial_ending":
      return {
        title: `Your free trial ends ${new Date(data.ends_at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}`,
        detail: `${item.org?.name ? `${item.org.name}'s` : "Your"} plan is then billed by the year. Cancel on your club's page before then and nothing is charged.`,
      };
    // 0189: notes left on a drive's routes, for its organizers, one row a drive an hour (Chris's A, 12/01).
    // The author by display name or username, never an address; the row opens the notes report.
    case "note_added": {
      const n = data.count || 1;
      const who = data.who || "Someone";
      return {
        title: n === 1 ? `${who} left a note on ${drive}` : `${n} new notes on ${drive}`,
        detail: "Read, hide or delete notes in the notes report.",
      };
    }
    // 0156: a club's free drive over, no plan (Product's spec 2, Final).
    case "free_drive_ended":
      return { title: "Your free drive is done", detail: "Upgrade on your club's page to plan the next drive." };
    // 0216 (N-7): a club's contact after an organizer's account went (Product's receipts words, 12/09).
    case "contact_moved":
      return { title: `You're now ${item.org?.name || "your club"}'s contact. Its receipts go to ${data.email || "your email"}. You can change it in Club settings.`, detail: "" };
    case "contact_needed":
      return { title: `${item.org?.name || "Your club"} needs a contact email. Add one so its receipts reach you.`, detail: "" };
    // 0223 (§8b; Legal N-9 (b)): once, at release, to each organizer of each club: JM-7 and JM-8. The row opens
    // Club settings at Joining.
    case "join_model":
      return {
        title: "Your club is Open: any signed-in person can join and see its albums. To approve each person, choose Approval in Club settings › Joining.",
        detail: "Your upcoming drives now show on your club's public page. Use Route Visibility to lock a route until the drive.",
      };
    default:
      return null;
  }
}

/// What a club invitation's row says after Join, and on a refusal.
export function joinedText(item) {
  const name = item.org?.name || "the club";
  return item.data?.role === "organizer" ? `You're an organizer of ${name}.` : `You joined ${name}.`;
}
/// A join request's row after Approve or Decline here (club_request_answer):
/// the first answer stands, so another organizer's comes back as already.
export function requestAnsweredText(answer) {
  if (answer?.already) return answer.status === "approved" ? `Approved by ${answer.answered_by || "an organizer"}.` : `Declined by ${answer.answered_by || "an organizer"}.`;
  return answer?.status === "approved" ? "Approved." : "Declined.";
}
export function inviteRefusalText(code) {
  if (code === "invite_expired") return "This invitation has expired.";
  if (code === "not_found" || code === "invite_used" || code === "invite_declined") return "This invitation isn't open any more.";
  if (code === "too_many") return "Too many tries. Wait a while and try again.";
  if (code === "sign_in") return "Please sign in again.";
  return "Couldn't send your answer. Try again.";
}
