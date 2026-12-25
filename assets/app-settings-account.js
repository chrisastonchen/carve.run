// Settings › Account (mockups SettingsAccount, PhoneSettings): name, picture,
// garage, the emails, Sign out. Each change saves as it's made.
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { avatar, draw, html, url } from "/assets/app-ui.js?v=2f69c64595";
import { field, toggle } from "/assets/app-cards.js?v=5e60585eac";
import { ask, toast } from "/assets/app-window.js?v=566a3b8cff";
import { ensureProfile, rpc, select, sessionUserId, update } from "/assets/club-api.js?v=7bd1db9778";
import { jpegOf } from "/assets/photo-upload.js?v=9e5622b6f2";
import { carLine, editCar, loadGarage } from "/assets/app-settings-garage.js?v=0955b7bbb7";
import { signOut } from "/assets/app-settings-signout.js?v=60698ef99b";
import { CARS_MOST, EMAILS, GARAGE, SETTINGS } from "/assets/app-settings-words.js?v=da60ada205";

export const part = (key, title, body) => html`<section class="set-s"${key ? html` data-part="${key}"` : ""}>${title ? html`<h2 class="caps">${title}</h2>` : ""}${body}</section>`;
export const switchRow = (name, line, sw) => html`<div class="set-sw"><span><b>${name}</b>${line ? html`<span>${line}</span>` : ""}</span>${sw}</div>`;
/// The menu on the page has their name, picture and clubs: asked again.
export const tellMenu = () => { window.dispatchEvent(new Event("carve:who")); };

const PUBLIC = "/storage/v1/object/public/avatars/";
async function store(path, options) {
  const token = await accessToken().catch(() => null);
  if (!token) throw new Error("Sign in again to change your picture.");
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/avatars/${path}`, { ...options, headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}`, ...options.headers } }).catch(() => null);
  if (!r?.ok) throw new Error("Couldn’t upload the photo. Check your connection and try again.");
}
const own = () => String(sessionUserId()).toLowerCase();
/// The photo this account uploaded before, gone; one left behind costs nothing.
function dropOld(src) {
  const path = String(src || "").split(PUBLIC)[1];
  if (path?.startsWith(`${own()}/`)) store(path, { method: "DELETE" }).catch(() => {});
}

