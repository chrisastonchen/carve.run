// carve.run/club/: club v2's pages, or v1's behind the flag (club-flags.js).
import { CLUB_V2 } from "/plan/club-flags.js?v=5";
import { takeHandoff } from "/assets/handoff.js?v=14cba135bc";

// The app's Start a club, signed in (0186): the code traded before the page reads who's signed in.
await takeHandoff();

if (new URLSearchParams(location.search).has("paid")) document.getElementById("cp-status").textContent = "Finishing your payment…";

if (CLUB_V2) import("/assets/club-home.js?v=168fa88506");
else import("/assets/club-org.js?v=1cd1989e55");
