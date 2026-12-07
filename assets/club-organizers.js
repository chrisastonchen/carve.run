// A club's organizers (club v2): Club home's box and Club settings' list.
// "Organizers · 2 of 5", + Add an organizer (one email, an invite they
// accept or decline: 0121, Chris 11/16), each shown joined, "Invited ·
// waiting" or "Declined" with Re-invite, and on settings Remove
// (twice, never the owner). The limit is the server's (organizer_cap),
// else the plan's. A new address gets the invite email (org-invite-send).

import { $, el, inviteSend, rpc } from "/assets/club-api.js?v=155cf57240";
import { BY_TIER } from "/assets/plans.js?v=b09e29c7f1";
import { NO_NAME } from "/assets/club-words.js?v=faa9a64a58";


/// `p` is the box's id prefix: <p>-list, <p>-h, <p>-add, <p>-full,
/// <p>-form, <p>-email, <p>-go, <p>-said. `org` gives the club now (Club
/// home can switch clubs); the box wires its buttons once.
/// What the page says after the invite email (DevOps' contract, 11/11): a
/// limit is said quietly; not_invited (the address wasn't saved) is an
/// error; anything else, the address is added and joins on sign-in.
export function inviteWords(email, failure = null) {
  if (!failure) return `Invite sent to ${email}.`;
  if (failure.code === "sent_recently") return "Invite sent recently.";
  if (failure.code === "too_many") return "Daily invite limit reached.";
  if (failure.code === "not_invited") return `${email} wasn't added. Try again.`;
  return "Added. They join when they accept the invite.";
}

/// What an organizer's row says under their name or address (0121).
const stateOf = (m) => (m.owner ? "Owner" : m.joined ? "Organizer" : m.status === "declined" ? "Declined" : "Invited · waiting");

/// Who a row is (0153): a joined organizer by their account's name, the
/// account that accepted (whatever address the invite went to); an invite
/// by the address typed (as is a joined row from a server before 0153,
/// which sends no name, and one whose account has no name: the server's
/// "A Carve driver", E2E 11/30 E1-10).
export const organizerLabel = (m) => (m.joined && m.name && m.name !== NO_NAME ? m.name : m.email);
/// A row's key: its account once joined, else its address.
const keyOf = (m) => (m.joined && m.account ? m.account : m.email);

/// avatars: a function giving an organizer's initials from their row
/// (Club home, mock v11; never from an address), for a circle beside each; onData: told the members on each load.
export function organizersBox(p, org, { removable = false, avatars = null, onData = null } = {}) {
  let data = null;
  let removing = null;
  const say = (t) => { $(`${p}-said`).textContent = t; };

  async function load() {
    try {
      data = await rpc("org_members", { p_org_id: org().id });
    } catch (failure) {
      return say(failure.message);
    }
    render();
  }

  function render() {
    const list = data?.members || [];
    onData?.(list, data?.organizer_cap || null);
    // org_members' count first: it's fresh after every add or remove; the
    // org's (orgs_mine, loaded once) went stale (QA, 11/11).
    const cap = data?.organizer_cap || org().organizer_cap || { limit: BY_TIER[org().tier]?.organizers ?? null, used: list.length };
    $(`${p}-h`).textContent = cap.limit == null ? "Organizers" : `Organizers · ${cap.used} of ${cap.limit}`;
    $(`${p}-list`).replaceChildren(...list.map((m) => {
      const li = el("li");
      const label = organizerLabel(m);
      const who = el("span", "cv-who", label);
      who.title = label; // in full, when a long one is cut short
      if (avatars) {
        const circle = el("span", `cd-av${m.owner ? " owner" : m.joined ? "" : " invited"}`, avatars(m));
        circle.setAttribute("aria-hidden", "true");
        const words = el("span", "cd-person");
        words.append(who, el("small", m.status === "declined" ? "declined" : "", stateOf(m)));
        li.append(circle, words);
      } else {
        li.append(who);
        if (!m.joined || m.owner) li.append(el("small", m.status === "declined" ? "declined" : "", stateOf(m)));
      }
      // Declined: ask again (a fresh invite and email).
      if (m.status === "declined") {
        const again = el("button", "textlink cv-reinvite", "Re-invite");
        again.type = "button";
        again.setAttribute("aria-label", `Re-invite ${m.email}`);
        again.addEventListener("click", () => invite(m.email));
        li.append(again);
      }
      if (removable && !m.owner) {
        const key = keyOf(m);
        const b = el("button", "textlink cv-remove", removing === key ? "Remove for good" : "Remove");
        b.type = "button";
        b.setAttribute("aria-label", `${removing === key ? "Confirm: remove" : "Remove"} ${label}`);
        b.addEventListener("click", () => {
          if (removing !== key) { removing = key; return render(); }
          removing = null;
          // A joined organizer goes by account (every row it has), an invite by its address.
          const who = m.joined && m.account ? { p_account: m.account } : { p_email: m.email };
          change(() => rpc("org_member_remove", { p_org_id: org().id, ...who }), `${label} removed. They can't plan the club's drives now.`);
        });
        li.append(b);
      }
      return li;
    }));
    // Past the limit (after a smaller plan): they stay, no one new (Product, 11/9).
    const full = cap.limit != null && cap.used >= cap.limit;
    $(`${p}-add`).hidden = full;
    $(`${p}-full`).hidden = !full;
    $(`${p}-full`).textContent = cap.used > cap.limit
      ? `Your plan has room for ${cap.limit} organizers. Everyone here stays, but no one new can be added.`
      : `Club has room for ${cap.limit} organizers.`;
  }

  async function change(work, done) {
    say("");
    try {
      const next = await work();
      if (next?.members) data = next; else await load();
      render();
      say(typeof done === "function" ? done() : done);
    } catch (failure) {
      say(failure.message);
    }
  }

  $(`${p}-add`).addEventListener("click", () => { $(`${p}-form`).hidden = false; $(`${p}-email`).focus(); });
  /// An invite, new or again (a declined one): saved, then its email.
  async function invite(email) {
    $(`${p}-go`).disabled = true;
    let added = false;
    await change(async () => {
      const next = await rpc("org_member_invite", { p_org_id: org().id, p_emails: [email], p_role: "organizer" });
      added = next?.added > 0;
      $(`${p}-email`).value = "";
      $(`${p}-form`).hidden = true;
      return next;
    }, () => (added ? `${email} invited. They join when they accept.` : `${email} is already an organizer or invited.`));
    // Once per new address: the email, then what happened to it.
    if (added) {
      let failure = null;
      try {
        await inviteSend({ org_id: org().id, email });
      } catch (error) {
        failure = error;
      }
      say(inviteWords(email, failure));
    }
    $(`${p}-go`).disabled = false;
  }
  $(`${p}-form`).addEventListener("submit", (e) => {
    e.preventDefault();
    const email = $(`${p}-email`).value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say("Add their email address.");
    invite(email);
  });

  return { load };
}