export async function accountTab(box, { alive }) {
  const me = sessionUserId();
  const [profiles, garage, emails] = await Promise.all([
    select("profiles", `id=eq.${encodeURIComponent(me)}&select=id,username,display_name,avatar_url,first_name,last_name`),
    loadGarage().catch(() => null), rpc("notification_settings").then((a) => a?.types || [], () => null),
  ]);
  if (!alive()) return;
  const profile = profiles?.[0] || { id: me, username: "", avatar_url: null };
  let cars = garage;
  const names = { first: profile.first_name || "", last: profile.last_name || "" };
  // Someone from before first and last names: what they're called, to correct.
  if (!names.first && !names.last && profile.display_name) { const all = profile.display_name.trim().split(/\s+/); names.first = all.shift() || ""; names.last = all.join(" "); }
  const calledNow = () => [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.display_name || profile.username;
  const type = (key) => emails?.find((t) => t.type === key);
  const known = EMAILS.filter(([key]) => typeof type(key)?.email === "boolean");
  const emailSwitch = (key, label) => toggle(label, type(key).email, html`data-email="${key}"`);
  const promo = typeof type("marketing")?.email === "boolean";

  draw(box, html`${part("name", "NAME", html`<form class="card set-c" novalidate><div class="set-two">${field("First name", html`name="first" maxlength="40" autocomplete="given-name"`, names.first)}${field("Last name", html`name="last" maxlength="40" autocomplete="family-name"`, names.last)}</div><button hidden></button></form><p class="set-said" data-said="name" role="status"></p>`)}
${part("picture", "PROFILE PICTURE", html`<div class="card set-c" data-picture></div><p class="set-said" data-said="picture" role="status"></p>`)}
${part("garage", "GARAGE", html`<div data-garage></div>`)}
${known.length || emails === null ? part("emails", "EMAIL NOTIFICATIONS", html`${known.length ? html`<div class="card list">${known.map(([key, label]) => html`<div class="li">${switchRow(label, "", emailSwitch(key, label))}</div>`)}</div>` : html`<p class="set-note">Couldn’t load your email settings. Reload the page to try again.</p>`}${SETTINGS.push ? html`<p class="set-note"><span>${SETTINGS.push}</span></p>` : ""}`) : ""}
${promo ? part("promo", "", html`<div class="card list"><div class="li">${switchRow(SETTINGS.promo, SETTINGS.promoLine, emailSwitch("marketing", SETTINGS.promo))}</div></div>`) : ""}
<button type="button" class="btn quiet set-out" data-out>${SETTINGS.signOut}</button>`);
  const at = (sel) => box.querySelector(sel);
  const say = (key, text, bad = false) => { const p = at(`[data-said="${key}"]`); if (!p) return; p.textContent = text; p.classList.toggle("bad", bad); };

  // ── Name: saved when either field is left or Enter is pressed ──
  let kept = `${profile.first_name || ""}\n${profile.last_name || ""}`, saving = false;
  async function saveName() {
    const p_first = at("[name=first]").value.trim(), p_last = at("[name=last]").value.trim();
    if (saving || `${p_first}\n${p_last}` === kept) { if (!saving && p_first && p_last) say("name", ""); return; }
    if (!p_first || !p_last) return say("name", SETTINGS.bothNames, true);
    saving = true;
    say("name", SETTINGS.saving);
    try {
      await ensureProfile().catch(() => false);
      const got = await rpc("profile_name_set", { p_first, p_last });
      kept = `${p_first}\n${p_last}`;
      Object.assign(profile, { first_name: p_first, last_name: p_last, display_name: got?.display_name || profile.display_name });
      say("name", SETTINGS.saved);
      drawPicture();
      tellMenu();
    } catch (failure) { say("name", failure.message || SETTINGS.notSaved, true); }
    saving = false;
    // Typed on while it saved (one that failed waits for them).
    if (alive() && !at(".set-two").contains(document.activeElement) && (at("[name=first]").value.trim() !== p_first || at("[name=last]").value.trim() !== p_last)) saveName();
  }
  const nameForm = at("[data-part=name] form");
  nameForm.addEventListener("submit", (e) => { e.preventDefault(); saveName(); });
  // Going from the first name to the last isn't done yet.
  nameForm.addEventListener("focusout", (e) => { if (!nameForm.contains(e.relatedTarget)) saveName(); });

  // ── Picture ──
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  let busy = false;
  function drawPicture() {
    const set = !!profile.avatar_url; // a preset from an older app too, shown as their initials
    draw(at("[data-picture]"), html`<div class="set-pic">${avatar({ name: calledNow(), photo: profile.avatar_url, id: me }, 60)}<button type="button" class="btn quiet" data-change${busy ? html` disabled` : ""}>Change</button>${set ? html`<button type="button" class="btn quiet set-red" data-clear${busy ? html` disabled` : ""}>Remove</button>` : ""}</div>`);
  }
  async function savePicture(next, words) {
    busy = true;
    drawPicture();
    say("picture", words);
    const was = profile.avatar_url;
    try {
      await ensureProfile().catch(() => false);
      const src = next ? await next() : null;
      await update("profiles", `id=eq.${encodeURIComponent(me)}`, { avatar_url: src });
      profile.avatar_url = src;
      dropOld(was);
      say("picture", SETTINGS.saved);
      tellMenu();
    } catch (failure) { say("picture", failure.message || SETTINGS.notSaved, true); }
    busy = false;
    drawPicture();
  }
  file.addEventListener("change", () => {
    const photo = file.files[0];
    if (photo) savePicture(async () => {
      const { blob } = await jpegOf(photo, 1024), path = `${own()}/${crypto.randomUUID()}.jpg`;
      await store(path, { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob });
      return `${SUPABASE_URL}${PUBLIC}${path}`;
    }, SETTINGS.saving);
  });

  // ── Garage ──
  function drawGarage() {
    const end = (c, i) => html`<button type="button" class="more" data-car="${i}" aria-label="Edit ${[c.year, c.make, c.model].join(" ")}">${GARAGE.edit}</button>`;
    draw(at("[data-garage]"), cars === null ? html`<p class="set-note">Couldn’t load your garage. <button type="button" class="more" data-garage-again>${SETTINGS.again}</button></p>`
      : html`<div class="card list">${cars.length ? cars.map((c, i) => html`<div class="li">${carLine(c, i, end(c, i))}</div>`) : html`<div class="li"><div class="rw"><span class="rw-m"><span class="rw-n">${GARAGE.none}</span><span class="rw-s">${GARAGE.noneLine}</span></span></div></div>`}${cars.length < CARS_MOST ? html`<div class="li"><button type="button" class="more" data-add>${GARAGE.add}</button></div>` : ""}</div>`);
  }
  async function change(car) {
    if (!(await editCar(cars, car)) || !alive()) return;
    const next = await loadGarage().catch(() => null);
    if (!next) return toast("Saved. Reload the page to see it.");
    cars = next;
    drawGarage();
    at("[data-add]")?.focus({ preventScroll: true });
  }

  // ── The emails ──
  async function turn(sw) {
    const on = sw.getAttribute("aria-checked") !== "true", key = sw.dataset.email;
    if (sw.dataset.busy) return;
    sw.dataset.busy = "1";
    sw.setAttribute("aria-checked", String(on));
    try { await rpc("notification_setting_set", { p_type: key, p_channel: "email", p_on: on }); type(key).email = on; }
    catch { sw.setAttribute("aria-checked", String(!on)); toast(SETTINGS.notSaved); }
    delete sw.dataset.busy;
  }

  drawPicture();
  drawGarage();
  box.onclick = async (e) => {
    const on = (sel) => e.target.closest?.(sel);
    if (on("[data-change]")) { file.value = ""; file.click(); }
    else if (on("[data-clear]")) savePicture(null, SETTINGS.saving);
    else if (on("[data-car]")) change(cars[+on("[data-car]").dataset.car]);
    else if (on("[data-add]")) change(null);
    else if (on("[data-garage-again]")) { cars = await loadGarage().catch(() => null); if (alive()) drawGarage(); }
    else if (on("[data-email]")) turn(on("[data-email]"));
    else if (on("[data-out]")) ask({ title: SETTINGS.signOutAsk, line: SETTINGS.signOutLine, action: SETTINGS.signOut, danger: false, act: () => signOut() });
  };
}
