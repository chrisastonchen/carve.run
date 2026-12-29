// The club guides' Try Club button (scripts/club/club_guides.py): signed
// in, it goes straight to Start a club; signed out, the site's sign-in
// first, then Start a club. The home page's and How it Works' links
// (data-club-try="join") go to the sign-up page instead.

import { signedIn } from "/assets/club-api.js?v=7bd1db9778";

const START = "/club/?start=1";

for (const a of document.querySelectorAll("a[data-club-try]")) {
  a.addEventListener("click", async (e) => {
    e.preventDefault();
    if (!(await signedIn()) && window.carveSignIn) window.carveSignIn({ join: a.dataset.clubTry === "join", returnTo: START });
    else location.assign(START);
  });
}
