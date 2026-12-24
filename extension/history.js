"use strict";
/*
 * The history page: what was selected or typed, newest first. Nothing but the text is kept, and
 * background.js is the only one that writes it. To the panel beside the list this page is what
 * overlay.js is on other pages: it holds the text and follows the height.
 */
(function () {
  function $(id) { return document.getElementById(id); }
  var frame = $("panel"), texts = [], chosen = null;

  function choose(text) {
    var first = chosen === null;
    chosen = text;
    mark();
    if (first) frame.src = "panel.html"; // it asks for the text
    else chrome.runtime.sendMessage({ show: { text: text } }).catch(function () {});
  }
  function mark() {
    Array.from($("list").children).forEach(function (row, i) {
      row.firstChild.setAttribute("aria-current", texts[i] === chosen ? "true" : "false");
    });
  }
  function row(text) {
    var li = document.createElement("li"), open = document.createElement("button"), remove = document.createElement("button");
    open.type = remove.type = "button";
    open.className = "text";
    open.lang = "ja";
    open.appendChild(document.createElement("span")).textContent = text;
    open.addEventListener("click", function () { choose(text); });
    remove.className = "remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", window.I18N.t("remove"));
    remove.title = window.I18N.t("remove");
    remove.addEventListener("click", function () { chrome.runtime.sendMessage({ forget: text }); });
    li.append(open, remove);
    return li;
  }
  function draw(kept) {
    texts = kept || [];
    $("page").classList.toggle("empty", !texts.length);
    $("list").replaceChildren.apply($("list"), texts.map(row));
    if (!texts.length) chosen = null;
    if (texts.length && chosen === null) choose(texts[0]);
    else mark();
  }
  function read() { chrome.storage.local.get("history").then(function (kept) { draw(kept.history); }); }

  // One sentence a line, for a chat with an AI, a note or a spreadsheet.
  function plain() { return texts.map(function (text) { return text.replace(/\s*\n\s*/g, " "); }).join("\n") + "\n"; }
  var back = null;
  $("copy").addEventListener("click", function () {
    navigator.clipboard.writeText(plain()).then(function () {
      var label = $("copy").firstElementChild;
      label.textContent = window.I18N.t("copied");
      clearTimeout(back);
      back = setTimeout(function () { label.textContent = window.I18N.t("copyAll"); }, 1600);
    });
  });
  $("save").addEventListener("click", function () {
    var link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([plain()], { type: "text/plain;charset=utf-8" }));
    link.download = "pitch-lab-history.txt";
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  });
  $("clear").addEventListener("click", function () {
    if (confirm(window.I18N.t("clearAsk"))) chrome.runtime.sendMessage({ forget: true });
  });

  chrome.runtime.onMessage.addListener(function (message, sender, reply) {
    if (message.need === "text" && sender.url && sender.url.indexOf("panel.html") > 0) reply({ text: chosen });
    else if (message.height) {
      frame.style.height = message.height + 2 + "px";
      if (message.complete) setTimeout(function () { frame.classList.add("shown"); }, 50);
    }
  });
  chrome.storage.onChanged.addListener(function (changes) { if (changes.history) draw(changes.history.newValue); });
  document.addEventListener("pitchlab-lang", read);
  read();
})();
