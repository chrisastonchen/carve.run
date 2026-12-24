// A club's page (carve.run/club/<token>; mockups ClubVisitor, ClubMember,
// ClubOrganizer, ClubEmpty and the phone's), with its map, its members, a
// member's profile and the requests to join under the same address (?map,
// ?members, ?person=, ?requests), so the browser's Back works.
// mountClub({ token, org }) fills a page: by the club's link, or by its id
// for a club without one (/club/?org=).
import { SESSION_KEY, store } from "/assets/carve-session.js?v=9a2cb34985";
import { clubMark, draw, html, icon, onColor, url } from "/assets/app-ui.js?v=2f69c64595";
import { circle, driveCard, routePoints, wireCards } from "/assets/app-cards.js?v=2c6cf1135a";
import { daySpan, decode, distance, line } from "/assets/app-data.js?v=e7a0bda6f4";
import { clubsMine, mountShell, shellClub } from "/assets/app-shell.js?v=d61f8dbeff";
import { ask, toggleMenu } from "/assets/app-window.js?v=566a3b8cff";
import { inviteSend, linkRpc, rpc, select } from "/assets/club-api.js?v=7bd1db9778";
import { coverOf, coverYOf } from "/assets/club-look.js?v=330d5446f2";
import { lookSrc } from "/assets/club-words.js?v=1a3ce6bfeb";
import { JOIN_WORDS, joinOrSignIn, takePendingJoin } from "/assets/join-step.js?v=323f75c673";
import { newDriveHref } from "/assets/new-drive-words.js?v=af1bb2bad8";
import { BY_TIER } from "/assets/plans.js?v=b09e29c7f1";
import { signAlbum } from "/assets/photo-upload.js?v=9e5622b6f2";
import { count } from "/assets/site-events.js?v=a350325606";
import { forgetWho } from "/assets/who.js?v=776469678f";
import { CLUB, addressOf, draftCards, inOrder, leaveWords, mapRows, pastCards, underName, upcomingCard, viewOf } from "./app-club-words.js";

const TOKEN = /^[2-9a-km-np-zA-HJ-NP-Z]{12}$/;
const PENDING_REQUEST = "carve.club.request"; // a request waiting in this tab through sign-in
const signedIn = () => !!store.get(SESSION_KEY)?.refresh_token;
const pending = { get: () => { try { return sessionStorage.getItem(PENDING_REQUEST); } catch { return null; } }, set: (v) => { try { v ? sessionStorage.setItem(PENDING_REQUEST, v) : sessionStorage.removeItem(PENDING_REQUEST); } catch { /* private mode */ } } };

