// Club v2's switches (Chris, 11/9 night), in plan/ so the planner, the
// club pages and the planner's fixture pages all reach them. CLUB_V2 on: the v2 pages (Club
// home, settings, the drive page) and the planner without the cut steps.
// Off: the v1 club page and planner steps, still on the branch. Nothing cut
// is deleted; it is only not shown.
//
// CUT: what v2 leaves out (Club-v2-Requirements-2026-11-09.md, "Still
// cut"): attendee management, groups, Send and the route email, the drive
// link's check-in list.
export const CLUB_V2 = true;
/// The drive pass card on a club drive's day link (P1, route-pass.js). Off
/// (Chris, 11/10: "Remove it for now. We will need a more elegant
/// solution."): a day's link opens as a plain route page. The code stays.
export const DRIVE_PASS_UI = false;
/// Apex on club routes, the link page's "Free from your club" card (board
/// A1; Product, 11/11). Off: a day's link is the route page as it is today,
/// no Apex words. Off again for 1.7.10 (Chris 12/11, Link-Open-Popups §3: club
/// route pages don't announce the route's free Apex; Apex itself unchanged).
/// The code stays.
export const ROUTE_APEX_UI = false;
/// The drive album on the drive page and day links (0141/0142). Off for
/// phase 1 (Chris, 11/26): the privacy text doesn't cover albums yet, and
/// 0144 takes the album's writes away from the API. About this drive stays.
export const ALBUM_UI = true;
/// The 2.0 apps are in the stores. Off while the stores still have 1.7.8; true
/// the day 2.0 is out in both. Until then it holds back:
/// - other people's reviews, everywhere but for a club's own organizers (1.7.8
///   tells reviewers "Reviews aren't shown to anyone yet"), and the review
///   form says who sees one meanwhile: othersShown, app-review-words.js;
/// - Settings' line about push notifications, which 1.7.8 doesn't set.
/// And it says meanwhile what today's app does, under Route Visibility and in
/// a note's box, and that reviews become public, in the Terms notice.
export const APPS_2_0 = false;
export const CUT = Object.freeze({
  attendees: CLUB_V2,
  invites: CLUB_V2,
  groups: CLUB_V2,
  send: CLUB_V2,
  checkinList: CLUB_V2,
  memberBook: CLUB_V2,
});
