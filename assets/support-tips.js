// /support/'s Show tips again (Chris, 11/30: tips re-openable from Help):
// every tour and tip shows again in this browser (tour.js clearTips).
import { clearTips } from "/plan/tour.js?v=5";

const button = document.getElementById("tips-again");
button?.addEventListener("click", () => {
  clearTips();
  document.getElementById("tips-said").textContent = "Done. Tips show again as you go.";
});
