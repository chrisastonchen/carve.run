// Repeated place names in a route told apart (Product's E3-14(b), Chris's
// E2E 11/30: "Highway 25: Hollister to Pi…" ×4): its town, "near Tres
// Pinos", else how far along, "· mile 112" (metric "· km 180"), as the apps
// do. The planner's rows and the route page's list.

const key = (s) => String(s || "").trim().toLowerCase();

/// items: [{ name, town?, meters? }] → the words to add to each name, "" for
/// a name that's the only one of its kind. Two still alike (the same town)
/// go by their distance.
export function nameSuffixes(items, { metric = false } = {}) {
  const count = new Map();
  for (const it of items) if (it?.name) count.set(key(it.name), (count.get(key(it.name)) || 0) + 1);
  const far = (it) => (Number.isFinite(it?.meters) ? `· ${metric ? "km" : "mile"} ${Math.round(it.meters / (metric ? 1000 : 1609.344))}` : "");
  const town = (it) => (it?.town && !key(it.name).includes(key(it.town)) ? `near ${it.town}` : far(it));
  const first = items.map((it) => (it?.name && count.get(key(it.name)) > 1 ? town(it) : ""));
  const whole = items.map((it, i) => `${key(it?.name)}|${first[i]}`);
  return first.map((s, i) => (s && whole.filter((w) => w === whole[i]).length > 1 ? far(items[i]) : s));
}
