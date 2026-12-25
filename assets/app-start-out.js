// /club/ signed out: For Clubs (club-intro.js), an invite's page, and
// straight to the sign-in for what only makes sense signed in (a claim, a
// club's own page from an email). Signed in, app-start.js has the page.
import { publicRpc } from "/assets/club-api.js?v=7bd1db9778";
import { showIntro } from "/assets/club-intro.js?v=b0a7c68337";
import { takeInvite, forgetInvite, INVITE_WORDS, inviteText } from "/assets/app-start-invite.js?v=ef4e002f24";

const $ = (id) => document.getElementById(id);
const signIn = (options) => window.carveSignIn?.(options);
const status = (text) => { $("cp-status").textContent = text; $("cp-status").hidden = !text; };

/// Where the sign-in comes back to, and whether it opens by itself. A club's
/// page keeps its part (an email's #requests).
export function outRoute(search, hash = "") {
  const q = new URLSearchParams(search);
  if (q.get("org")) return { back: `/club/?${q}${hash}`, now: true };
  if (q.has("claim") || q.has("club")) return { back: "/club/?add=1", now: true };
  return { back: "/club/?start=1", now: q.has("start") };
}

/// An invite, signed out: sign in or sign up to accept it; one that won't
/// work says why, with Sign in alone.
async function invited(token) {
  const answer = await publicRpc("org_invite_preview", { p_token: token });
  const dead = !!answer?.error && answer.error !== "too_many";
  if (dead) forgetInvite();
  const member = answer?.role === "member", club = answer?.name || "a club";
  $("o-invite-h").textContent = inviteText(answer?.role, club).heading;
  $("o-invite-line").textContent = member ? `Sign in or sign up to join ${club} on Carve.` : `Sign in or sign up to accept the invitation to be an organizer for ${club}.`;
  $("o-invite-said").textContent = dead ? INVITE_WORDS[answer.error] || INVITE_WORDS.not_found : "";
  $("o-invite-said").hidden = !dead;
  for (const id of ["o-invite-h", "o-invite-line", "o-invite-join"]) $(id).hidden = dead;
  $("o-invite-join").onclick = () => signIn({ join: true, returnTo: "/club/" });
  $("o-invite-login").onclick = () => signIn({ returnTo: "/club/" });
  $("o-invite").hidden = false;
}

export async function start() {
  document.querySelector("main.cp").classList.add("cv");
  const token = takeInvite();
  if (token) { await invited(token); return status(""); }
  const { back, now } = outRoute(location.search, location.hash);
  status("");
  if (!new URLSearchParams(location.search).get("org")) document.title = "Start a Club | Carve";
  showIntro({ start: () => signIn({ returnTo: back }) });
  if (now) signIn({ returnTo: back });
}
