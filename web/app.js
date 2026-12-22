"use strict";
/*
 * 44san 音調ラボ — web page.
 * Engine + models are loaded at runtime from https://google.github.io/mecari/
 * (Apache License 2.0; CORS is open there). Analysis runs fully client-side.
 * Depends on: i18n.js (window.I18N), mecari_wasm_wrapper.js (loadMecariWasm),
 * shared/pitch.js (computePhrases).
 *
 * API surface used (verified against the official demo bundle + Node runs):
 *   loadMecariWasm() -> Module
 *   new Module.MecariWebDemoEngine()
 *   engine.loadPronAlignerBytesPtr(ptr, len)
 *   new Module.StreamingXzDecompressor(); dec.feedChunkPtr(ptr, len)
 *   engine.loadModelFromDecompressor(modelId, dec)
 *   engine.hasModel(id) / engine.hasPronAligner()
 *   engine.analyze(modelId, text) -> {ok, value:{tokens, ...}} | {ok:false, status:{message}}
 *   token: {surface, leadingWhitespace, isSemiotic, pronParts:[{pronunciation, phraseStart, accentType, ...}]}
 *   engine.alignPronunciation(surface, pron, options) -> spans {text, pronunciation, isTrivial}
 *   Module.MecariWebDemoEngine.splitIntoMorasForRuby / isSpecialPronunciation (statics)
 *   Module.AllocBuffer / FreeBuffer / HEAPU8
 */

var MECARI_BASE = "https://google.github.io/mecari/";
var MODELS = {
  readings: { id: "mecari_readings_pitch", file: "mecari_readings_pitch.bin.xz", labelKey: "modelReadings" },
  prons: { id: "mecari_prons_pitch", file: "mecari_prons_pitch.bin.xz", labelKey: "modelProns" },
};
var ALIGNER_FILE = "mecari_pron_aligner.bin";
var CACHE_NAME = "44san-mecari-v1"; // keep: changing it re-downloads ~31MB for every returning visitor

