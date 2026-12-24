// Settings › Club settings (mockups SettingsClub, PhoneSettings): one club's
// name and contact, look, joining, search, organizers, members, plan and
// Delete. Name and contact wait for Save; the rest saves as it's changed.
import { avatar, clubMark, draw, html, icon, onColor } from "/assets/app-ui.js?v=2f69c64595";
import { field, lead, toggle } from "/assets/app-cards.js?v=2c6cf1135a";
import { ask, openWindow, toast, toggleMenu } from "/assets/app-window.js?v=566a3b8cff";
import { billing, inviteSend, rpc, WORDS } from "/assets/club-api.js?v=7bd1db9778";
import { inviteWords, organizerLabel } from "/assets/club-organizers.js?v=51d64f03be";
import { emailsIn, inviteSummary } from "/assets/club-members.js?v=9be862be81";
import { clubDeleteWords, lookColors } from "/assets/club-words.js?v=1a3ce6bfeb";
import { forgetWho } from "/assets/who.js?v=776469678f";
import { part, switchRow } from "/assets/app-settings-account.js?v=1d29e0cf1a";
import { emailProblem } from "/assets/app-start-words.js?v=2b7b7e4c49";
import { clubPrice, openReady } from "/assets/app-start-ready.js?v=c1f8f174b1";
import { CLUB_SET, curly, deleteStop, isOwner, neverPaid, onPlan, organizersFull, organizersHead, organizerState, planRow, SETTINGS } from "/assets/app-settings-words.js?v=a52befe051";

const SHOWN = 3; // members before "Show all"
const failedWords = (failure) => curly(WORDS[failure?.code] || failure?.message || SETTINGS.notSaved);
const said = (key) => html`<p class="set-said" data-said="${key}" role="status"></p>`;

