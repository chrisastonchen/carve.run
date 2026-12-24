// A club's join requests (1.7.10; Club-Search-Join §4, mock board 3): Club
// home's Requests section, above Members, for organizers only. Each open
// request (club_requests, 0204): the name as the member list shows it (never
// an email), "Asked <date>", Approve | Decline (club_request_answer). The
// first answer settles it: another organizer's comes back as already, and
// the row says who answered. Approve adds them to Members (onApproved).
// Hidden when nothing is waiting.

import { $, el, rpc, WORDS } from "/assets/club-api.js?v=7bd1db9778";

export const REQUESTS_WORDS = {
  title: "Requests",
  asked: (date) => `Asked ${date}`,
  approve: "Approve",
  decline: "Decline",
  approved: "Approved",
  declined: "Declined",
  approvedBy: (who) => `Approved by ${who}`,
  declinedBy: (who) => `Declined by ${who}`,
  again: "People can ask again 30 days after a decline.",
  failed: "Couldn't answer it. Try again.",
};

/// "Dec 7", in the reader's words for a date.
export const askedDate = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/// Initials for a request's row: "Alex M." → "AM".
export const initialsOf = (name) => String(name || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";

export function requestsBox(org, { onApproved = () => {} } = {}) {
  let list = [];
  let jumped = false;
  // Answered here (by this organizer or another): the row stays, saying so, until the page loads again.
  const answered = new Map();
  const say = (t) => { $("v-req-said").textContent = t; };

  async function load() {
    try {
      list = (await rpc("club_requests", { p_org: org().id }))?.requests || [];
    } catch {
      list = [];
    }
    answered.clear();
    render();
    // From a join request email's See request (…/club/?org=<id>#requests, Product 12/08), or the apps' bell
    // through the hand-off, which carries it in the query (?section=requests: the apps keep no fragment of a page they
    // open): Requests in view, once, as #library does. Nothing waiting (answered meanwhile): the page stays at the top.
    if ((location.hash === "#requests" || new URLSearchParams(location.search).get("section") === "requests") && !jumped && !$("v-req").hidden) {
      jumped = true;
      setTimeout(() => $("v-req").scrollIntoView({ block: "start" }), 600);
    }
  }

  async function answer(r, approve, row) {
    row.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    say("");
    try {
      const got = await rpc("club_request_answer", { p_request: r.id, p_approve: approve });
      answered.set(r.id, got.already
        ? (got.status === "approved" ? REQUESTS_WORDS.approvedBy(got.answered_by) : REQUESTS_WORDS.declinedBy(got.answered_by))
        : (got.status === "approved" ? REQUESTS_WORDS.approved : REQUESTS_WORDS.declined));
      if (got.status === "approved") onApproved();
    } catch (failure) {
      say(WORDS[failure?.code] || REQUESTS_WORDS.failed);
    }
    render();
  }

  function render() {
    const rows = list.filter((r) => r.status === "pending" || answered.has(r.id));
    $("v-req").hidden = rows.length === 0;
    $("v-req-n").textContent = String(list.filter((r) => !answered.has(r.id)).length);
    $("v-req-list").replaceChildren(...rows.map((r) => {
      const li = el("li", "cl-req");
      const av = el("span", "cl-req-av", initialsOf(r.name));
      av.setAttribute("aria-hidden", "true");
      const words = el("span", "cl-req-w");
      words.append(el("b", "", r.name), el("small", "", answered.get(r.id) || REQUESTS_WORDS.asked(askedDate(r.asked_at))));
      li.append(av, words);
      if (!answered.has(r.id)) {
        const acts = el("span", "cl-req-acts");
        const yes = el("button", "go sm", REQUESTS_WORDS.approve);
        const no = el("button", "go ghost sm", REQUESTS_WORDS.decline);
        yes.type = no.type = "button";
        yes.setAttribute("aria-label", `${REQUESTS_WORDS.approve} ${r.name}`);
        no.setAttribute("aria-label", `${REQUESTS_WORDS.decline} ${r.name}`);
        yes.addEventListener("click", () => answer(r, true, li));
        no.addEventListener("click", () => answer(r, false, li));
        acts.append(yes, no);
        li.append(acts);
      }
      return li;
    }));
  }

  return { load };
}
