/*
 * The icon beside a selection, on every page unless it is turned off (settings page). It looks at
 * a selection on the page itself, tells nobody about it, and shows the icon if there is Japanese
 * in it. A click does what the shortcut does.
 *
 * It comes up all day long, so it must not catch the eye: one soft fade for each selection, no
 * change of size, dark on a dark page, and always at the same corner of the selected text: above
 * its end, to the right, wherever the mouse is. After that it moves with the text, and can be
 * dragged off what it covers. In text being written it keeps out of the way of the keyboard:
 * not while an input method is converting, and not for what Tab selects on its way through a form.
 */
(() => {
  if (globalThis.pitchlabIcon) return;
  globalThis.pitchlabIcon = true;

  const SIZE = 28, GAP = 8, EDGE = 4, REST = 180; // px; ms without a change before the icon comes
  const KANA = /[ぁ-ゖァ-ヺｦ-ﾝ]/, HAN = /\p{Script=Han}/u;
  const CAT = "__ICON__"; // web/public/favicon.svg, put here by scripts/build-extension.mjs
  const life = new AbortController();
  let host = null, spot = null, line = 0, offset = null, clear = false, timer = 0, held = false, composing = false, tabbed = false, wanted = false, spent = false; // spent: this selection has been opened

  // Kanji alone can be Chinese: then the page has to be Japanese, or have kana somewhere.
  function japanese(text) {
    if (KANA.test(text)) return true;
    return HAN.test(text) && (/^ja\b/i.test(document.documentElement.lang) || KANA.test(document.body?.textContent));
  }
  // The text field the reader is in, if part of its text is selected. Passwords are left alone.
  function inField() {
    let field = document.activeElement;
    while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement;
    return field?.matches("textarea, input:not([type=password])") && field.selectionStart < field.selectionEnd ? field : null;
  }
  // A page cannot ask where the text inside a field is. So the same text is laid out in the same
  // way, unseen, over the field, and that can be asked.
  let twin = null; // { field, from, to, box }
  function copyOf(field) {
    const box = document.createElement("div"), looks = getComputedStyle(field), px = parseFloat;
    box.lang = field.closest("[lang]")?.lang || ""; // chooses the font for characters that the field's own lacks
    for (const name of looks) box.style.setProperty(name, looks.getPropertyValue(name));
    Object.assign(box.style, { display: "block", position: "fixed", inset: "auto", boxSizing: "border-box", margin: 0, border: 0,
      minWidth: 0, maxWidth: "none", minHeight: 0, maxHeight: "none", transform: "none", transition: "none", animation: "none",
      overflow: "hidden", visibility: "hidden", pointerEvents: "none" });
    if (field.tagName === "INPUT") { // one line, in the middle
      box.style.whiteSpace = "pre";
      box.style.lineHeight = field.clientHeight - px(looks.paddingTop) - px(looks.paddingBottom) + "px";
    }
    box.textContent = field.value;
    document.documentElement.append(box);
    const copy = { field, from: field.selectionStart, to: field.selectionEnd, box };
    align(copy);
    return copy;
  }
  function align({ field, box }) {
    const outer = field.getBoundingClientRect();
    Object.assign(box.style, { left: outer.left + field.clientLeft + "px", top: outer.top + field.clientTop + "px",
      width: outer.width - (field.offsetWidth - field.clientWidth) + "px", height: field.clientHeight + "px" });
    box.scrollTop = field.scrollTop;
    box.scrollLeft = field.scrollLeft;
  }
  function selectedIn({ from, to, box }) {
    const range = document.createRange();
    range.setStart(box.firstChild, from);
    range.setEnd(box.firstChild, to);
    return range;
  }
  // For the panel (overlay.js), which opens beside the same text.
  globalThis.pitchlabFieldBox = () => {
    const field = inField(), copy = field && copyOf(field);
    if (!copy) return null;
    const box = selectedIn(copy).getBoundingClientRect(), outer = field.getBoundingClientRect();
    copy.box.remove();
    // What is scrolled out of the field is not to be seen.
    return { left: Math.max(box.left, outer.left), top: Math.max(box.top, outer.top), bottom: Math.min(box.bottom, outer.bottom) };
  };

  const boxes = (range) => [...range.getClientRects()].filter((r) => r.width > 1);
  const boxOf = (range) => boxes(range)[line] || boxes(range).pop();
  const inView = (box) => box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  // Where the selected text ends, if it is Japanese to read: the piece of text, with the number of
  // its line in `line`. When the end is out of sight, the last line that is not.
  function end() {
    const field = inField();
    if (field) {
      if (tabbed || !japanese(field.value.slice(field.selectionStart, field.selectionEnd).slice(0, 1000))) return null;
      twin = copyOf(field);
      return lastSeen([selectedIn(twin)]);
    }
    const selection = getSelection();
    if (!selection.rangeCount || selection.isCollapsed) return null;
    if (!japanese(selection.toString().slice(0, 1000))) return null;
    // One text node, so that following it stays cheap when a whole page is selected.
    const range = selection.getRangeAt(0).cloneRange(), nodes = [];
    const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (range.intersectsNode(walker.currentNode)) nodes.push(walker.currentNode);
    return lastSeen((function* () {
      for (const node of nodes.reverse()) {
        const part = document.createRange();
        part.selectNodeContents(node);
        if (node === range.startContainer) part.setStart(node, range.startOffset);
        if (node === range.endContainer) part.setEnd(node, range.endOffset);
        yield part;
      }
      yield range;
    })());
  }
  function lastSeen(parts) {
    let covered = null; // in view, but with something over it: only if there is nothing better
    for (const part of parts) {
      const list = boxes(part);
      for (let i = list.length - 1; i >= 0; i--) {
        if (!inView(list[i])) continue;
        if (uncovered(list[i], part)) { line = i; return part; }
        covered ||= { part, i };
      }
    }
    line = covered?.i ?? 0;
    return covered?.part || null;
  }
  function owner(part = spot) {
    const node = part.commonAncestorContainer;
    return twin ? twin.field : node.nodeType === 1 ? node : node.parentElement || document.documentElement;
  }
  // Whether the text itself is at that place: not scrolled out of its pane, nor under a fixed header.
  function uncovered(box, part) {
    const found = hit((box.left + box.right) / 2, (box.top + box.bottom) / 2);
    return (host && found === host) || owner(part).contains(found); // the icon may have been dragged there
  }
  function hit(x, y) {
    let element = document.elementFromPoint(x, y);
    for (let inner; (inner = element?.shadowRoot?.elementFromPoint(x, y)) && inner !== element;) element = inner;
    return element;
  }
  // Where the icon goes, kept as a distance from the text.
  function aim(box) {
    let left = box.right + GAP, top = box.top - GAP - SIZE;
    if (top < EDGE) top = box.bottom + GAP;
    const edge = innerWidth - SIZE - EDGE;
    left = Math.max(EDGE, Math.min(left, edge));
    top = Math.max(EDGE, Math.min(top, innerHeight - SIZE - EDGE));
    // Other extensions put an icon there too: then next to it.
    const other = floating(left + SIZE / 2, top + SIZE / 2);
    if (other) left = other.right + GAP <= edge ? other.right + GAP : Math.max(EDGE, other.left - GAP - SIZE);
    offset = { x: left - box.left, y: top - box.top };
  }
  function floating(x, y) {
    for (let element = hit(x, y); element; element = element.parentElement || element.getRootNode().host) {
      const box = element.getBoundingClientRect();
      if (box.width > 80 || box.height > 80) return null;
      if (/fixed|absolute/.test(getComputedStyle(element).position)) return box;
    }
    return null;
  }
  // Moves the icon with the text, and hides it while there is no room. At rest it may change place.
  function place(rest) {
    if (twin) align(twin);
    const box = boxOf(spot);
    let seen = !!box && inView(box);
    if (seen) {
      const open = uncovered(box);
      clear ||= open; // on a page where the text never is, something always lies over it: no use asking
      seen = open || !clear;
    }
    const fits = () => {
      const left = box.left + offset.x, top = box.top + offset.y;
      return left >= EDGE && left <= innerWidth - SIZE - EDGE && top >= EDGE && top <= innerHeight - SIZE - EDGE;
    };
    if (seen && !fits()) {
      host.style.visibility = "hidden"; // so that it does not find itself
      if (rest) aim(box);
      else seen = false;
    }
    host.style.visibility = seen ? "visible" : "hidden";
    if (!seen) return;
    // From the top of the page, not of the window: the browser then scrolls it along with the text.
    host.style.left = box.left + offset.x + scrollX + "px";
    host.style.top = box.top + offset.y + scrollY + "px";
  }
  // Light text means a dark page. The canvas reads every way of writing a colour.
  function darkPage() {
    const pen = new OffscreenCanvas(1, 1).getContext("2d");
    pen.fillStyle = getComputedStyle(owner()).color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b] = pen.getImageData(0, 0, 1, 1).data;
    return r * .3 + g * .59 + b * .11 > 140;
  }

  function show() {
    if (!chrome.runtime?.id) return stop(); // the extension was updated or removed
    if (!wanted || spent || composing) return hide();
    // A field inside a web component does not tell the page when its selection changes.
    if (twin && (inField() !== twin.field || twin.field.selectionStart !== twin.from || twin.field.selectionEnd !== twin.to)) hide();
    const fresh = !host;
    if (fresh) {
      spot = end();
      if (!spot) return hide();
      aim(boxOf(spot));
      clear = false;
      build(darkPage());
    }
    // A modal dialog makes everything outside it inert.
    const home = [...document.querySelectorAll("dialog:modal")].pop() || document.documentElement;
    if (host.parentNode !== home) {
      home.append(host);
      host.showPopover();
    }
    place(true);
    if (fresh && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      host.animate({ opacity: [0, 1] }, { duration: 240, easing: "ease-in-out" });
    }
  }
  function build(dark) {
    host = document.createElement("div");
    host.popover = "manual";
    host.style.cssText = "all:initial;position:absolute;inset:auto;margin:0;padding:0;border:0;overflow:visible;background:none;" +
      `width:${SIZE}px;height:${SIZE}px;`;
    const root = host.attachShadow({ mode: "closed" });
    const style = new CSSStyleSheet();
    style.replaceSync(`button { all: unset; box-sizing: border-box; display: block; width: 100%; height: 100%; padding: 3px;
        position: relative; touch-action: none; border-radius: 9px; background: ${dark ? "#48484a" : "#fff"}; cursor: pointer;
        box-shadow: 0 0 0 .5px ${dark ? "rgba(255,255,255,.16)" : "rgba(0,0,0,.18)"}, 0 1px 3px rgba(0,0,0,.14); }
      button:hover { filter: brightness(${dark ? 1.15 : .94}); } button:active { filter: brightness(.86); }
      button::before { content: ""; position: absolute; inset: -4px; } /* easier to hit than it looks */
      svg { display: block; width: 100%; height: 100%; }`);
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
    let grip = null, dragged = false;
    button.addEventListener("pointerdown", (event) => {
      dragged = false;
      if (event.button !== 0) return;
      const box = host.getBoundingClientRect();
      grip = { x: event.clientX, y: event.clientY, left: box.left, top: box.top };
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointermove", (event) => {
      const x = event.clientX - grip?.x, y = event.clientY - grip?.y, text = grip && boxOf(spot);
      if (!text || (!dragged && Math.hypot(x, y) < 4)) return; // a hand is never quite still in a click
      dragged = true;
      offset = { x: Math.max(EDGE, Math.min(grip.left + x, innerWidth - SIZE - EDGE)) - text.left,
        y: Math.max(EDGE, Math.min(grip.top + y, innerHeight - SIZE - EDGE)) - text.top };
      place(false);
    });
    button.addEventListener("lostpointercapture", () => { grip = null; });
    button.addEventListener("click", (event) => {
      if (!event.isTrusted || dragged) return;
      done();
      chrome.runtime.sendMessage({ look: true }).catch(() => {});
    });
  }
  function hide() {
    host?.remove();
    twin?.box.remove();
    host = spot = twin = null;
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
  on("pointerdown", (event) => { if (host && event.composedPath().includes(host)) return; held = true; tabbed = false; });
  on("keydown", (event) => { tabbed = event.key === "Tab"; });
  on("compositionstart", () => { composing = true; hide(); });
  on("compositionend", () => { composing = false; later(); });
  for (const type of ["input", "focusout"]) on(type, () => { if (twin) { hide(); later(); } });
  for (const type of ["pointerup", "pointercancel", "dragend"]) on(type, () => { if (held) { held = false; later(); } });
  document.addEventListener("selectionchange", () => { spent = false; hide(); later(); }, { signal: life.signal });
  for (const type of ["scroll", "resize"]) on(type, () => { if (host) place(false); later(); });
  // The panel was opened, by whichever way.
  chrome.runtime.onMessage.addListener((message) => { if (message.opened) done(); });
  // The switch on the settings page: nothing kept means on.
  function want(value) {
    wanted = value !== false;
    // Our own site has a demo of this icon, and leaves the place to the real one.
    if (location.host === "japanese-pitch.44san.com") document.documentElement.toggleAttribute("data-pitchlab-icon", wanted);
    hide();
    if (wanted) later();
  }
  chrome.storage.local.get("icon").then((kept) => want(kept.icon));
  chrome.storage.onChanged.addListener((changes) => { if (changes.icon) want(changes.icon.newValue); });
})();
