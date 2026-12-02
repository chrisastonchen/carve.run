// Keep planning drives (Chris 12/01, option B; mocks/second-drive-upgrade):
// the second drive's upgrade. A club with no plan whose free drive is made
// asks for Club here, in place of the inline Start Club boxes: the club's
// colour band with Carve Club and the heading, the year's price (plans.js),
// what Club gives, Upgrade (Start Club's checkout, with Legal 2a's lines and
// promo codes there) and Not now. Esc and ✕ close it, as Not now does. Not
// for the free drive's own limits (4 days, 180 days): that line stays inline.

import { el } from "/assets/club-api.js?v=ab5108fda2";
import { BY_TIER } from "/assets/plans.js?v=eef8e362d6";
import { UPGRADE_WORDS, priceText } from "/assets/club-words.js?v=d35910ea83";

const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/// Opens the dialog. upgrade(button): Start Club's checkout (the page's
/// payClub), after the dialog closes. Resolves once it's closed.
export function askUpgrade({ upgrade }) {
  document.getElementById("upgrade-dlg")?.remove();
  const dlg = el("dialog", "cd-dlg up-dlg");
  dlg.id = "upgrade-dlg";
  dlg.setAttribute("aria-labelledby", "up-h");
  const band = el("div", "up-band");
  const x = el("button", "cd-x up-x", "✕");
  x.type = "button";
  x.setAttribute("aria-label", "Close");
  const h = el("h2", "", UPGRADE_WORDS.heading);
  h.id = "up-h";
  band.append(x, el("span", "up-eyebrow", UPGRADE_WORDS.eyebrow), h);
  const price = el("p", "up-price");
  const year = BY_TIER.club?.year;
  // "US $499" "a year" (Legal 2H.2, as checkout says it), and the renewal line under it.
  price.append(el("span", "up-fig num", Number.isFinite(year) ? `US ${priceText(year)}` : ""), el("span", "", UPGRADE_WORDS.perYear));
  const renews = el("p", "up-renews", UPGRADE_WORDS.renews);
  const list = el("ul", "club-all up-list");
  list.innerHTML = UPGRADE_WORDS.features.map((f) => `<li>${CHECK}<b></b></li>`).join("");
  [...list.querySelectorAll("b")].forEach((b, i) => { b.textContent = UPGRADE_WORDS.features[i]; });
  const go = el("button", "go up-go", UPGRADE_WORDS.go);
  go.type = "button";
  const later = el("button", "textlink up-later", UPGRADE_WORDS.later);
  later.type = "button";
  dlg.append(band, price, renews, el("p", "up-body", UPGRADE_WORDS.body), list, go, later);
  document.body.append(dlg);
  return new Promise((resolve) => {
    const close = () => { if (dlg.open) dlg.close(); };
    x.addEventListener("click", close);
    later.addEventListener("click", close);
    // A press on the backdrop is not a close (a blocking dialog, Product's spec).
    dlg.addEventListener("close", () => { dlg.remove(); resolve(); }, { once: true });
    go.addEventListener("click", () => { close(); upgrade?.(go); });
    dlg.showModal();
    go.focus({ preventScroll: true });
  });
}
