// carve.run/club/: club v2's pages, or v1's behind the flag (club-flags.js).
import { CLUB_V2 } from "/plan/club-flags.js?v=5";

if (new URLSearchParams(location.search).has("paid")) document.getElementById("cp-status").textContent = "Finishing your payment…";

if (CLUB_V2) import("/assets/club-home.js?v=d8689ab606");
else import("/assets/club-org.js?v=1cd1989e55");
