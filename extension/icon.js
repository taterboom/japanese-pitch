/*
 * The icon beside a selection, on every page unless it is turned off (settings page). It looks at
 * a selection on the page itself, tells nobody about it, and shows the icon if there is Japanese
 * in it. A click does what the shortcut does.
 */
(() => {
  if (globalThis.pitchlabIcon) return;
  globalThis.pitchlabIcon = true;

  const SIZE = 28, GAP = 6, EDGE = 4, REST = 180; // px; ms without a change before the icon comes
  const KANA = /[ぁ-ゖァ-ヺｦ-ﾝ]/, HAN = /\p{Script=Han}/u;
  const CAT = "__ICON__"; // web/public/favicon.svg, put here by scripts/build-extension.mjs
  const life = new AbortController();
  let host = null, timer = 0, held = false, wanted = false, spent = false; // spent: this selection has been opened

  // Kanji alone can be Chinese: then the page has to be Japanese, or have kana somewhere.
  function japanese(text) {
    if (KANA.test(text)) return true;
    return HAN.test(text) && (/^ja\b/i.test(document.documentElement.lang) || KANA.test(document.body?.textContent));
  }
  // Where the selection ends, if that is Japanese to read and in view. Not in text being written.
  function end() {
    const selection = getSelection();
    if (!selection.rangeCount || selection.isCollapsed) return null;
    let field = document.activeElement;
    while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement;
    if (field?.matches("input, textarea") || field?.isContentEditable) return null;
    if (!japanese(selection.toString().slice(0, 1000))) return null;
    const box = [...selection.getRangeAt(0).getClientRects()].filter((r) => r.width > 1).pop();
    return box && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth ? box : null;
  }

  function show() {
    if (!chrome.runtime?.id) return stop(); // the extension was updated or removed
    const box = wanted && !spent && end();
    if (!box) return hide();
    hide();
    host = document.createElement("div");
    host.popover = "manual";
    const top = box.top - SIZE - GAP >= EDGE ? box.top - SIZE - GAP : box.bottom + GAP;
    const left = Math.max(EDGE, Math.min(box.right + GAP, innerWidth - SIZE - EDGE));
    host.style.cssText = "all:initial;position:fixed;inset:auto;margin:0;padding:0;border:0;overflow:visible;background:none;" +
      `width:${SIZE}px;height:${SIZE}px;left:${left}px;top:${Math.min(top, innerHeight - SIZE - EDGE)}px;`;
    const root = host.attachShadow({ mode: "closed" });
    const style = new CSSStyleSheet();
    style.replaceSync(`button { all: unset; box-sizing: border-box; display: block; width: 100%; height: 100%; padding: 3px;
        border-radius: 9px; background: #fff; cursor: pointer; transition: transform .15s;
        box-shadow: 0 0 0 .5px rgba(0,0,0,.18), 0 3px 10px rgba(0,0,0,.24); animation: come .16s cubic-bezier(.2,.8,.2,1); }
      button:hover { transform: scale(1.1); } button:active { transform: scale(.96); }
      svg { display: block; width: 100%; height: 100%; }
      @keyframes come { from { opacity: 0; transform: scale(.7); } }
      @media (prefers-reduced-motion: reduce) { button { animation: none; transition: none; } }`);
    root.adoptedStyleSheets = [style];
    const button = document.createElement("button");
    button.tabIndex = -1; // the keyboard has the shortcut
    button.title = chrome.i18n.getMessage("action");
    button.setAttribute("aria-label", button.title);
    button.append(document.importNode(new DOMParser().parseFromString(CAT, "image/svg+xml").documentElement, true));
    root.append(button);
    // The press is for the icon only: the selection stays, and the page hears nothing of it.
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      host.addEventListener(type, (event) => { event.preventDefault(); event.stopPropagation(); });
    }
    button.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      done();
      chrome.runtime.sendMessage({ look: true }).catch(() => {});
    });
    // A modal dialog makes everything outside it inert.
    ([...document.querySelectorAll("dialog:modal")].pop() || document.documentElement).append(host);
    host.showPopover();
  }
  function hide() {
    host?.remove();
    host = null;
  }
  function done() {
    spent = true;
    hide();
  }
  function later() {
    clearTimeout(timer);
    if (!held) timer = setTimeout(show, REST);
  }
  function stop() {
    life.abort();
    clearTimeout(timer);
    hide();
    globalThis.pitchlabIcon = false;
  }

  const on = (type, handle) => addEventListener(type, handle, { capture: true, passive: true, signal: life.signal });
  on("pointerdown", (event) => { if (host && event.composedPath().includes(host)) return; held = true; });
  for (const type of ["pointerup", "pointercancel", "dragend"]) on(type, () => { if (held) { held = false; later(); } });
  document.addEventListener("selectionchange", () => { spent = false; hide(); later(); }, { signal: life.signal });
  for (const type of ["scroll", "resize"]) on(type, () => { if (getSelection().isCollapsed) return; hide(); later(); });
  // The panel was opened, by whichever way.
  chrome.runtime.onMessage.addListener((message) => { if (message.opened) done(); });
  // The switch on the settings page: nothing kept means on.
  function want(value) { wanted = value !== false; hide(); if (wanted) later(); }
  chrome.storage.local.get("icon").then((kept) => want(kept.icon));
  chrome.storage.onChanged.addListener((changes) => { if (changes.icon) want(changes.icon.newValue); });
})();