export async function clubTab(box, { orgs, org: first, alive, section = "", pick, changed }) {
  let org = first;
  const id = org.id, owner = isOwner(org);
  const [people, crew, plan] = await Promise.all([
    rpc("org_members", { p_org_id: id }).catch((failure) => ({ failure })), rpc("club_members", { p_org_id: id }).catch((failure) => ({ failure })),
    owner && onPlan(org) ? billing({ action: "status", org_id: id }).catch(() => null) : null,
  ]);
  if (!alive()) return;
  const s = { people, crew, plan, all: false };

  const joinCard = (mode, [name, line]) => html`<button type="button" class="set-j" role="radio" data-join="${mode}" aria-checked="${org.join_mode === mode ? "true" : "false"}"><b>${name}</b><span>${line}</span></button>`;
  const joins = org.join_mode === "open" || org.join_mode === "approval";
  draw(box, html`${orgs.length > 1 ? html`<button type="button" class="set-pick" data-pick-club aria-haspopup="menu" aria-expanded="false" aria-label="Club: ${org.name}. Pick another">${clubMark(org, 32)}<span>${org.name}</span>${icon("chev", 17)}</button>` : ""}
${part("contact", "CLUB", html`${org.contact_needed ? html`<p class="set-need">${CLUB_SET.needsContact(org.name)}</p>` : ""}<form class="card set-c" novalidate data-club><div class="set-two">${field("Club name", html`name="club" maxlength="80" autocomplete="organization"`, org.name)}${field("Contact email", html`name="contact" type="email" maxlength="120" autocomplete="email"`, org.contact_email || "")}</div><div class="set-save"><span>${CLUB_SET.contactHelp}</span><button class="btn set-cb" data-save>Save</button></div></form>${said("club")}`)}
${part("customize", "", html`<div class="card list"><div class="li"><button type="button" class="rw set-row" data-customize><span data-mark>${clubMark(org, 44)}</span><span class="rw-m"><span class="rw-n">${CLUB_SET.customize}</span><span class="rw-s">${CLUB_SET.customizeLine}</span></span><span class="rw-e">${icon("right", 16)}</span></button></div></div>`)}
${joins ? part("joining", "JOINING", html`<div class="set-js" role="radiogroup" aria-label="Joining">${joinCard("open", CLUB_SET.open)}${joinCard("approval", CLUB_SET.approval)}</div>`) : ""}
${typeof org.listed === "boolean" ? part("search", "", html`<div class="card list"><div class="li">${switchRow(...CLUB_SET.listed, toggle(CLUB_SET.listed[0], org.listed, html`data-listed`))}</div></div>`) : ""}
<section class="set-s" data-part="organizers"></section><section class="set-s" data-part="members"></section>
<section class="set-s" data-part="plan"></section>
${owner ? html`<div class="set-del" data-part="delete"><button type="button" class="more" data-delete>${CLUB_SET.remove}</button><span>${CLUB_SET.removeLine}</span></div>` : ""}`);
  const at = (sel) => box.querySelector(sel);
  const say = (key, text, bad = false) => { const p = at(`[data-said="${key}"]`); if (p) { p.textContent = text; p.classList.toggle("bad", bad); } };
  const color = () => {
    const c = /^#[0-9a-f]{6}$/i.test(org.color || "") ? org.color : "#1D5B3A";
    box.style.setProperty("--club", c);
    box.style.setProperty("--on", onColor(c));
    // As words: a pale color darkened on the light page, a dark one lightened on the dark one.
    box.style.setProperty("--club-l", lookColors(c).textLight);
    box.style.setProperty("--club-d", lookColors(c).text);
  };
  color();
  /// org_update, and everyone who shows the club told.
  async function save(patch) {
    const next = await rpc("org_update", { p_org_id: id, p_patch: patch });
    org = { ...org, ...patch, ...next };
    changed(org);
    if ("name" in patch || "color" in patch || "logo_url" in patch) forgetWho();
  }
  function drawLook() {
    color();
    draw(at("[data-mark]"), clubMark(org, 44));
    const b = at("[data-pick-club]");
    if (b) { draw(b, html`${clubMark(org, 32)}<span>${org.name}</span>${icon("chev", 17)}`); b.setAttribute("aria-label", `Club: ${org.name}. Pick another`); }
  }

  // ── Name and contact ──
  at("[data-club]").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = at("[name=club]").value.trim(), contact = at("[name=contact]").value.trim(), b = at("[data-save]");
    if (!name) { at("[name=club]").focus(); return say("club", CLUB_SET.noName, true); }
    if (emailProblem(contact)) { at("[name=contact]").focus(); return say("club", contact ? CLUB_SET.badContact : CLUB_SET.noContact, true); }
    b.disabled = true;
    say("club", SETTINGS.saving);
    try {
      await save({ name, ...(org.contact_needed || contact.toLowerCase() !== String(org.contact_email || "").toLowerCase() ? { contact_email: contact } : {}) });
      say("club", SETTINGS.saved);
      // As the server keeps it, unless it's being typed in again.
      for (const [field, was, now] of [["name", name, org.name], ["contact", contact, org.contact_email]]) { const input = at(`[name=${field === "name" ? "club" : field}]`); if (now && input.value.trim() === was) input.value = now; }
      if (!org.contact_needed) at(".set-need")?.remove();
      drawLook();
    } catch (failure) { say("club", failedWords(failure), true); }
    b.disabled = false;
  });

  // ── Joining and search: at once, and back again if it didn't save ──
  async function join(mode) {
    const was = org.join_mode;
    if (mode === was || s.joining) return;
    s.joining = true;
    const show = (m) => { for (const b of box.querySelectorAll("[data-join]")) { b.setAttribute("aria-checked", String(b.dataset.join === m)); b.tabIndex = b.dataset.join === m ? 0 : -1; } };
    show(mode);
    try { await save({ join_mode: mode }); } catch (failure) { show(was); toast(failedWords(failure)); }
    s.joining = false;
  }
  for (const b of box.querySelectorAll("[data-join]")) b.tabIndex = b.getAttribute("aria-checked") === "true" ? 0 : -1;
  async function listed(sw) {
    if (s.listing) return;
    s.listing = true;
    const on = sw.getAttribute("aria-checked") !== "true";
    sw.setAttribute("aria-checked", String(on));
    try { await save({ listed: on }); } catch (failure) { sw.setAttribute("aria-checked", String(!on)); toast(failedWords(failure)); }
    s.listing = false;
  }

  // ── Organizers and members ──
  const person = (name, sub, ends, { id: who, plain } = {}) => html`<div class="li set-p">${plain ? html`<span class="set-mail" aria-hidden="true">${icon("addp", 20)}</span>` : avatar({ name, id: who }, 40)}<span class="set-pw"><b title="${name}">${name}</b>${sub ? html`<span>${sub}</span>` : ""}</span>${ends ? html`<span class="set-pe">${ends}</span>` : ""}</div>`;
  const removal = (kind, i, label) => html`<button type="button" class="more set-red" data-remove="${kind}" data-i="${i}" aria-label="Remove ${label}">Remove</button>`;
  function drawPeople() {
    const list = s.people?.members || [], cap = s.people?.organizer_cap || org.organizer_cap || null, full = organizersFull(cap);
    draw(at("[data-part=organizers]"), html`<h2 class="caps">${organizersHead(cap, org.tier, list.length)}</h2>${s.people?.failure ? html`<p class="set-note">${failedWords(s.people.failure)}</p>` : html`<div class="card list">${list.map((m, i) => person(organizerLabel(m), organizerState(m), m.owner ? "" : html`${m.status === "declined" ? html`<button type="button" class="more" data-again-to="${m.email}" aria-label="Invite ${m.email} again">Invite again</button>` : ""}${removal("organizer", i, organizerLabel(m))}`, { id: m.account, plain: !m.joined }))}<div class="li">${full ? html`<span class="set-note">${curly(full)}</span>` : html`<button type="button" class="more set-c1" data-invite="organizer">${CLUB_SET.addOrganizer}</button>`}</div></div>`}${said("organizers")}`);
  }
  function drawCrew() {
    const list = s.crew?.members || [], invited = s.crew?.invited || [], total = Number(s.crew?.count) || list.length;
    const more = !s.all && (list.length > SHOWN || invited.length > 0);
    const rows = [...(s.all ? list : list.slice(0, SHOWN)).map((m, i) => person(m.name, "", removal("member", i, m.name), { id: m.account })), ...(s.all || !list.length ? invited.map((v, i) => person(v.email, "Invited · waiting", removal("invited", i, v.email), { plain: true })) : [])];
    draw(at("[data-part=members]"), html`<h2 class="caps">MEMBERS${total ? ` · ${total.toLocaleString("en-US")}` : ""}</h2>${s.crew?.failure ? html`<p class="set-note">${failedWords(s.crew.failure)}</p>` : html`<div class="card list">${rows.length ? rows.map((r) => r) : html`<div class="li"><span class="set-note">${CLUB_SET.noMembers}</span></div>`}<div class="li"><div class="set-ends">${more && list.length ? html`<button type="button" class="more set-c1" data-all>${total > SHOWN ? `Show all ${total.toLocaleString("en-US")}` : "Show invites"}</button>` : ""}<button type="button" class="more set-c1" data-invite="member">${CLUB_SET.invite}</button></div></div></div>`}${said("members")}`);
  }
  async function remove(kind, i) {
    const m = kind === "organizer" ? s.people.members[i] : kind === "member" ? s.crew.members[i] : s.crew.invited[i];
    const joined = kind === "member" || (kind === "organizer" && m.joined);
    const label = kind === "organizer" ? organizerLabel(m) : m.name || m.email;
    const who = joined && m.account ? { p_account: m.account } : { p_email: m.email };
    const act = async () => {
      if (kind === "organizer") { const next = await rpc("org_member_remove", { p_org_id: id, ...who }); s.people = next?.members ? next : await rpc("org_members", { p_org_id: id }); }
      else { const next = await rpc("club_member_remove", { p_org_id: id, ...who }); s.crew = next?.members ? next : await rpc("club_members", { p_org_id: id }); }
    };
    const gone = await ask(joined
      ? { title: `Remove ${label} from ${org.name}?`, line: kind === "organizer" ? "They can’t plan the club’s drives after this." : "", action: "Remove", act }
      : { title: "Cancel this invite?", line: `${label} can’t use it after this.`, action: "Cancel Invite", cancel: "Keep", act });
    if (!gone || !alive()) return;
    if (kind === "organizer") drawPeople(); else drawCrew();
    const key = kind === "organizer" ? "organizers" : "members";
    say(key, joined ? `${label} removed.` : `Invite to ${label} cancelled.`);
    at(`[data-part=${key}] [data-invite]`)?.focus({ preventScroll: true });
  }

  /// + Add an organizer (one address), + Invite members (up to 50).
  function invite(kind) {
    const one = kind === "organizer", title = one ? "Add an organizer" : "Invite members", go = one ? "Add" : "Invite";
    const { box: win, close } = openWindow(html`<h2 class="h1 dlg-t">${title}</h2><p class="dlg-p">${one ? "They get an email, and join when they accept. Organizers plan the club’s drives." : `They get an email to join ${org.name}.`}</p><form class="set-inv" novalidate>${one ? field("Their email", html`name="emails" type="email" maxlength="120" autocomplete="off"`) : html`<label class="fld">Their emails<textarea name="emails" rows="4" autocomplete="off" placeholder="One per line, or separated by commas"></textarea></label>`}<p class="dlg-err" role="alert" hidden></p><div class="dlg-two"><button type="button" class="btn quiet big" data-close>Cancel</button><button class="btn big" data-go>${go}</button></div></form>`, { label: title, wide: 440 });
    const input = win.querySelector("[name=emails]"), b = win.querySelector("[data-go]"), err = win.querySelector(".dlg-err");
    const stop = (text) => { err.textContent = text; err.hidden = !text; b.disabled = false; b.textContent = go; if (text) input.focus(); };
    input.focus();
    input.addEventListener("input", () => { err.hidden = true; });
    win.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (b.disabled) return;
      const emails = emailsIn(input.value);
      if (one ? emails.length !== 1 || emailProblem(input.value) : !emails.length) return stop(one ? "Add their email address." : "Type at least one email address.");
      if (emails.length > 50) return stop("Up to 50 at a time.");
      b.disabled = true;
      b.textContent = one ? "Adding…" : "Inviting…";
      err.hidden = true;
      let words;
      try { words = one ? await inviteOrganizer(emails[0]) : await inviteMembers(emails); } catch (failure) { return stop(failedWords(failure)); }
      close();
      say(one ? "organizers" : "members", words);
    });
  }
  async function inviteOrganizer(email) {
    const next = await rpc("org_member_invite", { p_org_id: id, p_emails: [email], p_role: "organizer" });
    s.people = next?.members ? next : await rpc("org_members", { p_org_id: id });
    if (alive()) drawPeople();
    if (!(next?.added > 0)) return `${email} is already an organizer or invited.`;
    let failure = null;
    await inviteSend({ org_id: id, email }).catch((e) => { failure = e; });
    return curly(inviteWords(email, failure));
  }
  async function inviteMembers(emails) {
    const got = await rpc("club_member_invite", { p_org_id: id, p_emails: emails });
    // One email each, in turn (org-invite-send counts them).
    const sends = [];
    for (const email of got?.to_send || []) {
      try { await inviteSend({ org_id: id, email }); sends.push({ email }); }
      catch (failure) { sends.push({ email, failure }); if (failure?.code === "too_many") break; }
    }
    s.crew = got?.members ? got : await rpc("club_members", { p_org_id: id });
    if (alive()) drawCrew();
    return curly(inviteSummary(got?.added || 0, got?.skipped || 0, sends));
  }

  // ── Plan and billing: Stripe's own page, or the upgrade window ──
  function drawPlan() {
    const p = planRow(org, s.plan, clubPrice());
    const inner = html`${lead("star")}<span class="rw-m"><span class="rw-n">${p.name}</span>${p.line ? html`<span class="rw-s">${p.line}</span>` : ""}</span>`;
    draw(at("[data-part=plan]"), html`<h2 class="caps">PLAN AND BILLING</h2><div class="card list"><div class="li">${p.act ? html`<button type="button" class="rw set-row" data-plan="${p.act}">${inner}<span class="rw-e">${icon("right", 16)}</span></button>` : html`<div class="rw">${inner}</div>`}</div></div>${owner ? "" : html`<p class="set-note"><span>${CLUB_SET.notOwner}</span></p>`}${said("plan")}`);
  }
  async function openPlan(b) {
    if (b.dataset.plan === "upgrade") return openReady(org);
    b.disabled = true;
    say("plan", "Opening Stripe…");
    try { location.href = (await billing({ action: "portal", org_id: id })).url; } catch (failure) { say("plan", failedWords(failure), true); b.disabled = false; }
  }

  // ── Delete, asked twice ──
  async function drop() {
    const drives = neverPaid(org) ? await rpc("org_drives", { p_org_id: id }).catch(() => null) : [];
    const why = deleteStop(org, Array.isArray(drives) ? drives.length : null);
    if (why) return toast(why);
    const others = (s.people?.members || []).filter((m) => !m.owner).length, w = clubDeleteWords(org.name, 0, others);
    if (!(await ask({ title: w.first.h, line: curly(w.first.p), action: "Delete Club" }))) return;
    const gone = await ask({ title: w.second.h, line: curly(w.second.p), action: "Yes, Delete It", act: () => billing({ action: "delete", org_id: id }).catch((failure) => { throw new Error(failedWords(failure)); }) });
    if (!gone) return;
    forgetWho();
    location.href = "/";
  }

  drawPeople(); drawCrew(); drawPlan();
  const customize = async () => {
    const { editLook } = await import("/assets/app-settings-look.js?v=ebda4d7b56");
    await editLook(org, save);
    if (alive()) drawLook();
  };
  if (section === "customize") customize();
  box.onclick = (e) => {
    const on = (sel) => e.target.closest?.(sel);
    if (on("[data-pick-club]")) toggleMenu(on("[data-pick-club]"), orgs.map((o) => ({ label: o.id === id ? org.name : o.name, icon: o.id === id ? "check" : "", run: () => { if (o.id !== id) pick(o.id); } })), { label: "Your clubs" });
    else if (on("[data-customize]")) customize();
    else if (on("[data-join]")) join(on("[data-join]").dataset.join);
    else if (on("[data-listed]")) listed(on("[data-listed]"));
    else if (on("[data-invite]")) invite(on("[data-invite]").dataset.invite);
    else if (on("[data-again-to]")) { const b = on("[data-again-to]"), email = b.dataset.againTo; b.disabled = true; inviteOrganizer(email).then((words) => say("organizers", words), (failure) => { b.disabled = false; say("organizers", failedWords(failure), true); }); }
    else if (on("[data-remove]")) remove(on("[data-remove]").dataset.remove, +on("[data-remove]").dataset.i);
    else if (on("[data-all]")) { s.all = true; drawCrew(); box.querySelectorAll("[data-part=members] .set-p")[SHOWN]?.querySelector("button")?.focus({ preventScroll: true }); }
    else if (on("[data-plan]")) openPlan(on("[data-plan]"));
    else if (on("[data-delete]")) drop();
  };
  box.onkeydown = (e) => {
    if (!e.target.matches?.("[data-join]") || !/^Arrow/.test(e.key)) return;
    e.preventDefault();
    const other = box.querySelector(`[data-join]:not([data-join="${e.target.dataset.join}"])`);
    join(other.dataset.join);
    other.focus();
  };
}
