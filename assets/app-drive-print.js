// The drive page's code to scan and its printed directions, as the route page
// has them (route-view.js): two pages, the code and then every turn.
import { draw, html, wordmark } from "/assets/app-ui.js?v=2f69c64595";
import { distance, duration, inMiles } from "/assets/app-data.js?v=e7a0bda6f4";
import { SUPABASE_KEY, SUPABASE_URL, accessToken } from "/assets/carve-session.js?v=9a2cb34985";
import { lettered } from "/assets/app-drive-words.js?v=c99447175f";
import { printRows } from "/assets/print-rows.js?v=7d27d9a249";
import { turnKind } from "/plan/route-wire.js";

const MAKER = "/plan/vendor/qrcode.js?v=144";
function maker() {
  if (window.qrcode) return Promise.resolve(true);
  return new Promise((done) => {
    let script = document.querySelector('script[src*="vendor/qrcode.js"]');
    if (!script) { script = document.createElement("script"); script.src = MAKER; document.head.append(script); }
    script.addEventListener("load", () => done(!!window.qrcode), { once: true });
    script.addEventListener("error", () => done(false), { once: true });
  });
}
/// The code of `link`: { size, isDark(y, x), svg(px) }, or null.
export async function codeOf(link) {
  if (!(await maker())) return null;
  try {
    const code = window.qrcode(0, "M");
    code.addData(link);
    code.make();
    const size = code.getModuleCount();
    let d = "";
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { size, isDark: (y, x) => code.isDark(y, x), svg: (px) => html`<svg viewBox="-2 -2 ${size + 4} ${size + 4}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="QR code"><path fill="#1C1C1E" d="${d}"/></svg>` };
  } catch { return null; }
}
/// Saved as a picture.
export function saveCode(code, name) {
  const scale = 24, margin = 4 * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = code.size * scale + margin * 2;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111113";
  for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.isDark(y, x)) ctx.fillRect(margin + x * scale, margin + y * scale, scale, scale);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `${String(name || "").replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-") || "carve-route"}-qr.png`;
  a.click();
}