export function mountClub({ token = "", org = "" } = {}) {
  let main = document.getElementById("club");
  if (!main) { main = document.createElement("main"); main.id = "club"; document.body.append(main); }
  main.className = "pg";
  draw(main, html`<div data-page><div class="cb-cover" aria-busy="true"></div></div><div data-sub hidden></div>`);
  const pageBox = main.querySelector("[data-page]"), sub = main.querySelector("[data-sub]");
  // The answer (club_view or club_page), its row of the person's own clubs, and what an organizer has besides.
  const s = { answer: null, mine: null, plan: null, drafts: [], signed: {} };
  const role = () => s.answer?.role || null;
  const club = () => ({ ...s.answer?.club, ...(s.mine?.place ? { place: s.mine.place } : {}), member_count: s.mine?.member_count ?? s.answer?.club?.member_count });
  const id = () => s.answer?.org_id || org;
  const name = () => club().name || "the club";
  const clubLink = () => (token ? `https://carve.run/club/${token}` : "");

  if (signedIn()) mountShell({ key: "clubs", club: token || org });
  else if (document.querySelector("header.bar")) import("/assets/site-bar.js?v=c14147a8ac");

  // ── Loading ──
  async function load() {
    const inside = signedIn();
    const [answer, mine] = await Promise.all([
      token ? linkRpc("club_view", { p_token: token }) : linkRpc("club_page", { p_org: org }),
      inside ? clubsMine().then((c) => c || rpc("clubs_mine").catch(() => null)) : null,
    ]);
    const next = { answer, mine: null, plan: null, drafts: [], signed: {} };
    if (answer.role) next.mine = (Array.isArray(mine) ? mine : []).find((c) => c.id === answer.org_id) || null;
    const drives = answer.role ? [...(answer.drives?.upcoming || []), ...(answer.drives?.past || [])] : [...(answer.upcoming || []), ...(answer.past || [])];
    const organizer = answer.role === "organizer";
    const [signed, drafts, plans] = await Promise.all([
      signAlbum(drives.map((d) => d.picture).filter((p) => p?.source === "album" && p.path).map((p) => p.path)).catch(() => ({})),
      organizer ? rpc("drafts_mine", { p_clubs: true }).catch(() => []) : [],
      organizer ? rpc("orgs_mine").catch(() => null) : null,
    ]);
    next.signed = signed;
    next.drafts = draftCards(drafts, answer.org_id);
    next.plan = (Array.isArray(plans) ? plans : []).find((o) => o.id === answer.org_id) || null;
    // A draft's routes are the organizer's own: their miles.
    const ids = [...new Set(next.drafts.flatMap((d) => d.routes))].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    const rows = ids.length ? await select("routes", `id=in.(${ids.join(",")})&select=id,meters:payload->pathDistanceMeters`).catch(() => []) : [];
    const far = new Map((Array.isArray(rows) ? rows : []).map((r) => [String(r.id).toLowerCase(), Number(r.meters) || 0]));
    for (const d of next.drafts) d.meters = d.routes.reduce((sum, r) => sum + (far.get(String(r).toLowerCase()) || 0), 0);
    Object.assign(s, next);
    if (!token && answer.club?.share_token) token = answer.club.share_token;
  }
  async function reload() {
    try { await load(); } catch { /* what's drawn stays */ }
    drawPage();
    show();
  }

  // ── The page ──
  const cover = () => coverOf(s.answer?.club);
  /// The picture the server picked for this person (0227), or the club's cover.
  function pictureOf(d) {
    const p = d.picture || {};
    if (p.source === "album") return s.signed[p.path] || url(p.url) || cover();
    if (p.source === "map" && p.map_token) return `/map/${encodeURIComponent(p.map_token)}.png`;
    return url(lookSrc(p.url)) || url(d.photo_url) || url(d.cover?.url) || cover();
  }
  /// All its days, as the drive's page shares it.
  const span = (d) => { const days = (d.days || []).map((x) => x.date).filter(Boolean).sort(); return daySpan(d.first_day || days[0], d.last_day || days.at(-1)); };
  const shareOf = (d, card, photo) => (card.route && !card.early ? { name: card.name, line: span(d), photo, token: card.route.token, club: { share_token: token, color: club().color } } : { locked: true, name: card.name, line: span(d), color: club().color, link: clubLink() });
  function upcoming(d) {
    const c = upcomingCard(d, { club: name(), role: role() });
    const photo = d.route?.photo?.url && !d.picture && !d.photo_url ? d.route.photo.url : pictureOf(d);
    // No small map over a picture that is the map (inset, 0227).
    return driveCard({ ...c, photo, route: c.route && d.picture?.inset !== false && { key: c.route.token, points: () => routePoints(c.route.token) },
      save: role() && c.route && !c.early ? c.route.token : null, share: clubLink() || c.route ? shareOf(d, c, photo) : null });
  }
  function past(c) {
    const d = c.drive;
    const isMap = d ? d.picture?.source === "map" : !url(c.picture);
    const photo = d ? pictureOf(d) : url(c.picture) || `/map/${encodeURIComponent(c.token)}.png`;
    const road = !isMap && c.route && (c.road || d?.picture?.inset);
    return driveCard({ small: true, href: c.href, name: c.name, facts: c.facts, photo,
      route: road ? { key: c.route, points: () => (c.road ? decode(c.road) : routePoints(c.route)) } : null,
      // No route open to them: the club's page, as the drive's own page shares it.
      share: c.route ? { name: c.name, line: c.line, photo, token: c.route, ...(d ? { club: { share_token: token, color: club().color } } : {}) } : clubLink() ? { locked: true, listed: !d?.route_hidden, name: c.name, line: c.line, color: club().color, link: clubLink() } : null });
  }
  const draft = (d) => html`<div class="card cb-draft" data-draft="${d.id}"><a class="cb-dl" href="${newDriveHref(id(), d.id)}" tabindex="-1">${d.routes[0] ? html`<span class="cb-dmini"><span data-road="${d.routes[0]}" hidden></span></span>` : html`<span class="cb-dmini">${icon("map", 22)}</span>`}<span class="cb-dw"><b>${d.name}</b><span class="cb-wide">${line("Draft", d.day, d.meters > 0 && distance(d.meters))}</span><span class="cb-tight">${line("Draft", d.day)}</span></span></a><a class="btn quiet" href="${newDriveHref(id(), d.id)}" aria-label="${`Continue ${d.name}`}">Continue</a>${circle("dots", "Draft menu", html`data-draft-menu aria-haspopup="menu" aria-expanded="false"`)}</div>`;
  const part = (title, body, end = "") => html`<section class="part"><div class="part-h"><h2 class="h2">${title}</h2>${end}</div>${body}</section>`;
  const sideRow = (href, lead, label, end, inside = true) => html`<a class="cb-side" href="${href}"${inside ? html` data-go` : ""}>${icon(lead, 22)}<span>${label}</span>${end}${icon("right", 16)}</a>`;
  const newDrive = (cls, plus) => html`<a class="btn cb-c ${cls}" href="${newDriveHref(id())}" data-new>${plus ? icon("plus", 18) : ""}${CLUB.newDrive}</a>`;

  /// What a visitor can do: join, ask to, answer an invitation.
  function joining() {
    const a = s.answer, state = a.request?.state || "none";
    const asks = a.club?.join_mode ? a.club.join_mode === "approval" : a.can_join === false;
    const button = (label, act, off = false) => html`<button type="button" class="btn cb-main ${off ? "off" : "cb-c"}" data-act="${act}"${off ? html` disabled` : ""}>${label}</button>`;
    const under = (words) => html`<p class="cb-fine">${words}</p>`;
    const said = html`<p class="cb-said" role="status"></p>`;
    if (a.invite) return html`${button(CLUB.accept, "accept")}${under(CLUB.invited(name()))}${said}`;
    if (!asks) return html`${button(CLUB.join, "join")}${under(CLUB.open)}${said}`;
    if (state === "pending") return html`${button(CLUB.requested, "", true)}${under(CLUB.waiting)}<button type="button" class="more cb-cancel" data-act="cancel">${CLUB.cancel}</button>${said}`;
    if (state === "declined" && a.request.again_after) return html`${button(CLUB.ask, "", true)}${under(CLUB.again(new Date(a.request.again_after).toLocaleDateString("en-US", { month: "short", day: "numeric" })))}${said}`;
    return html`${button(CLUB.ask, "request")}${under(CLUB.approval)}${said}`;
  }

  function drawPage() {
    const a = s.answer, c = club(), who = role(), organizer = who === "organizer";
    const color = /^#[0-9a-f]{6}$/i.test(c.color || "") ? c.color : "#1D5B3A"; // none of its own: Carve's, as in the app
    main.style.setProperty("--cb", color);
    main.style.setProperty("--cb-on", onColor(color));
    const up = inOrder((who ? a.drives?.upcoming : a.upcoming) || []);
    const drives = (who ? a.drives?.past : a.past) || [];
    const before = pastCards(drives, a.routes);
    const started = s.drafts.length > 0 || up.length > 0 || drives.length > 0;
    const members = Number(c.member_count) || 0, waiting = Number(s.mine?.requests) || 0;
    const mapPill = who && mapRows(a.routes).length ? html`<a class="cb-pill cb-c" href="${at("map")}" data-go>${icon("map", 17)}Map</a>` : "";
    const first = html`<div class="card cb-first"><h2>${CLUB.first.title}</h2><p>${CLUB.first.line}</p>${newDrive("", false)}</div>`;
    const feed = [
      organizer && !started && first,
      s.drafts.length > 0 && html`<section class="part cb-drafts"><h2 class="h2">${CLUB.drafts}</h2>${s.drafts.map(draft)}</section>`,
      up.length > 0 && part(CLUB.upcoming, html`<div class="dcs">${up.map(upcoming)}</div>`),
      who && started && !up.length && part(CLUB.upcoming, html`<p class="cb-none">${CLUB.noUpcoming}</p>`),
      before.length > 0 && part(CLUB.past, html`<div class="cb-past">${before.map(past)}</div>`, mapPill),
      !organizer && !up.length && !before.length && html`<p class="cb-none">${CLUB.none(name())}</p>`,
    ].filter(Boolean);
    const rows = who ? [
      organizer && waiting > 0 && sideRow(at("requests"), "addp", "Requests", html`<b class="cb-n">${waiting > 99 ? "99+" : waiting}</b>`),
      sideRow(at("members"), "people", "Members", members ? html`<span class="cb-v">${members.toLocaleString("en-US")}</span>` : ""),
      organizer && sideRow(`/club/settings/?org=${encodeURIComponent(id())}`, "gear", CLUB.settings, "", false),
    ].filter(Boolean) : [];
    const side = html`${organizer ? (started ? newDrive("cb-main", true) : "") : who ? html`<button type="button" class="btn off cb-main cb-joined" data-act="leave">${icon("check", 18)}${CLUB.joined}</button>` : html`<div class="cb-join">${joining()}</div>`}${rows.length ? html`<div class="card list">${rows.map((r, i) => html`<div class="li${organizer && i === rows.length - 1 ? " cb-set" : ""}">${r}</div>`)}</div>` : ""}`;
    draw(pageBox, html`<header><div class="cb-cover"><img src="${url(cover())}" alt="" style="object-position:50% ${coverYOf(a.club)}">${circle("dots", CLUB.menu, html`data-menu aria-haspopup="menu" aria-expanded="false"`, 44)}</div><div class="pg-in cb-head">${clubMark(c, 64)}<div><h1 class="h1">${c.name}${c.verified ? html`<span class="cb-seal" role="img" aria-label="Verified">${icon("seal", 22)}</span>` : ""}</h1>${underName(c) ? html`<span class="cb-under">${underName(c)}</span>` : ""}</div></div></header>
<div class="pg-in two cb-two"><div class="feed">${feed}</div><aside>${side}</aside></div>`);
    wireCards(pageBox);
    drawDraftRoads();
  }
  function drawDraftRoads() {
    const boxes = [...pageBox.querySelectorAll("[data-road]")];
    if (!boxes.length) return;
    Promise.all([import("/assets/app-mini.js?v=42f68c7f9d"), import("/assets/app-data.js?v=e7a0bda6f4")]).then(([{ miniMap }, { pathOf }]) => {
      for (const b of boxes) miniMap(b, `route:${b.dataset.road}`, async () => pathOf((await select("routes", `id=eq.${encodeURIComponent(b.dataset.road)}&select=payload`).catch(() => []))?.[0]?.payload));
    }).catch(() => {});
  }
  // A picture that won't load gives way to the club's cover, then to none.
  main.addEventListener("error", (e) => {
    if (e.target.tagName !== "IMG") return;
    if (e.target.closest(".dc-pic, .cb-cover") && !e.target.dataset.second && !e.target.closest("[data-mini]")) { e.target.dataset.second = "1"; e.target.style.visibility = ""; e.target.src = e.target.closest(".cb-cover") ? coverOf({}) : cover(); } else e.target.remove();
  }, true);

  // ── Where in the club ──
  const here = () => viewOf(location.search, location.hash);
  const at = (part, person) => addressOf(location.pathname, location.search, part, person);
  let open = null, shown = "", opener = null, mapView = null;
  /// Another part of the club, a step further in the browser's history.
  function go(href) {
    opener = open?.view === "page" ? document.activeElement : opener;
    history.replaceState({ ...history.state, y: scrollY }, "");
    history.pushState({ club: true, y: 0 }, "", href);
    show();
  }
  /// Back to where they came from, or, opened straight here, to the part above.
  function back() {
    if (history.state?.club) return history.back();
    history.replaceState({ y: 0 }, "", at(open?.view === "person" ? "members" : ""));
    show();
  }
  async function show(y = 0) {
    let v = here();
    const allowed = v.view === "page" || (v.view === "requests" ? role() === "organizer" : !!role() && (v.view !== "map" || mapRows(s.answer.routes).length > 0));
    if (!allowed) { history.replaceState(history.state, "", at("")); v = { view: "page" }; }
    const key = `${v.view}:${v.person || ""}`;
    const moved = shown && shown !== key;
    if (shown === key && v.view !== "page") return;
    shown = key;
    open = v;
    mapView?.destroy();
    mapView = null;
    const inPage = v.view === "page";
    pageBox.hidden = !inPage;
    sub.hidden = inPage;
    document.documentElement.classList.toggle("cb-mapping", v.view === "map");
    sub.className = v.view === "map" ? "cb-map" : "";
    delete sub.dataset.ready;
    draw(sub, "");
    const title = { page: "", map: "Map · ", members: "Members · ", person: "Members · ", requests: "Requests · " }[v.view];
    document.title = `${title}${name()} | Carve`;
    if (inPage) {
      if (moved) { scrollTo(0, y); if (opener?.isConnected) opener.focus({ preventScroll: true }); }
      return;
    }
    if (moved) scrollTo(0, 0);
    const mine = shown;
    const alive = () => shown === mine;
    const ctx = { org: id(), club: club(), organizer: role() === "organizer", person: v.person, alive, at: { person: (p) => at("person", p) }, answered };
    try {
      if (v.view === "map") {
        const { clubMap } = await import("./app-club-map.js");
        if (alive()) mapView = clubMap(sub, { club: club(), routes: s.answer.routes, close: back });
      } else {
        const people = await import("./app-club-people.js");
        if (alive()) await people[{ members: "membersView", person: "personView", requests: "requestsView" }[v.view]](sub, ctx);
      }
    } catch { if (alive()) note(sub, CLUB.failed, () => { shown = ""; show(); }); }
    if (alive() && moved) { scrollTo(0, y); sub.querySelector("[data-head]")?.focus({ preventScroll: true }); }
  }
  addEventListener("popstate", () => { if (s.answer) show(history.state?.y || 0); });

  /// A request answered: the row's number, the members, and the menu's.
  function answered({ left, approved }) {
    if (s.mine) { s.mine = { ...s.mine, requests: left, member_count: (Number(s.mine.member_count) || 0) + (approved ? 1 : 0) }; drawPage(); }
    document.dispatchEvent(new Event("carve:notifications-changed"));
  }
  function note(box, words, again) {
    draw(box, html`<div class="cb-note" role="alert"><p>${words}</p>${again ? html`<button type="button" class="btn quiet" data-retry>Try Again</button>` : ""}</div>`);
    box.querySelector("[data-retry]")?.addEventListener("click", again);
  }

  // ── Joining, asking, leaving ──
  const say = (words) => { const p = pageBox.querySelector(".cb-said"); if (p) p.textContent = words; };
  const signIn = () => !!window.carveSignIn?.({ join: true, returnTo: location.pathname + location.search });
  /// Runs one of them with its button off; what fails is said under it.
  async function act(button, words, run) {
    button.disabled = true;
    say(words);
    try {
      if ((await run()) === false) { say(""); button.disabled = false; return; }
      await reload();
      pageBox.querySelector(".cb-joined, [data-act]:not(:disabled)")?.focus({ preventScroll: true });
    } catch (failure) {
      button.disabled = false;
      say(failure.message);
    }
  }
  const fail = (words) => { throw new Error(words); };
  const plain = { "no_sign_in": CLUB.noSignIn };
  async function join() {
    try { return (await joinOrSignIn(token)) ? true : false; } catch (failure) { return fail(plain[failure.code] || JOIN_WORDS[failure.code]?.replace(/'/g, "’") || CLUB.joinFailed); }
  }
  async function request() {
    if (!signedIn()) {
      pending.set(id());
      if (signIn()) return false;
      pending.set(null);
      fail(CLUB.noSignIn);
    }
    try {
      const got = await rpc("club_request_join", { p_org: id() });
      const inNow = got?.state === "member" || got?.joined;
      if (inNow) count("Club Joined", { via: "club_page" });
      else count("Club Join Requested", { via: "club_page" });
      if (inNow) forgetWho();
    } catch (failure) {
      if (failure?.code === "member") forgetWho(); else fail(failure?.code === "too_many" ? CLUB.tooMany : CLUB.askFailed);
    }
    return true;
  }
  async function cancel() { try { await rpc("club_request_cancel", { p_org: id() }); } catch { fail(CLUB.cancelFailed); } }
  async function accept() {
    if (!signedIn()) return signIn() ? false : fail(CLUB.noSignIn);
    try { await inviteSend({ action: "answer", accept: true, org_id: id() }); forgetWho(); } catch { fail(CLUB.joinFailed); }
  }
  async function leave() {
    const organizer = role() === "organizer";
    const w = leaveWords(name(), organizer);
    if (!(await ask({ title: w.title, line: w.line, action: w.action, act: async () => { try { await rpc("club_leave", { p_org_id: id() }); } catch { throw new Error(w.failed); } } }))) return;
    if (organizer) count("Club Left", { role: "organizer" });
    else count("Club Left", { role: "member" });
    forgetWho();
    await reload();
    scrollTo(0, 0);
  }

  // ── Menus and presses ──
  const goTo = (href) => () => { location.href = href; };
  async function share() {
    const { openShare } = await import("/assets/app-share.js?v=27a8dc9706");
    openShare({ kind: "club", name: name(), line: underName(club()), photo: url(cover()), link: clubLink() });
  }
  function clubMenu(button) {
    const organizer = role() === "organizer", settings = `/club/settings/?org=${encodeURIComponent(id())}`;
    // The last organizer can't leave (clubs_mine says).
    const canLeave = role() === "member" || (organizer && s.mine?.last_organizer === false);
    toggleMenu(button, [
      ...(organizer ? [{ label: CLUB.customize, icon: "pencil", run: goTo(`${settings}&section=customize`) }, { label: CLUB.settings, icon: "gear", run: goTo(settings) }] : []),
      ...(clubLink() ? [{ label: CLUB.share, icon: "share", run: share }] : []),
      ...(canLeave ? ["-", { label: CLUB.leave(name()), icon: "x", danger: true, run: leave }] : []),
    ], { label: CLUB.menu });
  }
  function draftMenu(button) {
    const draftId = button.closest("[data-draft]").dataset.draft;
    const d = s.drafts.find((x) => x.id === draftId), w = CLUB.draftGone;
    toggleMenu(button, [{ label: "Delete draft", icon: "trash", danger: true, run: async () => {
      if (!(await ask({ title: w.title, line: `${d.name} will be gone for good.`, action: w.action, act: async () => { try { await rpc("draft_delete", { p_id: draftId }); } catch { throw new Error(w.failed); } } }))) return;
      s.drafts = s.drafts.filter((x) => x.id !== draftId);
      drawPage();
    } }], { label: "Draft menu" });
  }
  /// The free drive is made and there's no plan: said before the form, not after it.
  let asking = null; // one window, however often it's pressed
  const upgrade = () => (asking ??= import("/assets/app-start-ready.js?v=c1f8f174b1").then((m) => m.openReady(s.plan)).catch(() => { location.href = newDriveHref(id()); }).finally(() => { asking = null; }));
  const needsClub = () => !!s.plan && BY_TIER[s.plan.tier]?.for !== "organizers" && !!s.plan.free_drive_state && s.plan.free_drive_state !== "open";

  main.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    const plainClick = !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0;
    const link = target?.closest("a[data-go]");
    if (link && plainClick) { e.preventDefault(); return go(link.getAttribute("href")); }
    if (target?.closest("[data-new]") && plainClick && needsClub()) { e.preventDefault(); return upgrade(); }
    if (target?.closest("[data-back]")) return back();
    if (target?.closest("[data-again]")) { shown = ""; return show(); }
    const menu = target?.closest("[data-menu]");
    if (menu) return clubMenu(menu);
    const drafts = target?.closest("[data-draft-menu]");
    if (drafts) return draftMenu(drafts);
    const button = target?.closest("[data-act]");
    if (!button || button.disabled) return;
    const what = button.dataset.act;
    if (what === "leave") return leave();
    // An Open club without its link (opened by its id) joins through the same call as asking.
    if (what === "join") return act(button, CLUB.joining, () => (token ? join() : request()));
    if (what === "request") return act(button, "", request);
    if (what === "cancel") return act(button, "", cancel);
    if (what === "accept") return act(button, CLUB.joining, accept);
  });
  document.addEventListener("carve:route-out", reload);

  // ── Opening ──
  async function start() {
    // Signed in by the app's hand-off first, when there's one.
    await (window.carveHandoffDone || null);
    if (signedIn() && !document.getElementById("shell")) mountShell({ key: "clubs", club: token || org });
    if (!org && !TOKEN.test(token)) return note(pageBox, CLUB.badLink);
    try { await load(); } catch (failure) {
      return failure?.code === "not_found" ? note(pageBox, CLUB.gone) : note(pageBox, CLUB.failed, () => { draw(pageBox, html`<div class="cb-cover" aria-busy="true"></div>`); start(); });
    }
    shellClub(token || org);
    drawPage();
    show();
    // Back from signing in: the join or request that waited in this tab, once.
    if (role() || !signedIn()) return;
    const button = () => pageBox.querySelector(".cb-join [data-act]:not(:disabled)");
    if (token && takePendingJoin(token)) { if (button()) act(button(), CLUB.joining, join); }
    else if (pending.get() && pending.get() === id()) { pending.set(null); if (button()?.dataset.act === "request" || button()?.dataset.act === "join") act(button(), "", request); }
  }
  start();
}
