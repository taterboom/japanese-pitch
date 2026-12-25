/*
 * Injected into the page when the reader asks: holds the panel (an iframe with the extension's
 * own page) next to the selection. In a closed shadow root and the top layer, so that neither
 * the page's styles nor its scripts reach it.
 */
(() => {
  if (globalThis.pitchlabOverlay) return;
  globalThis.pitchlabOverlay = true;

  const GAP = 10, EDGE = 12, WIDTH = 400, FIRST_HEIGHT = 260, WAIT = 500, EASE = "cubic-bezier(.2,.8,.2,1)";
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let host = null, frame = null, anchor = null, alive = false, shown = false;
  let given = null, before = null, orphan = null; // the text; what had the focus; the watch for an update

  function selectionBox() {
    const selection = getSelection();
    const none = !selection.rangeCount || selection.isCollapsed;
    const box = globalThis.pitchlabFieldBox?.() || (none ? null : selection.getRangeAt(0).getBoundingClientRect()); // icon.js
    const seen = box && box.bottom > box.top && box.bottom > 0 && box.top < innerHeight;
    return seen ? { left: box.left, top: box.top, bottom: box.bottom } : null;
  }

  // Under the selection, or above it if there is more room there. Without one, top right.
  function place(height) {
    const width = Math.min(WIDTH, innerWidth - 2 * EDGE);
    const below = anchor ? innerHeight - anchor.bottom - GAP - EDGE : innerHeight - 2 * EDGE;
    const above = anchor ? anchor.top - GAP - EDGE : 0;
    const under = !anchor || below >= height || below >= above;
    // Never less than half the window, even if that covers some of the page.
    const room = Math.max(under ? below : above, innerHeight / 2 - EDGE);
    const h = Math.round(Math.min(height, room, 640));
    let top = !anchor ? EDGE : under ? anchor.bottom + GAP : anchor.top - GAP - h;
    top = Math.max(EDGE, Math.min(top, innerHeight - EDGE - h));
    const left = anchor ? Math.max(EDGE, Math.min(anchor.left, innerWidth - EDGE - width)) : innerWidth - EDGE - width;
    host.style.transformOrigin = under ? "top left" : "bottom left";
    Object.assign(host.style, { width: width + "px", height: h + "px", left: left + "px", top: top + "px" });
  }

  // The panel is put together out of sight and comes when it is complete, or after WAIT ms as far
  // as it is. From then on, a change of its size is a movement.
  function show() {
    if (shown || !host) return;
    shown = true;
    host.style.opacity = 1;
    host.style.pointerEvents = "auto";
    if (calm.matches) return;
    host.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: EASE });
    host.offsetHeight; // the size it has now is where it starts
    host.style.transition = `height 240ms ${EASE}, top 240ms ${EASE}`;
  }

  function open(text) {
    anchor = selectionBox();
    given = text;
    // A modal dialog makes everything outside it inert, the top layer too: go inside.
    const home = [...document.querySelectorAll("dialog:modal")].pop() || document.documentElement;
    if (host && host.isConnected && host.parentNode === home) {
      chrome.runtime.sendMessage({ show: given }).catch(() => {});
      place(host.offsetHeight);
      frame.focus();
      return;
    }
    close(); // the page took it away, or its dialog is gone
    before = document.activeElement;
    host = document.createElement("div");
    host.popover = "manual";
    host.style.cssText = "all:initial;position:fixed;inset:auto;margin:0;padding:0;border:0;overflow:visible;" +
      "background:none;color-scheme:light dark;opacity:0;pointer-events:none;";
    const root = host.attachShadow({ mode: "closed" });
    frame = document.createElement("iframe");
    frame.title = chrome.i18n.getMessage("name");
    frame.allow = "autoplay";
    frame.src = chrome.runtime.getURL("panel.html");
    // A page that isolates itself (Cross-Origin-Embedder-Policy) blocks the frame, and the frame
    // cannot say so. The panel reports its height as soon as it runs: if it does not, it gets a
    // window of its own.
    alive = shown = false;
    frame.addEventListener("load", () => setTimeout(() => {
      if (alive || !host) return;
      close();
      chrome.runtime.sendMessage({ window: given });
    }, 1500), { once: true });
    const style = new CSSStyleSheet();
    style.replaceSync(`iframe { display: block; box-sizing: border-box; width: 100%; height: 100%; border: 0;
      border-radius: 20px; background: light-dark(#fff, #1c1c1e); color-scheme: light dark;
      box-shadow: 0 0 0 .5px light-dark(rgba(0,0,0,.16), rgba(255,255,255,.2)), 0 12px 40px rgba(0,0,0,.28); }`);
    root.adoptedStyleSheets = [style];
    root.append(frame);
    home.append(host);
    place(FIRST_HEIGHT);
    host.showPopover();
    frame.focus();
    // After an update of the extension this script and the panel are cut off from it: go away.
    orphan = setInterval(() => { if (!chrome.runtime?.id) close(); }, 2000);
    addEventListener("pointerdown", outside, true);
    addEventListener("keydown", escape, true);
  }
  function close() {
    if (!host) return;
    clearInterval(orphan);
    const inside = document.activeElement === host;
    host.remove();
    if (inside) before?.focus?.({ preventScroll: true });
    before = null;
    host = frame = null;
    removeEventListener("pointerdown", outside, true);
    removeEventListener("keydown", escape, true);
  }
  function outside(event) { if (!event.composedPath().includes(host)) close(); }
  function escape(event) {
    if (event.key !== "Escape") return;
    event.stopPropagation(); // this Escape is for the panel, not for a dialog under it
    event.preventDefault();
    close();
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message.open) open(message.open);
    else if (message.need === "text") reply(given);
    else if (message.close) close();
    else if (message.height && host) {
      place(message.height);
      if (message.complete) show();
      else if (!alive) setTimeout(show, WAIT);
      alive = true;
    }
  });
})();
