"use strict";
/*
 * What the panel adds to app.js: the text comes in messages, the workers are behind ports to the
 * offscreen document, the overlay follows the panel's height, the voice is the one chosen in the
 * settings, and a selection that was cut short says so. config.js, written by the build, has set window.PITCHLAB.
 */
(function () {
  var framed = window !== window.top;
  var tab = chrome.tabs.getCurrent();
  // To the overlay on the page this panel is on.
  function tell(message) {
    return tab.then(function (t) { return chrome.tabs.sendMessage(t.id, message, { frameId: 0 }); }).catch(function () {});
  }

  // Which voice reads aloud: the extension's own, unless the settings page says the device's.
  function useVoice(on) { window.PITCHLAB.voice.off = on === false; }
  chrome.storage.local.get("voice").then(function (kept) { useVoice(kept.voice); });
  chrome.storage.onChanged.addListener(function (changes) { if (changes.voice) useVoice(changes.voice.newValue); });

  // The first text is asked for; later ones (another selection, the panel still open) are sent.
  window.PITCHLAB.onText = function (show) {
    function take(given) {
      var text = given ? given.text : "";
      document.body.classList.toggle("asks", !text); // nothing was selected: show the field
      document.getElementById("cut").hidden = !(given && given.cut);
      window.scrollTo(0, 0);
      show(text);
      if (!text) complete();
      window.focus(); // the keyboard goes where the reader looks
      if (!text) document.getElementById("input").focus();
    }
    chrome.runtime.onMessage.addListener(function (message, sender) {
      if (message.show && sender.tab) tab.then(function (t) { if (t.id === sender.tab.id) take(message.show); });
    });
    var ask = { need: "text" };
    return (framed ? tell(ask) : chrome.runtime.sendMessage(ask).catch(function () {})).then(take);
  };

  // Looks like a Worker to shared/rpc.js. Calls made before the port is there wait for it; after
  // the port is lost, the next call opens a new one. A port that is lost before it said anything
  // met an offscreen document on its way out (it closes when idle): the calls go to the next one.
  window.PITCHLAB.connect = function (url) {
    var port = null, opening = false, waiting = [], over = false, unheard = null, tries = 0;
    var link = {
      onmessage: null, onerror: null,
      postMessage: function (message) {
        if (port) { if (unheard) unheard.push(message); port.postMessage(message); return; }
        waiting.push(message);
        if (!opening) open();
      },
      terminate: function () { over = true; if (port) port.disconnect(); }
    };
    function broken(message) {
      port = null;
      waiting = [];
      tries = 0;
      if (!over && link.onerror) link.onerror({ message: message });
    }
    function open() {
      opening = true;
      chrome.runtime.sendMessage({ need: "offscreen" }).then(function (answer) {
        if (answer.error) throw new Error(answer.error);
        if (over) return;
        port = chrome.runtime.connect({ name: url });
        port.onMessage.addListener(function (data) { unheard = null; tries = 0; link.onmessage({ data: data }); });
        port.onDisconnect.addListener(function () {
          if (!unheard || over || ++tries > 2) { broken("the engine was restarted"); return; }
          port = null;
          waiting = unheard;
          open();
        });
        unheard = waiting;
        waiting = [];
        unheard.forEach(function (message) { port.postMessage(message); });
      }).catch(function (e) { broken(e.message); }).then(function () { opening = false; });
    }
    return link;
  };

  // Out of sight until there is something to see: the sentence with its words (they come right
  // after it), or what went wrong.
  var panel = document.getElementById("panel"), soon = null;
  function report() {
    if (framed) tell({ height: Math.ceil(panel.getBoundingClientRect().height), complete: !document.body.classList.contains("waiting") });
  }
  function complete() {
    drawn.disconnect();
    clearTimeout(soon);
    document.body.classList.remove("waiting");
    report();
  }
  var drawn = new MutationObserver(function () {
    if (panel.querySelector("#terms > *") || document.getElementById("error").textContent) complete();
    else if (!soon && panel.querySelector(".phrase, .empty")) soon = setTimeout(complete, 300);
  });
  drawn.observe(panel, { childList: true, subtree: true });

  function close() { if (framed) tell({ close: true }); else window.close(); }
  document.body.classList.toggle("framed", framed);
  document.body.classList.toggle("embedded", framed && location.ancestorOrigins[0] === location.origin);
  document.getElementById("panel-close").addEventListener("click", close);
  document.getElementById("settings").addEventListener("click", function () { chrome.runtime.openOptionsPage(); });
  document.getElementById("history").addEventListener("click", function () { chrome.runtime.sendMessage({ history: true }); });

  // Typed text goes into the history when the typing rests. What goes on from there takes its
  // place; something else, or a field that was emptied, starts anew.
  var input = document.getElementById("input"), typed = "", rest = null;
  function sameDraft(a, b) {
    var short = Math.min(a.length, b.length), head = 0, tail = 0;
    while (head < short && a[head] === b[head]) head++;
    while (tail < short - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    return (head + tail) * 2 >= short;
  }
  function keep() {
    clearTimeout(rest);
    rest = null;
    var text = input.value.trim();
    if (!text || text === typed) return;
    chrome.runtime.sendMessage({ typed: text, instead: typed && sameDraft(typed, text) ? typed : "" }).catch(function () {});
    typed = text;
  }
  input.addEventListener("input", function (e) {
    clearTimeout(rest);
    if (!input.value.trim()) typed = "";
    else if (!e.isComposing) rest = setTimeout(keep, 1200);
  });
  input.addEventListener("compositionend", function () { clearTimeout(rest); rest = setTimeout(keep, 1200); });
  window.addEventListener("pagehide", function () { if (rest) keep(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  new ResizeObserver(report).observe(panel);
})();
