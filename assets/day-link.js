// A club drive's day link (carve.run/<day token>) opens the drive's page
// with that day (Chris, 11/30: one link per drive; route_drive_of, 0160).
// The drive page's Open route comes back with &route=1 and stays here. The
// Worker sends the links it sees before the page loads; this is for the
// rest (/r/?t=, an old link a crawler cached). Asked at once, beside the
// page's own loads; day-extras.js reads the answer for its headline.

import { SUPABASE_KEY, SUPABASE_URL } from "/assets/carve-session.js?v=9c9566882f";
import { drivePath } from "/assets/drive-words.js?v=b36c6a5fca";

const segments = location.pathname.split("/").filter(Boolean);
const params = new URLSearchParams(location.search);
const token = [segments[0] === "r" ? segments[1] : segments.length === 1 ? segments[0] : null, params.get("t")]
  .find((t) => /^[2-9a-km-np-zA-HJ-NP-Z]{10}$/.test(t || ""));

window.carveDayLink = !token ? Promise.resolve(null) : fetch(`${SUPABASE_URL}/rest/v1/rpc/route_drive_of`, {
  method: "POST",
  headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" },
  body: JSON.stringify({ p_share_token: token }),
}).then((r) => (r.ok ? r.json() : null)).catch(() => null);

window.carveDayLink.then((link) => {
  if (link?.token && !params.has("route")) location.replace(drivePath(link.token, link.day));
});
