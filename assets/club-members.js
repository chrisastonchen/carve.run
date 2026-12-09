// A club's members (0143, phase 2; Chris via DevOps, 11/26): Club home's
// Members box, for organizers only. The count, members by name (never an
// email: club_members gives names only), pending invites by the address
// an organizer typed, and + Invite members (several addresses; each new
// one gets the member invite email, org-invite-send). Remove asks twice.
// Members themselves see the club in the app's Club tab, not here.

import { $, armReset, el, inviteSend, rpc, WORDS } from "/assets/club-api.js?v=ed05725443";
import { inviteWords } from "/assets/club-organizers.js?v=6410afab17";

/// How many names show before Show all.
const SHOWN = 8;

/// The addresses in what was typed: commas, semicolons, spaces or lines.
export function emailsIn(text) {
  return [...new Set(String(text || "").split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))];
}

/// What the page says after inviting: how many, and how the emails went.
export function inviteSummary(added, skipped, sends) {
  const failed = sends.filter((s) => s.failure);
  const parts = [added === 1 ? "Invited 1 person." : `Invited ${added} people.`];
  if (skipped) parts.push(skipped === 1 ? "1 was already in the club or invited." : `${skipped} were already in the club or invited.`);
  if (failed.length) parts.push(inviteWords(failed[0].email, failed[0].failure));
  return added || skipped ? parts.join(" ") : "Type at least one email address.";
}

/// gate(): whether the card shows (Club home: once the club has a drive,
/// E1-9); show() asks again.
export function membersBox(org, { gate = () => true } = {}) {
  let data = null;
  let all = false;
  let removing = null;
  let wired = false;
  const say = (t) => { $("v-mem-said").textContent = t; };

  async function load() {
    wire();
    try {
      data = await rpc("club_members", { p_org_id: org().id });
    } catch (failure) {
      $("v-mem").hidden = !gate();
      return say(failure.message);
    }
    render();
    show();
  }

  function removeButton(key, label, run) {
    const b = el("button", "textlink cv-remove", removing === key ? "Remove for good" : "Remove");
    b.type = "button";
    b.setAttribute("aria-label", `${removing === key ? "Confirm: remove" : "Remove"} ${label}`);
    armReset(b, removing === key, () => { removing = null; render(); });
    b.addEventListener("click", async () => {
      if (removing !== key) { removing = key; return render(); }
      removing = null;
      try {
        data = await run();
        say("");
      } catch (failure) {
        say(WORDS[failure?.code] || failure.message);
      }
      render();
    });
    return b;
  }

  function render() {
    const members = data?.members || [];
    const invited = data?.invited || [];
    $("v-mem-n").textContent = String(data?.count ?? members.length);
    const shown = all ? members : members.slice(0, SHOWN);
    $("v-mem-list").replaceChildren(...shown.map((m) => {
      const li = el("li");
      li.append(el("span", "cv-who", m.name), removeButton(`a:${m.account}`, m.name,
        () => rpc("club_member_remove", { p_org_id: org().id, p_account: m.account })));
      return li;
    }));
    $("v-mem-none").hidden = members.length > 0;
    $("v-mem-more").hidden = all || members.length <= SHOWN;
    $("v-mem-more").textContent = `Show all ${members.length}`;
    $("v-mem-inv-h").hidden = !invited.length;
    $("v-mem-invited").replaceChildren(...invited.map((i) => {
      const li = el("li");
      const who = el("span", "cv-who", i.email);
      who.title = i.email;
      li.append(who, el("small", "", "Invited · waiting"), removeButton(`e:${i.email}`, i.email,
        () => rpc("club_member_remove", { p_org_id: org().id, p_email: i.email })));
      return li;
    }));
  }

  function wire() {
    if (wired) return;
    wired = true;
    $("v-mem-more").addEventListener("click", () => { all = true; render(); });
    $("v-mem-add").addEventListener("click", () => {
      $("v-mem-form").hidden = false;
      $("v-mem-add").hidden = true;
      $("v-mem-emails").focus();
    });
    $("v-mem-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const emails = emailsIn($("v-mem-emails").value);
      if (!emails.length) return say("Type at least one email address.");
      if (emails.length > 50) return say("Up to 50 at a time.");
      $("v-mem-go").disabled = true;
      say("Inviting…");
      try {
        const got = await rpc("club_member_invite", { p_org_id: org().id, p_emails: emails });
        data = got;
        render();
        // One invite email each, in turn (org-invite-send counts them).
        const sends = [];
        for (const email of got.to_send || []) {
          try {
            await inviteSend({ org_id: org().id, email });
            sends.push({ email });
          } catch (failure) {
            sends.push({ email, failure });
            if (failure?.code === "too_many") break;
          }
        }
        say(inviteSummary(got.added || 0, got.skipped || 0, sends));
        $("v-mem-emails").value = "";
      } catch (failure) {
        say(WORDS[failure?.code] || failure.message);
      }
      $("v-mem-go").disabled = false;
    });
  }

  function show() {
    if (data) $("v-mem").hidden = !gate();
  }

  return { load, show };
}
