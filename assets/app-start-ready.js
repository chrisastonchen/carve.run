// "Your club is ready", over the club's page once it's made (mockup
// ClubReady), and the same window wherever a club needs its plan ("Keep
// planning drives"): the owner's Upgrade opens the checkout on the page
// (club-pay.js); another organizer is told to ask the owner.
import { clubMark, html, icon, url } from "/assets/app-ui.js?v=2f69c64595";
import { openWindow } from "/assets/app-window.js?v=566a3b8cff";
import { circle } from "/assets/app-cards.js?v=5e60585eac";
import { BY_TIER } from "/assets/plans.js?v=b09e29c7f1";
import { DEFAULT_COVER, lookSrc } from "/assets/club-words.js?v=e72691bedb";
import { checkoutOff, payClub } from "/assets/club-pay.js?v=eabdbf5be5";
import { FEATURES, priceWords, readyKind, readySheet } from "/assets/app-start-words.js?v=2b7b7e4c49";

export const isOwner = (o) => (typeof o?.owner === "boolean" ? o.owner : o?.role === "admin");
export const clubPrice = () => priceWords(Math.round((BY_TIER.club?.year || 0) * 100));

/// The checkout over the page (its menu too, out of reach while it's up), or
/// an error to say. Back leaves the page as it was.
export async function startCheckout(org, from = null) {
  let rest = [];
  await payClub({ org, from, onBack: () => { for (const n of rest) n.inert = false; } });
  if (document.querySelector("body > .cx")) rest = [...document.body.children].filter((n) => !n.matches(".cx, .toast, main, footer, script") && !n.inert);
  for (const n of rest) n.inert = true;
}

/// `made`: just created. → when the window has closed.
export async function openReady(org, { kind = readyKind(org), made = false, price = clubPrice() } = {}) {
  const off = await checkoutOff();
  const s = readySheet(kind, { price, owner: isOwner(org), off, drive: org.free_drive?.name || "", made });
  return new Promise((done) => {
    const cover = url(lookSrc(org.cover_url || DEFAULT_COVER));
    const { box, close } = openWindow(html`<div class="rd-pic"><img src="${cover}" alt=""><span class="rd-shade"></span><span class="rd-club">${clubMark(org, 44)}<span>${org.name}</span></span><span class="rd-x">${circle("x", "Close", html`data-close`)}</span></div>
<div class="rd-in"><div class="rd-h"><span class="rd-eye">${s.eyebrow}</span><h2 class="h1">${s.title}</h2><span class="sec">${s.sub}</span></div>
<div class="rd-how"><b>${s.box}</b>${s.rows.map(([a, b]) => html`<span class="rd-row"><b>${a}</b><span>${b}</span></span>`)}</div>
<div class="rd-get">${FEATURES.map(([i, t, l]) => html`<div><span class="rd-i">${icon(i, 22)}</span><span><b>${t}</b><span class="sec">${l}</span></span></div>`)}</div>
<p class="dlg-err" role="alert" hidden></p>
${s.line ? html`<p class="rd-line">${s.line}</p>` : ""}<div class="rd-go"><button type="button" class="btn quiet" data-close>${s.later}</button>${s.go ? html`<button type="button" class="btn" data-pay>${s.go}</button>` : ""}</div>
${s.fine ? html`<p class="rd-fine">${s.fine}</p>` : ""}</div>`, { label: s.title, wide: 580, cls: "rd", onClose: done });
    box.querySelector("[data-pay]")?.addEventListener("click", async (e) => {
      const button = e.currentTarget, said = box.querySelector(".dlg-err");
      button.disabled = true;
      said.hidden = true;
      try {
        await startCheckout(org);
        close();
        document.querySelector(".cx .cx-back")?.focus();
      } catch (failure) {
        button.disabled = false;
        said.textContent = failure?.message || "Couldn’t open the checkout. Try again.";
        said.hidden = false;
      }
    });
  });
}
