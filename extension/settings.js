"use strict";
/* The settings page: how to open the panel, and the switches. */
(function () {
  // The switches are on unless turned off. icon.js, on every page, background.js, which writes
  // the history, and panel.js, for the voice that reads aloud, go by what is kept here.
  ["icon", "keep", "voice"].forEach(function (name) {
    var toggle = document.getElementById(name);
    function set(value) { toggle.setAttribute("aria-checked", value === false ? "false" : "true"); }
    toggle.addEventListener("click", function () {
      var now = {};
      now[name] = toggle.getAttribute("aria-checked") !== "true";
      chrome.storage.local.set(now);
    });
    chrome.storage.local.get(name).then(function (kept) { set(kept[name]); });
    chrome.storage.onChanged.addListener(function (changes) { if (changes[name]) set(changes[name].newValue); });
  });

  var key = "";
  function howTo() {
    document.getElementById("how-to").textContent = window.I18N.t(key ? "howToKey" : "howTo").replace("{key}", key);
  }
  document.addEventListener("pitchlab-lang", howTo);
  document.addEventListener("DOMContentLoaded", howTo);
  chrome.commands.getAll().then(function (all) {
    key = (all.find(function (c) { return c.name === "_execute_action"; }) || {}).shortcut || "";
    howTo();
  });
})();