(function () {
  var els = {
    input: document.getElementById("input"),
    status: document.getElementById("status"),
    bar: document.getElementById("bar"),
    barFill: document.getElementById("bar-fill"),
    error: document.getElementById("error"),
    output: document.getElementById("output"),
    modeReadings: document.getElementById("mode-readings"),
    modeProns: document.getElementById("mode-prons"),
    speak: document.getElementById("speak"),
  };
  var mode = "readings";
  var Module = null;
  var engine = null;
  var loading = {}; // mode -> Promise
  var ready = false;
  function t(key) { return window.I18N ? window.I18N.t(key) : key; }
  document.addEventListener("pitchlab-lang", function () {
    if (ready) setStatus(t("ready") + " · " + t(MODELS[mode].labelKey) + " (" + t("localRun") + ")");
  });

  function setStatus(text) { els.status.textContent = text; }
  function setProgress(frac) {
    if (frac === null) { els.bar.classList.remove("on"); return; }
    els.bar.classList.add("on");
    els.barFill.style.width = Math.round(frac * 100) + "%";
  }
  function setError(text) {
    els.error.textContent = text || "";
    els.error.style.display = text ? "block" : "none";
  }
  function mb(n) { return (n / (1024 * 1024)).toFixed(1) + " MB"; }

  function withBuffer(bytes, fn) {
    var ptr = Module.AllocBuffer(bytes.byteLength);
    if (!ptr) throw new Error(t("outOfMemory") + " (" + bytes.byteLength + " bytes)");
    try {
      Module.HEAPU8.set(bytes, ptr);
      return fn(ptr, bytes.byteLength);
    } finally {
      Module.FreeBuffer(ptr);
    }
  }
  function check(result, what) {
    try {
      if (!result.ok) throw new Error(what + "：" + result.message);
    } finally {
      result.delete();
    }
  }

  // Cache-first fetch with progress. Falls back to plain fetch when the
  // Cache API is unavailable (e.g. file://) or quota is exceeded.
  function fetchBytes(url, label, onChunk) {
    function stream(response, fromCache) {
      var total = Number(response.headers.get("Content-Length")) || 0;
      if (!response.body || !response.body.getReader) {
        return response.arrayBuffer().then(function (buf) {
          onChunk(new Uint8Array(buf));
        });
      }
      var reader = response.body.getReader();
      var got = 0;
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return;
          if (r.value && r.value.byteLength) {
            got += r.value.byteLength;
            onChunk(r.value);
            if (total > 0) {
              setStatus(t(fromCache ? "fromCache" : "downloading") + " " + label + "… " +
                mb(got) + " / " + mb(total));
              setProgress(got / total);
            } else {
              setStatus(t(fromCache ? "fromCache" : "downloading") + " " + label + "… " + mb(got));
            }
          }
          return pump();
        });
      }
      return pump();
    }
    function plain() {
      return fetch(url).then(function (res) {
        if (!res.ok) { var de = new Error(label + " " + t("downloadFailed") + " (HTTP " + res.status + ")"); de.isDownloadError = true; throw de; }
        return stream(res, false);
      });
    }
    if (!("caches" in window)) return plain();
    return caches.open(CACHE_NAME).then(function (cache) {
      return cache.match(url).then(function (hit) {
        if (hit) return stream(hit, true);
        return fetch(url).then(function (res) {
          if (!res.ok) { var de = new Error(label + " " + t("downloadFailed") + " (HTTP " + res.status + ")"); de.isDownloadError = true; throw de; }
          var clone = res.clone();
          return stream(res, false).then(function () {
            return cache.put(url, clone).catch(function () { /* quota: ignore */ });
          });
        });
      });
    }).catch(function (e) {
      if (e && e.isDownloadError) throw e;
      return plain();
    });
  }

  function ensureAligner() {
    if (engine.hasPronAligner()) return Promise.resolve();
    var chunks = [];
    var total = 0;
    return fetchBytes(MECARI_BASE + "models/" + ALIGNER_FILE, t("modelAligner"), function (c) {
      chunks.push(c); total += c.byteLength;
    }).then(function () {
      var bytes = new Uint8Array(total);
      var off = 0;
      chunks.forEach(function (c) { bytes.set(c, off); off += c.byteLength; });
      withBuffer(bytes, function (ptr, len) {
        check(engine.loadPronAlignerBytesPtr(ptr, len), t("loadAlignerFailed"));
      });
    });
  }

  function ensureModel(m) {
    var spec = MODELS[m];
    if (engine.hasModel(spec.id)) return Promise.resolve();
    if (loading[m]) return loading[m];
    var dec = new Module.StreamingXzDecompressor();
    loading[m] = fetchBytes(MECARI_BASE + "models/" + spec.file, t(spec.labelKey), function (chunk) {
      withBuffer(chunk, function (ptr, len) {
        check(dec.feedChunkPtr(ptr, len), t(spec.labelKey) + " " + t("decompressFailed"));
      });
    }).then(function () {
      setStatus(t("initializing") + " " + t(spec.labelKey) + "…");
      setProgress(1);
      check(engine.loadModelFromDecompressor(spec.id, dec), t(spec.labelKey) + " " + t("initFailed"));
    }).then(function () {
      dec.delete();
      delete loading[m];
    }, function (e) {
      dec.delete();
      delete loading[m];
      throw e;
    });
    return loading[m];
  }

  function splitMoras(s) {
    var v = Module.MecariWebDemoEngine.splitIntoMorasForRuby(s);
    var a = [];
    for (var i = 0; i < v.size(); i++) a.push(v.get(i));
    v.delete();
    return a;
  }
  function isSpecial(s) {
    return !!Module.MecariWebDemoEngine.isSpecialPronunciation(s);
  }

  function analyzeLine(text) {
    var res = engine.analyze(MODELS[mode].id, text);
    if (!res.ok) {
      var msg = res.status.message;
      res.delete();
      throw new Error(t("analyzeFailed") + ": " + msg);
    }
    var v = res.value;
    var tokens = [];
    var toks = v.tokens;
    for (var i = 0; i < toks.size(); i++) {
      var t = toks.get(i);
      var parts = [];
      for (var j = 0; j < t.pronParts.size(); j++) {
        var p = t.pronParts.get(j);
        parts.push({
          pron: p.pronunciation,
          phraseStart: !!p.phraseStart,
          accentType: p.accentType,
        });
        if (p.delete) p.delete();
      }
      tokens.push({
        surface: t.surface,
        leadingWhitespace: t.leadingWhitespace,
        isSemiotic: !!t.isSemiotic,
        parts: parts,
      });
      t.pronParts.delete();
      t.delete();
    }
    toks.delete();
    v.delete();
    res.delete();
    return tokens;
  }

  function alignSpans(surface, pron, isSemiotic) {
    var opts = {
      mode: mode === "prons" ? Module.PronCompareMode.FUZZY : Module.PronCompareMode.STRICT,
      vowelEqChoonpu: false, haEqWa: false, heEqE: false, woEqO: false,
      fineGrained: true, mergeTrivialSpans: false, isSemiotic: !!isSemiotic,
    };
    var r = engine.alignPronunciation(surface, pron, opts);
    if (!r.ok) { r.delete(); return null; }
    var vec = r.value;
    var spans = [];
    for (var i = 0; i < vec.size(); i++) {
      var sp = vec.get(i);
      spans.push({ text: sp.text, pron: sp.pronunciation, trivial: !!sp.isTrivial });
    }
    vec.delete();
    r.delete();
    return spans.length ? spans : null;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function rubyUnit(base, reading) {
    var unit = el("span", "ruby-unit");
    unit.appendChild(el("span", "rt", reading || ""));
    unit.appendChild(el("span", "base", base));
    return unit;
  }

  function renderLine(tokens, container) {
    // Ruby line: flex units so readings center over their base and
    // every segment shares one baseline, annotated or not.
    var rubyLine = el("div", "ruby-line");
    rubyLine.lang = "ja";
    tokens.forEach(function (tok) {
      if (tok.leadingWhitespace) rubyLine.appendChild(rubyUnit("　", ""));
      var pron = tok.parts.map(function (p) { return p.pron; }).join("");
      if (isSpecial(pron) || pron === tok.surface) {
        rubyLine.appendChild(rubyUnit(tok.surface, ""));
        return;
      }
      var spans = alignSpans(tok.surface, pron, tok.isSemiotic);
      if (!spans) {
        rubyLine.appendChild(rubyUnit(tok.surface, pron));
        return;
      }
      spans.forEach(function (sp) {
        if (sp.trivial || !sp.pron || sp.pron === sp.text) {
          rubyLine.appendChild(rubyUnit(sp.text, ""));
        } else {
          rubyLine.appendChild(rubyUnit(sp.text, sp.pron));
        }
      });
    });
    container.appendChild(rubyLine);

    // Pitch line
    var pitchLine = el("div", "pitch-line");
    pitchLine.lang = "ja";
    computePhrases(tokens, splitMoras, isSpecial).forEach(function (ph) {
      if (ph.punct !== undefined) {
        if (/^\s+$/.test(ph.punct)) {
          pitchLine.appendChild(el("span", "punct", "　"));
        } else {
          pitchLine.appendChild(el("span", "punct", ph.punct));
        }
        return;
      }
      var phraseEl = el("span", "phrase");
      ph.moras.forEach(function (mora, i) {
        var cell = el("span", "mora");
        var zone = el("span", "dot-zone");
        zone.appendChild(el("span", "dot " + (ph.pitch[i] === "H" ? "high" : "low")));
        cell.appendChild(zone);
        cell.appendChild(el("span", "kana", mora));
        phraseEl.appendChild(cell);
        if (i === ph.downstepAt) phraseEl.appendChild(el("span", "downstep", "↓"));
      });
      pitchLine.appendChild(phraseEl);
    });
    container.appendChild(pitchLine);
  }

  function render() {
    if (!ready) return;
    var text = els.input.value;
    els.output.replaceChildren();
    if (!text.trim()) {
      els.output.appendChild(el("p", "empty", t("emptyInput")));
      return;
    }
    try {
      text.split("\n").forEach(function (line) {
        if (!line.trim()) return;
        renderLine(analyzeLine(line), els.output);
      });
      setError("");
    } catch (e) {
      setError(e.message || String(e));
    }
  }

  /* ---------- the sentence lives in ?q=, so the address bar is the share link ---------- */
  function shareUrl() {
    var u = new URL(location.href);
    var q = els.input.value.trim();
    if (q) u.searchParams.set("q", q); else u.searchParams.delete("q");
    u.hash = "";
    return u.toString();
  }
  function syncUrl() {
    try { history.replaceState(null, "", shareUrl()); } catch (e) { /* file:// etc. */ }
  }
  var initialQ = new URLSearchParams(location.search).get("q");
  if (initialQ && initialQ.trim()) els.input.value = initialQ;

  /* ---------- read aloud (browser speechSynthesis) ---------- */
  var synth = window.speechSynthesis;
  var RATE = 0.95;
  var speaking = false;
  var utter = null;
  function speakButton() {
    els.speak.classList.toggle("on", speaking);
    els.speak.setAttribute("aria-pressed", speaking ? "true" : "false");
    els.speak.querySelector(".ico").textContent = speaking ? "■" : "🔊";
    els.speak.querySelector("[data-i18n]").textContent = t(speaking ? "stop" : "speak");
  }
  // Natural voices first (Apple, Chrome, Edge/Windows). macOS also lists
  // robotic Eloquence voices (Eddy, Grandpa, Rocko…) before Kyoko: skip them.
  var GOOD_VOICE = /Kyoko|O-ren|Otoya|Hattori|Google|Nanami|Keita|Ayumi|Haruka|Ichiro|Sayaka|Aoi|Daichi|Mayu|Naoki|Shiori/i;
  var ROBOTIC_VOICE = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/;
  function japaneseVoice() {
    var vs = synth.getVoices().filter(function (v) { return /^ja([-_]|$)/i.test(v.lang); });
    var pick = function (f) { return vs.filter(f)[0]; };
    return pick(function (v) { return GOOD_VOICE.test(v.name) && v.localService; }) ||
      pick(function (v) { return GOOD_VOICE.test(v.name); }) ||
      pick(function (v) { return v.default; }) ||
      pick(function (v) { return !ROBOTIC_VOICE.test(v.name); }) ||
      vs[0] || null;
  }
  function stopSpeaking() {
    utter = null;
    speaking = false;
    synth.cancel();
    speakButton();
  }
  function speak() {
    if (speaking) { stopSpeaking(); return; }
    var text = els.input.value.trim();
    synth.cancel();
    if (!text) return;
    var u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    u.rate = RATE;
    var v = japaneseVoice();
    if (v) u.voice = v;
    // cancel() fires end/error on the previous utterance asynchronously:
    // only the current one may reset the buttons.
    u.onend = u.onerror = function () {
      if (utter !== u) return;
      utter = null; speaking = false; speakButton();
    };
    utter = u;
    speaking = true;
    speakButton();
    synth.speak(u);
  }
  if (synth && window.SpeechSynthesisUtterance) {
    els.speak.addEventListener("click", speak);
    synth.getVoices(); // kick off async voice loading (Chrome)
    window.addEventListener("pagehide", function () { synth.cancel(); });
  } else {
    els.speak.hidden = true;
  }
  document.addEventListener("pitchlab-lang", function () {
    if (synth) speakButton();
  });

  var debounce = null;
  els.input.addEventListener("input", function () {
    clearTimeout(debounce);
    debounce = setTimeout(function () { render(); syncUrl(); }, 250);
  });
  document.querySelectorAll("[data-preset]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      els.input.value = btn.getAttribute("data-preset");
      if (speaking) stopSpeaking();
      render();
      syncUrl();
      els.input.focus();
    });
  });

  function setMode(m) {
    if (m === mode && ready) return;
    mode = m;
    els.modeReadings.classList.toggle("active", m === "readings");
    els.modeProns.classList.toggle("active", m === "prons");
    if (!engine) return;
    els.modeReadings.disabled = true;
    els.modeProns.disabled = true;
    ensureModel(m).then(function () {
      setProgress(null);
      setStatus(t("ready") + " · " + t(MODELS[m].labelKey) + " (" + t("localRun") + ")");
      render();
    }).catch(function (e) {
      setProgress(null);
      setError(e.message || String(e));
    }).then(function () {
      els.modeReadings.disabled = false;
      els.modeProns.disabled = false;
    });
  }
  els.modeReadings.addEventListener("click", function () { setMode("readings"); });
  els.modeProns.addEventListener("click", function () { setMode("prons"); });

  // Boot: WASM runtime -> aligner -> readings model -> first render.
  setStatus(t("loadingEngine"));
  loadMecariWasm().then(function (mod) {
    Module = mod;
    engine = new Module.MecariWebDemoEngine();
    return ensureAligner();
  }).then(function () {
    return ensureModel("readings");
  }).then(function () {
    ready = true;
    setProgress(null);
    setStatus(t("ready") + " · " + t(MODELS[mode].labelKey) + " (" + t("localRun") + ")");
    render();
  }).catch(function (e) {
    setProgress(null);
    setStatus(t("loadFailed"));
    setError((e.message || String(e)) + " " + t("networkHint"));
  });
})();
