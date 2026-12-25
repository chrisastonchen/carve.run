// The person's own garage (the apps' Garage: garage_vehicles and the private
// garage-photos bucket): its rows, on Me and in Settings, and the window that
// adds or changes a car. A photo goes up before its row, as in the app.
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { draw, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { lead } from "/assets/app-cards.js?v=5e60585eac";
import { ask, openWindow } from "/assets/app-window.js?v=566a3b8cff";
import { select, sessionUserId } from "/assets/club-api.js?v=7bd1db9778";
import { jpegOf } from "/assets/photo-upload.js?v=9e5622b6f2";
import { carName, carProblem, carRow, freeSpot, GARAGE, MAKES, years } from "/assets/app-settings-words.js?v=da60ada205";

const LOST = "Couldn’t reach Carve. Check your connection and try again.";
/// The table and the bucket want headers of their own (upsert, a JPEG).
async function send(path, { method = "POST", body, headers = {} } = {}) {
  const token = await accessToken().catch(() => null);
  if (!token) throw new Error("Sign in again to change your garage.");
  const r = await fetch(`${SUPABASE_URL}${path}`, { method, headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}`, ...headers }, body }).catch(() => null);
  if (!r) throw new Error(LOST);
  if (!r.ok) {
    const said = await r.text().catch(() => "");
    throw new Error(/garage_full/.test(said) ? GARAGE.full : "Couldn’t save that. Try again.");
  }
  return r;
}
const photoPath = (id) => `${String(sessionUserId()).toLowerCase()}/${String(id).toLowerCase()}.jpg`;

/// The cars, the main one first, each photo signed to show.
export async function loadGarage() {
  const cars = (await select("garage_vehicles", `select=id,kind,year,make,model,trim,position,photo_at&owner=eq.${encodeURIComponent(sessionUserId())}&order=position`)) || [];
  const shown = cars.filter((c) => c.photo_at);
  if (shown.length) {
    const said = await send("/storage/v1/object/sign/garage-photos", { headers: { "content-type": "application/json" }, body: JSON.stringify({ paths: shown.map((c) => photoPath(c.id)), expiresIn: 3600 }) }).then((r) => r.json()).catch(() => []);
    for (const x of Array.isArray(said) ? said : []) {
      const car = shown.find((c) => photoPath(c.id) === x?.path);
      if (car && x.signedURL) car.photo = `${SUPABASE_URL}/storage/v1${x.signedURL}`;
    }
  }
  return cars;
}
/// Its photo, else a car (or a motorcycle's own flag of one: the same picture).
export const carLead = (car) => (url(car.photo) ? html`<span class="rw-i gr-p"><img src="${url(car.photo)}" alt=""></span>` : lead("car"));
/// One car's row; the first is the main one. `end`: Edit, in Settings.
export const carLine = (car, i, end = "") => html`<div class="rw">${carLead(car)}<span class="rw-m"><span class="rw-n">${carName(car)}</span>${i === 0 ? html`<span class="rw-s">${GARAGE.main[car.kind] || GARAGE.main.car}</span>` : ""}</span>${end ? html`<span class="rw-e">${end}</span>` : ""}</div>`;

/// A square of the photo's middle, as the app keeps it.
async function squareOf(file) {
  const { blob } = await jpegOf(file, 2400);
  const bitmap = await createImageBitmap(blob);
  const side = Math.min(bitmap.width, bitmap.height), px = Math.min(1200, side), canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  canvas.getContext("2d").drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, px, px);
  const jpeg = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.82));
  if (!jpeg) throw new Error("That file isn’t a photo Carve can read.");
  return jpeg;
}

/// The models of a make and year, from the public list the apps ask (NHTSA:
/// only the make, the year and the kind go to it). None: the field alone.
const heard = new Map();
async function modelsOf({ kind, year, make }) {
  const key = `${kind}|${year}|${make}`;
  if (!heard.has(key)) heard.set(key, (async () => {
    const lists = await Promise.all((kind === "motorcycle" ? ["motorcycle"] : ["car", "mpv", "truck"]).map((type) => fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}/vehicletype/${type}?format=json`, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout?.(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
    if (!lists.some(Boolean)) heard.delete(key);
    return [...new Set(lists.flatMap((l) => (l?.Results || []).map((x) => String(x.Model_Name || "").trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  })());
  return heard.get(key);
}

/// Add a car, or change `car`. → whether the garage changed.
export function editCar(cars, car = null) {
  return new Promise((done) => {
    let changed = false;
    const v = car ? { ...car } : { id: crypto.randomUUID(), kind: "car", year: "", make: "", model: "", trim: "", position: freeSpot(cars), photo_at: null };
    const known = (make) => MAKES[v.kind].flat().includes(make);
    let typing = !!v.make && !known(v.make), fresh = null, shown = url(v.photo) || "", took = false, busy = false;
    const title = car ? GARAGE.editTitle : GARAGE.addTitle;
    const { box, close } = openWindow(html`<h2 class="h1 dlg-t">${title}</h2><form class="gr-f" novalidate><div data-photo></div><div class="gr-k" role="group" aria-label="Kind"></div><div data-fields></div><p class="dlg-err" role="alert" hidden></p><div class="dlg-two"><button type="button" class="btn quiet big" data-close>Cancel</button><button class="btn big" data-save>${car ? "Save" : "Add"}</button></div>${car ? html`<button type="button" class="more gr-rm" data-remove>${GARAGE.remove}</button>` : ""}</form>`,
      { label: title, wide: 480, onClose: () => { if (fresh) URL.revokeObjectURL(shown); done(changed); } });
    const at = (sel) => box.querySelector(sel);
    const say = (text) => { const e = at(".dlg-err"); e.textContent = text; e.hidden = !text; };
    const file = document.createElement("input");
    file.type = "file";
    file.accept = "image/*";

    const drawPhoto = () => { draw(at("[data-photo]"), html`<div class="gr-ph"><button type="button" class="gr-pic" data-pick aria-label="${shown ? "Change the photo" : "Add a photo"}">${shown ? html`<img src="${shown}" alt="">` : icon("car", 34)}</button><span><button type="button" class="more" data-pick>${shown ? "Change photo" : "+ Add a photo"}</button>${shown ? html`<button type="button" class="more gr-off" data-unpick>Remove photo</button>` : ""}</span></div>`); };
    const drawKind = () => { draw(at(".gr-k"), html`${[["car", "Car"], ["motorcycle", "Motorcycle"]].map(([k, label]) => html`<button type="button" class="pil" data-kind="${k}" aria-pressed="${v.kind === k ? "true" : "false"}">${label}</button>`)}`); };
    const option = (value, on) => html`<option value="${value}"${on ? html` selected` : ""}>${value}</option>`;
    const drawFields = () => {
      const all = years(), own = v.year && !all.includes(Number(v.year)) ? [Number(v.year)] : [];
      draw(at("[data-fields]"), html`<div class="gr-two"><label class="fld">Year<select name="year"><option value="">Year</option>${[...own, ...all].map((y) => option(y, y === Number(v.year)))}</select></label><label class="fld">Make<select name="make"><option value="">Make</option><optgroup label="Popular">${MAKES[v.kind][0].map((m) => option(m, !typing && m === v.make))}</optgroup><optgroup label="More makes">${MAKES[v.kind][1].map((m) => option(m, !typing && m === v.make))}</optgroup><option value="_"${typing ? html` selected` : ""}>Other</option></select></label></div>
${typing ? html`<label class="fld">Make name<input name="made" maxlength="60" value="${v.make}" autocomplete="off"></label>` : ""}<div class="gr-two"><label class="fld">Model<input name="model" maxlength="80" value="${v.model}" list="gr-models" autocomplete="off"></label><label class="fld">Trim (optional)<input name="trim" maxlength="80" value="${v.trim || ""}" autocomplete="off"></label></div><datalist id="gr-models"></datalist>`);
      models();
    };
    /// Models to pick from, once there's a year and a make from the list.
    async function models() {
      const want = { kind: v.kind, year: v.year, make: v.make };
      if (typing || !v.year || !v.make) return;
      const all = await modelsOf(want).catch(() => []);
      const list = at("#gr-models");
      if (list && v.kind === want.kind && v.year === want.year && v.make === want.make) draw(list, html`${all.map((m) => html`<option value="${m}"></option>`)}`);
    }
    drawPhoto(); drawKind(); drawFields();

    file.addEventListener("change", async () => {
      if (!file.files[0]) return;
      say("");
      try {
        const jpeg = await squareOf(file.files[0]);
        if (fresh) URL.revokeObjectURL(shown);
        fresh = jpeg;
        took = false;
        shown = URL.createObjectURL(jpeg);
        drawPhoto();
      } catch (failure) { say(failure.message); }
    });
    box.addEventListener("click", (e) => {
      const on = (sel) => e.target.closest?.(sel);
      if (busy) return;
      if (on("[data-pick]")) { file.value = ""; file.click(); }
      else if (on("[data-unpick]")) { if (fresh) URL.revokeObjectURL(shown); fresh = null; took = !!v.photo_at; shown = ""; drawPhoto(); at("[data-pick]").focus({ preventScroll: true }); }
      else if (on("[data-kind]")) {
        const kind = on("[data-kind]").dataset.kind;
        if (kind === v.kind) return;
        v.kind = kind;
        if (!typing && !known(v.make)) { v.make = ""; }
        drawKind(); drawFields();
        at(`[data-kind="${kind}"]`).focus({ preventScroll: true });
      } else if (on("[data-remove]")) remove();
    });
    box.addEventListener("input", (e) => {
      const { name, value } = e.target;
      say("");
      if (name === "year") { v.year = value ? Number(value) : ""; models(); }
      else if (name === "make") {
        const was = typing;
        typing = value === "_";
        v.make = typing ? "" : value;
        if (typing || was) { drawFields(); at(typing ? "[name=made]" : "[name=make]").focus(); } else models();
      } else if (name === "made") v.make = value;
      else if (name === "model" || name === "trim") v[name] = value;
    });
    at("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      const why = carProblem(v);
      if (why) { say(why); at(!v.year ? "[name=year]" : !v.make ? (typing ? "[name=made]" : "[name=make]") : "[name=model]").focus(); return; }
      busy = true;
      for (const b of box.querySelectorAll(".dlg-two .btn")) b.disabled = true;
      at("[data-save]").textContent = "Saving…";
      try {
        const row = { ...v, trim: v.trim === "" && car?.trim == null ? null : v.trim };
        if (fresh) {
          await send(`/storage/v1/object/garage-photos/${photoPath(v.id)}`, { headers: { "content-type": "image/jpeg", "x-upsert": "true" }, body: fresh }).catch(() => { throw new Error(GARAGE.photoFailed); });
          row.photo_at = new Date().toISOString();
        } else if (took) row.photo_at = null;
        await send("/rest/v1/garage_vehicles?on_conflict=id", { headers: { "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(carRow(row)) });
        if (took && !fresh) dropPhoto(v.id);
        changed = true;
        close();
      } catch (failure) {
        busy = false;
        for (const b of box.querySelectorAll(".dlg-two .btn")) b.disabled = false;
        at("[data-save]").textContent = car ? "Save" : "Add";
        say(failure.message);
      }
    });
    async function remove() {
      const gone = await ask({ title: `Remove ${carName(car)}?`, action: "Remove", act: () => send(`/rest/v1/garage_vehicles?id=eq.${encodeURIComponent(car.id)}`, { method: "DELETE", headers: { prefer: "return=minimal" } }) });
      if (!gone) return;
      if (car.photo_at) dropPhoto(car.id);
      changed = true;
      close();
    }
  });
}
/// The row's gone or has none: a photo left behind is never shown, so this may fail.
const dropPhoto = (id) => { send(`/storage/v1/object/garage-photos/${photoPath(id)}`, { method: "DELETE" }).catch(() => {}); };
