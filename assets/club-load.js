// carve.run/club/: club v2's pages, or v1's behind the flag (club-flags.js).
import { CLUB_V2 } from "/plan/club-flags.js?v=6";
import { takeHandoff } from "/assets/handoff.js?v=d9411b8790";

// The app's Start a club, signed in (0186): the code traded before the page reads who's signed in.
await takeHandoff();

if (new URLSearchParams(location.search).has("paid")) document.getElementById("cp-status").textContent = "Finishing your payment…";

if (CLUB_V2) import("/assets/club-home.js?v=fd51f0c8cb");
else import("/assets/club-org.js?v=eb1fe6be51");