const MOST_MATCH_POINTS = 2000;
/// A route saved without its turns gets them from its own line by the
/// planner's road matching, signed in; kept for the visit. Else [].
async function turnsOf(token, payload) {
  if (payload.turnInstructions?.length) return payload.turnInstructions;
  const key = `carve.turns.${token}`;
  try { const kept = JSON.parse(sessionStorage.getItem(key) || "null"); if (kept?.length) return kept; } catch { /* asked again */ }
  const bearer = await accessToken().catch(() => null);
  if (!bearer) return [];
  const line = payload.pathGeometry.filter((c) => Number.isFinite(c?.latitude) && Number.isFinite(c?.longitude));
  const step = Math.max(1, Math.ceil(line.length / MOST_MATCH_POINTS));
  const track = line.filter((_, i) => i % step === 0 || i === line.length - 1).map((c) => [c.longitude, c.latitude]);
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/planner`, {
      method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({ action: "import", track, name: payload.name || null }),
    });
    const turns = response.ok ? (await response.json())?.route?.path?.instructions : null;
    if (!Array.isArray(turns) || !turns.length) return [];
    try { sessionStorage.setItem(key, JSON.stringify(turns)); } catch { /* printed all the same */ }
    return turns;
  } catch { return []; }
}

const LINE = html`fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"`;
const ARROWS = {
  start: html`<circle cx="12" cy="12" r="7" fill="#2E9E52"/>`,
  left: html`<path d="M17 21V12a3 3 0 0 0-3-3H5M9 5L5 9l4 4" ${LINE}/>`,
  right: html`<path d="M7 21V12a3 3 0 0 1 3-3h9M15 5l4 4-4 4" ${LINE}/>`,
  keepleft: html`<path d="M15 21v-7L8 6M14 6H8v6" ${LINE}/>`,
  keepright: html`<path d="M9 21v-7l7-8M10 6h6v6" ${LINE}/>`,
  straight: html`<path d="M12 21V4M7 9l5-5 5 5" ${LINE}/>`,
  uturn: html`<path d="M8 21V9a4 4 0 0 1 8 0v8M12 13l4 4 4-4" ${LINE}/>`,
  roundabout: html`<circle cx="12" cy="10" r="4" fill="none" stroke="#111" stroke-width="2.4"/><path d="M12 21v-7" stroke="#111" stroke-width="2.6" stroke-linecap="round"/>`,
  arrive: html`<path d="M6 21V4M6 4h11l-2 4 2 4H6" fill="#111" stroke="#111" stroke-width="2.2" stroke-linejoin="round"/>`,
  stop: html`<circle cx="12" cy="12" r="8" fill="#E4731C"/>`,
};
const arrow = (kind) => html`<svg viewBox="0 0 24 24">${ARROWS[kind] || ARROWS.straight}</svg>`;
const stopRow = (s, mile = "") => html`<tr class="stoprow"><td class="n"></td><td class="ic">${arrow("stop")}</td><td>Stop ${s.letter} · ${s.name}${s.stay ? ` · stay ${s.stay} min` : ""}</td><td class="d"></td><td class="m">${mile}</td></tr>`;

/// Prints the day's directions. `meters` and `seconds`: the route's own.
export async function printDirections({ token, name, payload, meters, seconds, signedIn }) {
  const link = `https://carve.run/${token}`;
  const [turns, code] = await Promise.all([turnsOf(token, payload), codeOf(link)]);
  const miles = inMiles(), per = miles ? 1609.344 : 1000, unit = miles ? "mi" : "km";
  const stops = [...(payload.allWaypoints || payload.waypoints || [])].sort((a, b) => (a.order || 0) - (b.order || 0)).filter((w) => w.type === "stop")
    .map((w, i) => ({ letter: lettered(i), name: w.label || `Stop ${lettered(i)}`, stay: Number(w.stayMinutes) || 0, lat: w.location?.latitude, lon: w.location?.longitude }));
  const rows = printRows(turns, stops).map(({ turn: t, n, stop, meters: at }) => (stop ? stopRow(stop, (at / per).toFixed(1))
    : html`<tr><td class="n">${n}</td><td class="ic">${arrow(n === 1 ? "start" : turnKind(t.text))}</td><td>${t.text}</td><td class="d">${t.arrives ? "" : `${((t.distanceMeters || 0) / per).toFixed(1)} ${unit}`}</td><td class="m">${(at / per).toFixed(1)}</td></tr>`));
  const sub = `${distance(meters || turns.reduce((sum, t) => sum + (t.distanceMeters || 0), 0), miles)}${seconds ? ` · about ${duration(seconds)}` : ""}`;
  document.getElementById("dp-print")?.remove();
  const sheet = Object.assign(document.createElement("div"), { id: "dp-print", className: "dp-print" });
  draw(sheet, html`<section class="pp">${wordmark(107)}<h1>${name}</h1><p class="sub">${sub}</p>
<div class="scanrow"><div class="qrbig">${code ? code.svg(250) : ""}</div><div><b>Scan with your phone's camera to drive it in Carve</b><span>Turn by turn on the exact roads.</span><span class="url">${link.slice(8)}</span></div></div>
<p class="foot-note">No Carve yet? It's free on iPhone and Android. The link takes you to the store first.</p></section>
<section class="pp">${wordmark(107)}<h1 class="two">${name}: turn by turn</h1><p class="sub">${sub} · ${link.slice(8)}</p>
${rows.length ? html`<table><thead><tr><th></th><th></th><th>Direction</th><th class="r">Then</th><th class="r">${miles ? "Mile" : "Km"}</th></tr></thead><tbody>${rows}</tbody></table><p class="foot-note">Directions are the route as planned in Carve. Watch for road signs and closures.</p>`
    : html`<p class="none">${signedIn ? "Turn-by-turn directions couldn't be made for this route just now. Print again in a minute, or scan the code to drive it in Carve." : "This route was saved without turn-by-turn directions. Sign in on carve.run and print again to get them, or scan the code to drive it in Carve."}</p>${stops.length ? html`<table><tbody>${stops.map((s) => stopRow(s))}</tbody></table>` : ""}`}</section>`);
  document.body.append(sheet);
  addEventListener("afterprint", () => sheet.remove(), { once: true });
  window.print();
}
