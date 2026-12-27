// The window a Club tool opens where it's locked (club-lock-words.js): the
// planner's, the drive page's and Edit Details'. It has its own stylesheet,
// since the planner hasn't the 2.0 pages'. Upgrade opens the checkout on the
// club's page (/club/?org=…&pay), Start a Club its first step.
import { clubMark, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { openWindow } from "/assets/app-window.js?v=566a3b8cff";
import { DEFAULT_COVER, lookSrc } from "/assets/club-words.js?v=e72691bedb";
import { clubPrice, isOwner } from "/assets/app-start-ready.js?v=005dbf1a43";
import { checkoutOff } from "/assets/club-pay.js?v=eabdbf5be5";
import { TOOLS, lockSheet } from "/assets/club-lock-words.js?v=1550b22aff";

const sheet = new Promise((done) => document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/assets/club-lock.css?v=a0e9b145bd", onload: done, onerror: done })));
const TURN = html`<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 20v-8a3 3 0 0 1 3-3h9M15 5l4 4-4 4"/></svg>`;

// Back from the checkout, to the page as it was left: the window's done with.
addEventListener("pageshow", (e) => { if (e.persisted) document.querySelector("dialog.cl[open]")?.close(); });
let opening = false; // one window, however often it's pressed on a slow line
/// `tool`: LOCKED's. `org`: the club that needs its plan, null with no club.
/// `drive`: the drive that's over, for "reuse". `tab`: the
/// checkout in its own tab, as the page has something typed.
export async function openLock(tool, org = null, { drive = "", tab = false } = {}) {
  if (opening || document.querySelector("dialog.cl[open]")) return;
  opening = true;
  try {
    const [off] = await Promise.all([org ? checkoutOff() : false, sheet]);
    const s = lockSheet(tool, org, { price: clubPrice(), owner: isOwner(org), off, drive });
    const picture = s.map
      ? html`<img src="${s.map}" alt="">${s.note ? html`<span class="cl-note" aria-hidden="true">${s.note}</span>` : ""}`
      : html`<img src="${url(lookSrc(org?.cover_url || DEFAULT_COVER))}" alt=""><span class="cl-shade"></span>${org ? html`<span class="cl-club">${clubMark(org, 44)}<span>${org.name}</span></span>` : ""}`;
    const { box, close } = openWindow(html`<div class="cl-pic">${picture}<button type="button" class="cl-x" data-close aria-label="Close">${icon("x", 19)}</button></div>
<div class="cl-in"><p class="cl-eye">${s.eyebrow}</p><h2>${s.title}</h2><p class="cl-sub">${s.sub}</p>
<div class="cl-how"><b>${s.box}</b>${s.rows.map(([a, b]) => html`<span class="cl-row"><b>${a}</b><span>${b}</span></span>`)}</div>
<div class="cl-get">${TOOLS.map(([i, t, l]) => html`<div><span class="cl-i">${i === "turn" ? TURN : icon(i, 22)}</span><span><b>${t}</b><small>${l}</small></span></div>`)}</div>
${s.line ? html`<p class="cl-line">${s.line}</p>` : ""}<div class="cl-go"><button type="button" data-close>${s.later}</button>${s.go ? html`<button type="button" class="on" data-go>${s.go}</button>` : ""}</div>
${s.fine ? html`<p class="cl-fine">${s.fine}</p>` : ""}</div>`, { label: s.title, wide: 580, cls: "cl" });
    box.querySelector("[data-go]")?.addEventListener("click", () => {
      const to = org ? `/club/?org=${encodeURIComponent(org.id)}&pay` : "/club/?start";
      if (tab && window.open(to, "_blank")) return close();
      location.href = to;
    });
  } finally { opening = false; }
}
