// Everyone's reviews as the mockups draw them (Reviews, and the drive page's
// own section): the share that liked it with its bars, and a review's card.
// Styles: app-reviews.css.
import { html, icon } from "/assets/app-ui.js?v=2f69c64595";
import { reviewCard } from "/assets/app-cards.js?v=5e60585eac";
import { bars, reviewCount, seenBy, whenOf, wordsOf } from "/assets/app-review-words.js?v=b7628f6979";

const barRow = (cls) => ([words, pct]) => html`<span class="rb-row"><span>${words}</span><span class="rb-line"><span class="${cls}" style="width:${pct}%"></span></span><span class="fig">${pct}%</span></span>`;
/// drive_route_reviews' summary: nothing under three reviews.
export function reviewBars(s) {
  if (s?.liked_pct == null) return "";
  const { liked, watch } = bars(s);
  return html`<div class="card rb"><div class="rb-h"><span>${icon("upf", 20)}</span><b class="fig">${s.liked_pct}%</b><span>liked or loved it · ${reviewCount(s.reviews)}</span></div>${liked.length ? html`<span class="rb-cap">WHAT DRIVERS LIKED</span>${liked.map(barRow("good"))}` : ""}${watch.length ? html`<span class="rb-cap">WHAT TO WATCH FOR</span>${watch.map(barRow("watch"))}` : ""}<span class="rb-foot">Share of the ${s.reviews} reviews that picked each</span></div>`;
}
/// One of its reviews; `club`: the club's link, for the person's profile (members).
export function reviewItem(r, club) {
  const seen = seenBy(r);
  return reviewCard({ name: r.by || "A driver", photo: r.avatar_url, rating: r.rating, note: wordsOf(r), line: whenOf(r), href: club && r.person ? `/club/${encodeURIComponent(club)}?person=${encodeURIComponent(r.person)}` : "" },
    seen ? html`<span class="rb-seen">${icon("eye", 16)}${seen}</span>` : "");
}
