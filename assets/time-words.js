// How a route's time and climb read (Product's E6-4, Chris's E2E 11/30; the
// apps' DurationFormat.drive / DriveText.duration): under an hour "42 min",
// from an hour "9h 24m" / "1h"; a climb from 1,000 rounded DOWN to the 100
// and in thousands, "15.4K ft" / "4.7K m" (".0" dropped). Not for stays,
// clock times or the drive screen.

/// Minutes (rounded) → "42 min", "9h 24m", "1h".
export function driveTime(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

/// A climb in the unit shown (feet or metres) → "850 ft", "15.4K ft", "1K ft".
export function climbText(amount, unit = "ft") {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  if (n < 1000) return `${n.toLocaleString("en-US")} ${unit}`;
  const k = Math.floor(n / 100) / 10;
  return `${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1)}K ${unit}`;
}
