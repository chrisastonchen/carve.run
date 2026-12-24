// The 2.0 pages' windows, small menus and one-line messages.
import { draw, html, icon } from "/assets/app-ui.js?v=2f69c64595";

/// A window over the page: `body` an html`` piece. Esc, a click outside and
/// anything with data-close shut it. → { box, close }. `alert`: a question
/// (Leave, Delete). `label`: its name for screen readers. `onClose` runs once.
export function openWindow(body, { label, wide = 480, alert = false, cls = "", onClose } = {}) {
  const box = document.createElement("dialog");
  box.className = `dlg ${cls}`.trim();
  box.style.setProperty("--w", `${wide}px`);
  if (alert) box.setAttribute("role", "alertdialog");
  box.setAttribute("aria-label", label);
  draw(box, body);
  document.body.append(box);
  const from = document.activeElement;
  box.addEventListener("close", () => { box.remove(); if (from?.isConnected) from.focus({ preventScroll: true }); onClose?.(); }, { once: true });
  let downOutside = false; // a drag that ends outside isn't a click outside
  box.addEventListener("pointerdown", (e) => { downOutside = e.target === box; });
  box.addEventListener("click", (e) => { if ((e.target === box && downOutside) || e.target.closest?.("[data-close]")) box.close(); });
  // The window itself takes the focus, not its first button (no ring on opening).
  box.tabIndex = -1;
  box.showModal();
  box.focus();
  return { box, close: () => box.open && box.close() };
}

/// "Leave Skyline Drivers?": Cancel and the act. `act` runs with the button
/// off; a thrown error's words show and the window stays. → true when done.
export function ask({ title, line, action, cancel = "Cancel", danger = true, act }) {
  return new Promise((done) => {
    let did = false;
    const { box, close } = openWindow(html`<h2 class="h1 dlg-t">${title}</h2>${line ? html`<p class="dlg-p">${line}</p>` : ""}<p class="dlg-err" role="alert" hidden></p><div class="dlg-two"><button type="button" class="btn quiet big" data-close>${cancel}</button><button type="button" class="btn big${danger ? " danger" : ""}" data-act>${action}</button></div>`,
      { label: title, wide: 440, alert: true, onClose: () => done(did) });
    box.classList.add("ask");
    box.querySelector("[data-act]").addEventListener("click", async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      try { await act?.(); did = true; close(); } catch (failure) {
        button.disabled = false;
        const said = box.querySelector(".dlg-err");
        said.textContent = failure?.message || "Something went wrong. Try again.";
        said.hidden = false;
      }
    });
  });
}

/// A small menu under `button` (its right edge lined up): rows of
/// { label, icon, danger, run } or "-" for a line.
let shutMenu = null;
export function toggleMenu(button, rows, { label = "Menu" } = {}) {
  if (shutMenu) { const same = shutMenu.button === button; shutMenu(); if (same) return; }
  const box = document.createElement("div");
  box.className = "pop";
  box.setAttribute("role", "menu");
  box.setAttribute("aria-label", label);
  draw(box, html`${rows.map((r, i) => (r === "-" ? html`<hr>` : html`<button type="button" role="menuitem" data-i="${i}"${r.danger ? html` class="danger"` : ""}>${r.icon ? icon(r.icon, 20) : ""}${r.label}</button>`))}`);
  document.body.append(box);
  button.setAttribute("aria-expanded", "true");
  const place = () => {
    const at = button.getBoundingClientRect();
    box.style.top = `${at.bottom + scrollY + 8}px`;
    box.style.left = `${Math.max(12, Math.min(at.right - box.offsetWidth, document.documentElement.clientWidth - box.offsetWidth - 12)) + scrollX}px`;
  };
  place();
  const close = (focus = false) => {
    box.remove();
    button.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", out, true);
    document.removeEventListener("keydown", key, true);
    removeEventListener("resize", place);
    shutMenu = null;
    if (focus) button.focus();
  };
  const out = (e) => { if (!box.contains(e.target) && !button.contains(e.target)) close(); };
  const key = (e) => {
    const items = [...box.querySelectorAll("button")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "Tab") close();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1) + (i < 0 && e.key === "ArrowUp" ? 1 : 0)) % items.length].focus(); }
  };
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (!b) return; close(true); rows[+b.dataset.i].run?.(); });
  document.addEventListener("pointerdown", out, true);
  document.addEventListener("keydown", key, true);
  addEventListener("resize", place);
  shutMenu = Object.assign(close, { button });
  if (button.matches(":focus-visible")) box.querySelector("button")?.focus();
}

/// A line at the foot of the page for a few seconds ("Link copied").
let toastTimer = 0;
export function toast(text) {
  let box = document.getElementById("toast");
  if (!box) {
    box = document.createElement("div");
    box.id = "toast";
    box.className = "toast";
    box.setAttribute("role", "status");
    document.body.append(box);
  }
  box.textContent = text;
  box.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("on"), 4000);
}
