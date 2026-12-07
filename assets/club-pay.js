// Start Club's checkout on the page it's asked from (Chris, 11/15), shared
// by Club home and the drive form (Product, 11/30: the free drive's limit
// line's "start Club"): the card step's terms and button (Legal 2a), from
// org-billing's preview, following a promo code. Back leaves everything as
// it was; paid, Stripe brings the page back with ?paid=1.
import { billing } from "/assets/club-api.js?v=155cf57240";
import { UPGRADE_WORDS, clubPayButton, clubTerms } from "/assets/club-words.js?v=faa9a64a58";
import { openCheckout } from "/assets/club-checkout.js?v=13a12b323e";
import { forgetWho } from "/assets/who.js?v=103bd0a855";
import { BY_TIER } from "/assets/plans.js?v=b09e29c7f1";
import { count, from as eventsFrom } from "/assets/site-events.js?v=a350325606";
import { SUPABASE_KEY, SUPABASE_URL } from "/assets/carve-session.js?v=9c9566882f";

/// Chris's switch for the club checkout in the app (0188 app_flags, 12/01):
/// opened from the app (?app=1, with its storefront country, &sf=XX; both kept
/// for the tab by club/index.html's first script), the checkout is off where
/// app_flags' club_checkout_off lists that country, or "*". A normal browser,
/// no country, or a flag that can't be read (3 s): on.
let offAsked = null;
export function checkoutOff() {
  let app = false, sf = "";
  try { app = sessionStorage.getItem("carve.club.from-app") === "1"; sf = sessionStorage.getItem("carve.club.sf") || ""; } catch {}
  if (!app || !/^[A-Z]{2}$/.test(sf)) return Promise.resolve(false);
  offAsked ??= fetch(`${SUPABASE_URL}/rest/v1/app_flags?key=eq.club_checkout_off&select=value`, {
    headers: { apikey: SUPABASE_KEY }, signal: AbortSignal.timeout?.(3000),
  }).then((r) => (r.ok ? r.json() : [])).then((rows) => {
    const list = rows?.[0]?.value;
    return Array.isArray(list) && (list.includes("*") || list.includes(sf));
  }).catch(() => false);
  return offAsked;
}

/// org-billing's preview of Club for `org` (its terms and price), or a failure.
export const clubPreview = (org) => billing({ action: "preview", org_id: org.id, plan: "club", interval: "year" });

export async function payClub({ org, from = null, onBack = () => {} }) {
  // Off from the app: no checkout here; the caller shows the line.
  if (await checkoutOff()) throw new Error(UPGRADE_WORDS.needsClub);
  const answer = await clubPreview(org).catch(() => null);
  const terms = answer?.terms || (Number.isFinite(BY_TIER.club?.year) ? clubTerms(Math.round(BY_TIER.club.year * 100)) : "");
  const ask = (ui) => billing({ action: "checkout", org_id: org.id, plan: "club", interval: "year", ...(ui ? { ui } : {}) });
  forgetWho({ paying: true }); // a new club for the bar's menus, once it's paid
  count("Checkout Started", { plan: "club", from: eventsFrom() });
  await openCheckout({
    ask, title: `Carve Club for ${org.name}`, terms, from, onBack,
    payButton: (v) => (Number.isFinite(v.dueCents) ? clubPayButton(v.dueCents) : Number.isFinite(v.priceCents) ? clubPayButton(v.priceCents) : null),
    termsFor: (v) => (Number.isFinite(v.priceCents) ? clubTerms(v.priceCents, Number.isFinite(v.dueCents) ? v.dueCents : v.priceCents) : null),
  });
}
