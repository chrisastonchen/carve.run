// /demo/ (Chris, 12/26): Cal.com's calendar in the page, with the email typed
// on the home page (front.js) already in it, or the time tapped on Home (app-home.js).
const CAL_LINK = "chris-aston-chen-q6edhs/30min"; // Chris's event, as in cal.com/<this>
const box = document.getElementById("cal");
const line = document.querySelector(".dm>.nr");
let email = "";
try { email = sessionStorage.getItem("carve.demo.email") || ""; } catch { /* private mode */ }

// That time once: coming back to this page is the whole calendar again.
let time = {};
try {
  const at = Date.parse(sessionStorage.getItem("carve.demo.time") || "");
  sessionStorage.removeItem("carve.demo.time");
  if (at > Date.now()) {
    const date = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
    time = { slot: new Date(at).toISOString(), date, month: date.slice(0, 7) };
  }
} catch { /* private mode */ }

// Cal.com's own loader: calls wait in a queue until its script is here.
function loadCal() {
  const cal = window.Cal = function (...args) {
    if (args[0] === "init" && typeof args[1] === "string") {
      const api = (...a) => { api.q.push(a); };
      api.q = [args];
      cal.ns[args[1]] = api;
      cal.q.push(["initNamespace", args[1]]);
    } else cal.q.push(args);
  };
  Object.assign(cal, { ns: {}, q: [], loaded: true });
  document.head.append(Object.assign(document.createElement("script"), { src: "https://app.cal.com/embed/embed.js", async: true }));
  return cal;
}

if (CAL_LINK) {
  const MARIGOLD = { "cal-brand": "#FFB13B", "cal-brand-emphasis": "#F7A022", "cal-brand-text": "#15181C" }; // the site's main buttons
  const theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const cal = loadCal();
  cal("init", { origin: "https://app.cal.com" });
  cal("inline", { elementOrSelector: box, calLink: CAL_LINK, config: { theme, ...time, ...(email ? { email } : {}) } });
  cal("ui", { theme, hideEventTypeDetails: true, cssVarsPerTheme: { light: MARIGOLD, dark: MARIGOLD } });
} else {
  // No calendar connected: the time is set by email.
  document.querySelector(".dm h1").textContent = "Schedule a demo";
  box.remove();
  line.innerHTML = '<a href="mailto:support@carve.run?subject=Carve%20demo">Email Chris</a> to set a time.';
}
