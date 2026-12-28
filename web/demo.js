"use strict";
/*
 * The extension, tried on the page: select a sentence in the demo and the cat appears where the
 * extension puts it (above the end of the text, to the right); a click draws the whole sentence,
 * with the page's own engine. Until someone tries, the first sentence is shown as if it had been
 * opened. The text in the top bar leads here and selects that sentence, so that all that is left
 * to do is to click the cat.
 *
 * With the extension installed its own cat comes, and this one stays away.
 *
 * Depends on: i18n.js, app.js (PITCHLAB.draw). Only in the build when the extension has a store page.
 */
(function () {
  function $(id) { return document.getElementById(id); }
  var demo = $("demo"), text = $("demo-text"), cat = $("demo-cat"), panel = $("demo-panel");
  var SIZE = 28, GAP = 8, REST = 180; // as in extension/icon.js
  var timer = 0, held = false, turn = 0, sample = false;
  var still = matchMedia("(prefers-reduced-motion: reduce)");
  var touch = matchMedia("(hover: none)");

  function installed() { return document.documentElement.hasAttribute("data-pitchlab-icon"); }
  function fade(node, ms) { if (!still.matches) node.animate({ opacity: [0, 1] }, { duration: ms, easing: "ease-in-out" }); }
  function wait(ms) { return new Promise(function (done) { setTimeout(done, ms); }); }

  /* What is selected in the demo: the text, and the boxes of its first and last line. */
  function selected() {
    var selection = getSelection();
    if (!selection.rangeCount || selection.isCollapsed) return null;
    var range = selection.getRangeAt(0);
    if (!text.contains(range.startContainer) || !text.contains(range.endContainer)) return null;
    var boxes = [].filter.call(range.getClientRects(), function (r) { return r.width > 1; });
    var said = selection.toString().replace(/\s+/g, "");
    return said && boxes.length ? { text: said, start: boxes[0], end: boxes[boxes.length - 1] } : null;
  }
  function offer() {
    var found = selected();
    if (!found || installed()) return;
    var outer = demo.getBoundingClientRect();
    cat.style.left = Math.min(found.end.right - outer.left + GAP, outer.width - SIZE - GAP) + "px";
    cat.style.top = found.end.top - outer.top - GAP - SIZE + "px";
    cat.hidden = false;
    fade(cat, 240);
  }
  async function open() {
    var found = selected();
    if (!found) return;
    var mine = ++turn, outer = demo.getBoundingClientRect();
    var place = { above: found.start.top - outer.top, below: found.end.bottom - outer.top };
    var drawn;
    cat.hidden = true;
    // The engine may still be on its way, when the page has just been opened.
    var slow = setTimeout(function () { show(document.createTextNode(I18N.t("loadingEngine")), place); }, 300);
    try { drawn = await PITCHLAB.draw(found.text); }
    catch (e) { drawn = document.createTextNode(I18N.t("analyzeFailed")); }
    clearTimeout(slow);
    if (mine === turn) show(drawn, place);
  }
  /* Under the text; over it where there is more room. */
  function show(content, place) {
    var fresh = panel.hidden, height = demo.clientHeight, room = height - place.below;
    var over = room < 220 && place.above > room;
    panel.style.top = over ? "auto" : place.below + GAP + "px";
    panel.style.bottom = over ? height - place.above + GAP + "px" : "auto";
    panel.style.maxHeight = (over ? place.above : room) - GAP - 12 + "px";
    panel.hidden = false;
    panel.replaceChildren(content);
    panel.scrollTop = 0;
    if (fresh) fade(panel, 200);
  }
  function clear() {
    turn++;
    sample = false;
    text.firstElementChild.classList.remove("picked");
    clearTimeout(timer);
    cat.hidden = panel.hidden = true;
  }

  /* The example: the first sentence, marked and open. The visitor's own selection is not touched. */
  async function example() {
    var first = text.firstElementChild, mine = ++turn, drawn;
    sample = true;
    first.classList.add("picked");
    try { drawn = await PITCHLAB.draw(first.textContent); } catch (e) { return; }
    if (mine !== turn) return;
    var outer = demo.getBoundingClientRect(), boxes = first.getClientRects();
    show(drawn, { above: boxes[0].top - outer.top, below: boxes[boxes.length - 1].bottom - outer.top });
  }
  new IntersectionObserver(function (seen, watch) {
    if (!seen[0].isIntersecting) return;
    watch.disconnect();
    if (!selected()) example();
    // The text breaks elsewhere in another width.
    var width = demo.clientWidth;
    new ResizeObserver(function () {
      if (width === (width = demo.clientWidth)) return;
      if (sample) example(); else clear();
    }).observe(demo);
  }, { rootMargin: "400px" }).observe(demo);

  document.addEventListener("selectionchange", function () {
    if (!selected() && (sample || cat.hidden && panel.hidden)) return;
    clear();
    if (!held) timer = setTimeout(offer, REST);
  });
  addEventListener("pointerdown", function () { held = true; }, true);
  ["pointerup", "pointercancel"].forEach(function (type) {
    addEventListener(type, function () {
      held = false;
      if (cat.hidden && panel.hidden) { clearTimeout(timer); timer = setTimeout(offer, REST); }
    }, true);
  });
  cat.addEventListener("pointerdown", function (e) { e.preventDefault(); }); // the selection stays
  cat.addEventListener("click", open);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden && !sample) clear(); });
  // A finger selects words, and slowly: here a tap takes the sentence.
  text.addEventListener("click", function (e) {
    if (touch.matches && e.target.parentNode === text) getSelection().selectAllChildren(e.target);
  });
  function hint() { $("demo-hint").textContent = I18N.t(touch.matches ? "demoHintTouch" : "demoHint"); }
  document.addEventListener("pitchlab-lang", hint);
  document.addEventListener("DOMContentLoaded", hint);

  /* ---------- on a phone: the store's link, for the computer ---------- */
  var later = $("get-later"), copied = 0;
  function laterLabel() { later.textContent = I18N.t(copied ? "extCopied" : navigator.share ? "extSend" : "extCopy"); }
  document.addEventListener("pitchlab-lang", laterLabel);
  document.addEventListener("DOMContentLoaded", laterLabel);
  later.addEventListener("click", async function () {
    var url = later.dataset.url;
    if (navigator.share) {
      try { return await navigator.share({ title: document.title, url: url }); }
      catch (e) { if (e.name === "AbortError") return; } // closed without sending
    }
    try { await navigator.clipboard.writeText(url); }
    catch (e) { prompt(I18N.t("extCopy"), url); return; } // browsers inside other apps
    clearTimeout(copied);
    copied = setTimeout(function () { copied = 0; laterLabel(); }, 2000);
    laterLabel();
  });

  /* ---------- the way here ---------- */
  var tour = 0;
  async function visit() {
    var mine = ++tour, first = text.firstElementChild.firstChild;
    clear();
    getSelection().removeAllRanges();
    $("extension").scrollIntoView({ block: "center", behavior: still.matches ? "auto" : "smooth" });
    for (var last = null, same = 0; same < 4 && mine === tour;) { // until the page has come to rest
      await wait(40);
      same = scrollY === last ? same + 1 : 0;
      last = scrollY;
    }
    await wait(still.matches ? 0 : 200);
    // As a hand would: from the first character to the last.
    for (var n = 1; n <= first.length && mine === tour; n++) {
      getSelection().setBaseAndExtent(first, 0, first, n);
      if (!still.matches) await wait(38);
    }
    await wait(REST + 60);
    if (mine === tour && !cat.hidden) cat.focus({ preventScroll: true });
  }
  // Whoever takes over, by hand or wheel, is not interrupted.
  ["pointerdown", "wheel", "touchstart", "keydown"].forEach(function (type) {
    addEventListener(type, function () { tour++; }, { capture: true, passive: true });
  });
  $("to-extension").addEventListener("click", function (e) { e.preventDefault(); visit(); });
  $("paste-tip-go").addEventListener("click", visit);

  try {
    if (!localStorage.getItem("pitchlab-met")) $("to-extension").classList.add("first");
    localStorage.setItem("pitchlab-met", "1");
  } catch (e) { /* no storage: it stands still */ }

  // A pasted sentence most likely comes from a page where the extension would have done. Said once.
  $("input").addEventListener("paste", function (e) {
    var pasted = e.clipboardData ? e.clipboardData.getData("text") : "";
    if (!/[ぁ-ゖァ-ヺ]/.test(pasted) || !$("paste-tip").hidden) return;
    $("paste-tip").hidden = false;
    fade($("paste-tip"), 240);
  });
})();
