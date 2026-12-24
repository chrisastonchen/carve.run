// A club drive's registration link (1.7.10; Chris 12/07, via DevOps;
// Registration-Link-2026-12-07.md; Product's words 12/07): the organizer's
// field (drive-details.js), checked as the server checks it (0198:
// https only, a real domain, up to 500 characters); "Opens <domain>" under
// Register; and every opening asks "Leave Carve?" first (the club pages'
// confirm dialog, drive-delete.js).

export const REG_WORDS = {
  label: "Registration link",
  placeholder: "https://",
  bad: "Use a full link that starts with https://",
  long: "That link is too long. Use one under 500 characters.",
  opens: (domain) => `Opens ${domain}`,
  leaveTitle: "Leave Carve?",
  leaveLine: (club, domain) => `${club} takes registrations on ${domain}. Carve doesn't run that site.`,
  cancel: "Cancel",
  open: (domain) => `Open ${domain}`,
  // Drivers' report (Chris 12/07 via DevOps; Product's words, as the apps').
  report: "Report link",
  reported: "Reported",
  reportTitle: "Report This Link?",
  reportLine: "Report it if it looks unsafe, or isn't the club's real registration page.",
  reportGo: "Report",
  reportFailed: "The report didn't go through. Check your connection and try again.",
  // The save refused by the Google Web Risk check (0205 link_unsafe).
  unsafe: "This link can't be used.",
};

export const REG_MOST = 500;
const SERVER_RULE = /^https:\/\/[^\s/]+\.[^\s]+$/;

/// What's wrong with a typed link, or null (empty is fine: it's optional).
/// Spaces round it are trimmed; http is never turned into https.
export function regProblem(raw) {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  if (v.length > REG_MOST) return REG_WORDS.long;
  if (!SERVER_RULE.test(v)) return REG_WORDS.bad;
  try { new URL(v); } catch { return REG_WORDS.bad; }
  return null;
}

// Second-level suffixes where the registrable domain takes three labels.
const TWO_PART = new Set(["co.uk", "org.uk", "me.uk", "ac.uk", "com.au", "net.au", "org.au", "co.nz", "org.nz", "co.jp", "com.br", "co.za", "com.mx", "com.sg", "com.hk", "co.in", "com.cn", "com.tw", "co.kr"]);

/// The registrable domain ("www.motorsportreg.com" → "motorsportreg.com",
/// "events.club.co.uk" → "club.co.uk"); null for something not a link.
export function regDomain(url) {
  let host;
  try { host = new URL(String(url || "").trim()).hostname.toLowerCase().replace(/\.$/, ""); } catch { return null; }
  if (!host) return null;
  if (/^[\d.]+$/.test(host) || host.includes(":")) return host;
  const parts = host.split(".");
  const take = parts.length >= 3 && TWO_PART.has(parts.slice(-2).join(".")) ? 3 : 2;
  return parts.slice(-take).join(".");
}

/// Leave Carve? → opens the link in a new tab on Open (in the press itself,
/// so it isn't blocked); resolves true then, false on Cancel.
export async function confirmRegister(url, clubName) {
  const domain = regDomain(url) || url;
  const club = String(clubName || "").trim() || "The club";
  // Only where a link is opened: the planner's field needs none of this.
  const { confirmOpen } = await import("/assets/drive-delete.js?v=fea364e16d");
  return confirmOpen(
    { h: REG_WORDS.leaveTitle, p: REG_WORDS.leaveLine(club, domain), go: REG_WORDS.open(domain), keep: REG_WORDS.cancel },
    () => { window.open(url, "_blank", "noopener"); },
  );
}

/// Report link (0205 registration_link_report, signed out too): Report This
/// Link? first (Report in red, as Report This Photo); `send` sends it.
/// Resolves true once it went through (the line then reads Reported); a
/// failure is said in the dialog and it stays open.
export async function reportRegistration(send) {
  const { confirmReport } = await import("/assets/drive-delete.js?v=fea364e16d");
  return confirmReport(
    { h: REG_WORDS.reportTitle, p: REG_WORDS.reportLine, go: REG_WORDS.reportGo, keep: REG_WORDS.cancel },
    async () => { try { await send(); } catch { throw new Error(REG_WORDS.reportFailed); } },
    REG_WORDS.reportFailed,
  );
}
