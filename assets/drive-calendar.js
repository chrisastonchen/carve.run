// Add to Calendar on the locked club route page (1.7.10 tail end; Product
// 12/07, Copy-1.7.9-Strings.md "Remind Me on the locked route page": the
// web's Remind Me, since the web can't remind). One .ics with two events:
//   "<drive>: route unlocks" at the unlock, 15 minutes, "The route is ready.
//     Download it before you go." and Day 1's route link. Left out when the
//     club doesn't lock, the unlock has passed, or it's under an hour before
//     the 3-hour alert.
//   "<drive>" from Day 1's meet to leave, at the meet place, with Day 1's
//     link, and an alert 3 hours before: "Meet at <place>, <8:00 AM>.
//     Download the route now, in case there's no signal on the way." (no
//     place: "Meet at <8:00 AM>. …"). An organizers-only route isn't theirs
//     to download: the meet alone.
// The meet in the drive's own time zone (TZID, with its VTIMEZONE); UIDs from
// the drive's id, "unlock" and "meet", so a second download updates them.

export const CAL_WORDS = {
  button: "Add to Calendar",
  unlockTitle: (drive) => `${drive}: route unlocks`,
  unlockLine: "The route is ready. Download it before you go.",
  alert: (place, time, route = true) => `${place ? `Meet at ${place}, ${time}.` : `Meet at ${time}.`}${route ? " Download the route now, in case there's no signal on the way." : ""}`,
};

const SITE = "https://carve.run/";
const HOUR = 3600_000;

/// The zone's offset from UTC at an instant, in minutes (Los Angeles in
/// January: -480).
export function zoneOffset(ms, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/// "2027-01-09" + "09:00" in the zone → the instant (ms).
export function zonedInstant(date, time, zone) {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let at = guess - zoneOffset(guess, zone) * 60000;
  at = guess - zoneOffset(at, zone) * 60000;
  return at;
}

const pad = (n) => String(n).padStart(2, "0");
const utcStamp = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; };
const localStamp = (date, time) => `${date.replace(/-/g, "")}T${time.replace(":", "").slice(0, 4)}00`;
const offsetText = (min) => `${min < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(min) / 60))}${pad(Math.abs(min) % 60)}`;

/// RFC 5545 text: backslash, semicolon, comma and newlines escaped.
export const icsText = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/// Lines folded at 75 octets, CRLF.
function fold(lines) {
  const enc = new TextEncoder();
  return lines.flatMap((line) => {
    const out = [];
    let cur = "";
    for (const ch of line) {
      if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ""; }
      cur += ch;
    }
    out.push(cur);
    return out.map((l, i) => (i ? ` ${l}` : l));
  }).join("\r\n") + "\r\n";
}

/// The calendar for a locked drive, or null when there's nothing to add.
/// `drive`: route_drive's answer (drive_id, drive_name, time_zone, days[0]
/// .share_token and .start_name, access.unlocks_at); `view`: drive_view's
/// (days[0].meet, .leave, .place.name), when it read.
export function driveCalendar(drive, view, now = Date.now()) {
  const zone = drive?.time_zone || view?.drive?.time_zone;
  const name = String(drive?.drive_name || view?.drive?.name || "").trim();
  const token = drive?.days?.[0]?.share_token;
  if (!zone || !name || !token || !drive?.drive_id) return null;
  const link = `${SITE}${token}`;
  const day1 = view?.days?.[0] || null;
  const date = day1?.date || drive.days[0].date;
  const meet = /^\d{2}:\d{2}/.test(day1?.meet || "") ? day1.meet.slice(0, 5) : null;
  const leave = /^\d{2}:\d{2}/.test(day1?.leave || "") ? day1.leave.slice(0, 5) : null;
  const place = String(day1?.place?.name || drive.days[0].start_name || "").trim();
  const meetAt = date && meet ? zonedInstant(date, meet, zone) : null;
  const unlockAt = drive.access?.unlocks_at ? Date.parse(drive.access.unlocks_at) : null;
  const unlockKept = unlockAt && unlockAt > now && (!meetAt || unlockAt <= meetAt - 4 * HOUR);
  if (!meetAt && !unlockKept) return null;

  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Carve//Club drives//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  if (meetAt) {
    const off = offsetText(zoneOffset(meetAt, zone));
    lines.push("BEGIN:VTIMEZONE", `TZID:${zone}`, "BEGIN:STANDARD", "DTSTART:19700101T000000", `TZOFFSETFROM:${off}`, `TZOFFSETTO:${off}`, "END:STANDARD", "END:VTIMEZONE");
  }
  const stamp = utcStamp(now);
  if (unlockKept) {
    lines.push("BEGIN:VEVENT", `UID:${drive.drive_id}-unlock@carve.run`, `DTSTAMP:${stamp}`, `DTSTART:${utcStamp(unlockAt)}`, `DTEND:${utcStamp(unlockAt + 15 * 60000)}`,
      `SUMMARY:${icsText(CAL_WORDS.unlockTitle(name))}`, `DESCRIPTION:${icsText(`${CAL_WORDS.unlockLine}\n${link}`)}`, `URL:${link}`, "END:VEVENT");
  }
  if (meetAt) {
    const time = new Date(meetAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone });
    const end = leave && leave > meet ? leave : null;
    lines.push("BEGIN:VEVENT", `UID:${drive.drive_id}-meet@carve.run`, `DTSTAMP:${stamp}`, `DTSTART;TZID=${zone}:${localStamp(date, meet)}`,
      end ? `DTEND;TZID=${zone}:${localStamp(date, end)}` : "DURATION:PT30M",
      `SUMMARY:${icsText(name)}`, ...(place ? [`LOCATION:${icsText(place)}`] : []), `DESCRIPTION:${icsText(link)}`, `URL:${link}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT3H", `DESCRIPTION:${icsText(CAL_WORDS.alert(place, time, drive.access?.state !== "organizers_only"))}`, "END:VALARM", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return fold(lines);
}

/// The file's name: the drive's, safe for a download.
export const calendarFile = (name) => `${String(name || "Carve drive").replace(/[\\/:*?"<>|]+/g, "").trim().slice(0, 80) || "Carve drive"}.ics`;

/// Hands the .ics to the browser as a download.
export function downloadCalendar(ics, name) {
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = calendarFile(name);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
