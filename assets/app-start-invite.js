// An invite's words by its role (0121, 0143): organizers organize, members
// join; and signing out to accept with the address it went to.

const GONE = "This invite link doesn’t work. Ask the organizer who invited you to send a new one.";
export const INVITE_WORDS = {
  not_found: GONE, answer_needed: GONE,
  invite_used: "This invite was already accepted. Sign in with the account that accepted it to open the club.",
  invite_expired: "This invite has expired. Ask the organizer who invited you to send a new one.",
  invite_declined: "You declined this invite. If you change your mind, ask the organizer who invited you to send a new one.",
  too_many: "Too many tries. Try again in an hour.",
};
export function inviteText(role, club, inviter = null) {
  const verb = role === "member" ? "join" : "organize";
  return {
    heading: inviter ? `${inviter} invited you to ${verb} ${club}` : `You’re invited to ${verb} ${club}`,
    line: role === "member" ? "See the club’s drives and routes. Add and view your photos to the drive’s album." : "Organizers plan the club’s drives on the web and share one link for each day.",
    declined: `You declined the invitation to ${verb} ${club}`,
  };
}
/// The email's link: its token read once, off the address at once, and kept
/// in this tab through any sign-in.
const INVITE_KEY = "carve.club.invite";
export function takeInvite() {
  const q = new URLSearchParams(location.search);
  const raw = q.get("invite");
  if (raw !== null) {
    q.delete("invite");
    history.replaceState(history.state, "", location.pathname + (q.size ? `?${q}` : "") + location.hash);
    if (/^[0-9a-f]{64}$/.test(raw)) try { sessionStorage.setItem(INVITE_KEY, raw); } catch { /* this page only */ }
  }
  try { return sessionStorage.getItem(INVITE_KEY); } catch { return null; }
}
export const forgetInvite = () => { try { sessionStorage.removeItem(INVITE_KEY); } catch { /* none kept */ } };
/// Ends this sign-in so the invite's own address can sign in; the invite stays in the tab.
export async function switchAccount() {
  const { signOut } = await import("/assets/app-settings-signout.js?v=60698ef99b");
  return signOut({ to: "/club/" });
}

