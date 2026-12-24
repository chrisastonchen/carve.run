// Who sees a club route, said to its organizers (1.7.10; Product 12/07, Copy
// list "Hidden from drivers · Unlocks in 2d 3h"): the route page's banner
// (club-org-view.js) and the planner's, over the map (board 13b).

export const ACCESS_WORDS = { hidden: "Hidden from drivers", unlocksIn: "Unlocks in" };

/// "2d 14h", "3h 12m", "12m": what's left until `at` (ms).
export function untilText(at, now = Date.now()) {
  const m = Math.max(0, Math.floor((at - now) / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${mm}m`;
  return `${mm}m`;
}

/// "Hidden from drivers · Unlocks in 2d 14h" before the unlock, "Hidden from
/// drivers" after the lock, null while drivers see it. `access`: route_drive's
/// { unlocks_at, locks_at }.
export function bannerText(access, now = Date.now()) {
  const unlocks = Date.parse(access?.unlocks_at || "");
  const locks = Date.parse(access?.locks_at || "");
  if (Number.isFinite(unlocks) && now < unlocks) return `${ACCESS_WORDS.hidden} · ${ACCESS_WORDS.unlocksIn} ${untilText(unlocks, now)}`;
  if (Number.isFinite(locks) && now >= locks) return ACCESS_WORDS.hidden;
  return null;
}
