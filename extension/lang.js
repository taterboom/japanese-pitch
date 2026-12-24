"use strict";
/*
 * The interface language, set on the settings page and followed by every panel, open ones too.
 * It is in the extension's own storage: a panel is a frame on someone else's page, and what a
 * frame puts in localStorage may be kept apart for each site.
 */
(function () {
  function use(lang) { if (lang && lang !== window.I18N.lang) window.I18N.setLang(lang); }
  chrome.storage.local.get("lang").then(function (kept) { use(kept.lang); });
  chrome.storage.onChanged.addListener(function (changes) { if (changes.lang) use(changes.lang.newValue); });
  var pick = document.getElementById("lang");
  if (pick) pick.addEventListener("change", function () { chrome.storage.local.set({ lang: pick.value }); });
})();
