/*
 * action6.js  —  About button (about)
 *
 * Classic script injected by main.js when its button is clicked.
 * It runs in the page's global scope and is independent of the other action files.
 *
 * Context from the clicked button is available on the <script> element:
 *   document.currentScript.dataset.actionId  -> "action key from BUTTON_SCRIPTS"
 *   document.currentScript.dataset.label     -> button label
 *   document.currentScript.dataset.bundle    -> firmware bundle (cards only)
 */
(function () {
  var el = document.currentScript;
  var detail = {
    id: 'action6',
    actionId: el && el.dataset.actionId,
    label: el && el.dataset.label,
    bundle: el && el.dataset.bundle,
    ranAt: Date.now(),
  };

  // ───────────────────────────────────────────────────────────────
  // PUT THIS BUTTON'S OWN LOGIC HERE (runs on every click).
  // ───────────────────────────────────────────────────────────────

  // Notify the page. Listen anywhere with:
  //   window.addEventListener('btx:action', (e) => console.log(e.detail))
  window.dispatchEvent(new CustomEvent('btx:action', { detail: detail }));
})();
