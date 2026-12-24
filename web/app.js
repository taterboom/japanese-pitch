"use strict";
/*
 * 44san 音調ラボ — web page.
 * Engine + models: Mecari (Apache License 2.0), a pinned copy served with the page.
 * Analysis runs fully client-side.
 *
 * Depends on: i18n.js (window.I18N), labels.js (window.LABELS),
 * mecari_wasm_wrapper.js (loadMecariWasm), shared/engine.js (createMecari),
 * shared/pitch.js (computePhrases).
 *
 * Reading and pitch are the page. The dictionary is an optional layer on top:
 * it is downloaded only when asked for, runs in a worker (dict-worker.js), and
 * may only highlight what the model already drew. If it fails, nothing else does.
 */

// Set by scripts/build.mjs: {base, aligner, models: {mode: {file, parts, bytes}}}.
var ENGINE = window.PITCHLAB_ENGINE;
var MODEL_LABEL = { readings: "modelReadings", prons: "modelProns" };
var CACHE_NAME = "44san-mecari-v1"; // keep: changing it re-downloads ~31MB for every returning visitor
// Until 2026-12-24 the page loaded the models from here, and visitors' caches hold them under this address.
var FORMER_MODELS = "https://google.github.io/mecari/models/";
// Set by scripts/build.mjs: {worker, lexicon, lexiconBytes}. Absent when the
// dictionary pack was not built, and then the page is readings and pitch only.
var ASSETS = window.PITCHLAB_ASSETS || null;
var DICT_PREF = "pitchlab-dict"; // "1" once the visitor has loaded the dictionary

(function () {
  function $(id) { return document.getElementById(id); }
  var els = {
    input: $("input"), status: $("status"), bar: $("bar"), barFill: $("bar-fill"),
    error: $("error"), output: $("output"),
    modeReadings: $("mode-readings"), modeProns: $("mode-prons"), speak: $("speak"),
    words: $("words"), dictOffer: $("dict-offer"), dictShow: $("dict-show"), dictSize: $("dict-size"),
    dictStatus: $("dict-status"), dictBar: $("dict-bar"), dictBarFill: $("dict-bar-fill"),
    terms: $("terms"), inspector: $("inspector"), entry: $("entry"),
    close: $("inspector-close"), lexiconLink: $("lexicon-link"),
  };
  var mode = "readings";
  var mecari = null;
  var loading = {}; // mode -> Promise
  var ready = false;
  // One per non-empty input line: {text, readings, prons, ranges, words, pending}
  var lines = [];
  var selected = null;    // the word shown in the inspector
  var variant = 0;        // which of its dictionary matches
  var userPicked = false; // a tap highlights; the automatic first word does not
  var seq = 0;            // bumps with every new text, to drop stale worker replies
  var dict = { state: ASSETS ? "off" : "none", worker: null, progress: null, opening: false, text: "" };

  function t(key) { return window.I18N ? window.I18N.t(key) : key; }
  function zh() { return !!window.I18N && window.I18N.lang === "zh"; }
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
  function readyStatus() {
    setStatus(t("ready") + " · " + t(MODEL_LABEL[mode]) + " (" + t("localRun") + ")");
  }

  // Cache first, with progress. A file may be served in parts, handed on in order. Without the
  // Cache API (private mode, file://) or with a full quota it is simply downloaded each time.
  async function fetchBytes(file, label, onChunk) {
    var got = 0;
    async function read(response, fromCache) {
      var reader = response.body.getReader();
      for (;;) {
        var step = await reader.read();
        if (step.done) return;
        got += step.value.byteLength;
        onChunk(step.value);
        setStatus(t(fromCache ? "fromCache" : "downloading") + " " + label + "… " +
          mb(got) + (file.bytes ? " / " + mb(file.bytes) : ""));
        if (file.bytes) setProgress(got / file.bytes);
      }
    }
    var cache = null;
    try { cache = await caches.open(CACHE_NAME); } catch (e) { /* no Cache API */ }
    function cached(url) { return cache ? cache.match(url).catch(function () {}) : undefined; }

    // The same model, kept from when it came from the demo site: no need to download it again.
    var former = file.former && await cached(file.former);
    if (former && Number(former.headers.get("Content-Length")) === file.bytes) return read(former, true);

    for (var url of file.urls) {
      var hit = await cached(url);
      if (hit) { await read(hit, true); continue; }
      var res = await fetch(url);
      if (!res.ok) throw new Error(label + " " + t("downloadFailed") + " (HTTP " + res.status + ")");
      var copy = cache && res.clone();
      await read(res, false);
      if (copy) await cache.put(url, copy).catch(function () { /* quota */ });
    }
    if (former) cache.delete(file.former).catch(function () {}); // an older model than this engine's
  }
  // Engine and models are upgraded together, under a new folder name: drop the earlier folders.
  async function dropOldModels() {
    try {
      var cache = await caches.open(CACHE_NAME);
      for (var key of await cache.keys()) {
        if (/\/mecari-[0-9a-f]+\//.test(key.url) && key.url.indexOf(ENGINE.base) < 0) await cache.delete(key);
      }
    } catch (e) { /* no Cache API */ }
  }

  function ensureAligner() {
    if (mecari.hasAligner()) return Promise.resolve();
    var chunks = [];
    var total = 0;
    return fetchBytes({ urls: [ENGINE.base + ENGINE.aligner] }, t("modelAligner"), function (c) {
      chunks.push(c); total += c.byteLength;
    }).then(function () {
      var bytes = new Uint8Array(total);
      var off = 0;
      chunks.forEach(function (c) { bytes.set(c, off); off += c.byteLength; });
      try { mecari.loadAligner(bytes); }
      catch (e) { throw new Error(t("loadAlignerFailed") + "：" + e.message); }
    });
  }

  function ensureModel(m) {
    var spec = ENGINE.models[m], label = t(MODEL_LABEL[m]);
    if (mecari.hasModel(m)) return Promise.resolve();
    if (loading[m]) return loading[m];
    var model = mecari.modelStream(m);
    var open = true;
    loading[m] = fetchBytes({
      urls: spec.parts.map(function (part) { return ENGINE.base + part; }),
      bytes: spec.bytes,
      former: FORMER_MODELS + spec.file
    }, label, function (chunk) {
      try { model.write(chunk); }
      catch (e) { throw new Error(label + " " + t("decompressFailed") + "：" + e.message); }
    }).then(function () {
      setStatus(t("initializing") + " " + label + "…");
      setProgress(1);
      open = false;
      try { model.end(); }
      catch (e) { throw new Error(label + " " + t("initFailed") + "：" + e.message); }
    }).then(function () {
      delete loading[m];
    }, function (e) {
      if (open) model.abort();
      delete loading[m];
      throw e;
    });
    return loading[m];
  }

  function tokensFor(line, m) {
    if (!line[m]) {
      try { line[m] = mecari.analyze(line.text, m); }
      catch (e) { throw new Error(t("analyzeFailed") + ": " + e.message); }
    }
    return line[m];
  }
  function pronOf(tok) { return tok.parts.map(function (p) { return p.pron; }).join(""); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function ja(tag, cls, text) {
    var n = el(tag, cls, text);
    n.lang = "ja";
    return n;
  }
  // Closing punctuation stays on the line of what it closes.
  var CLOSING = /^[、。，．,.!?！？…‥」』）)】］\]〉》”’:;：；]+$/;
  function attach(row, node, text) {
    var prev = row.lastElementChild;
    if (!prev || !CLOSING.test(text)) { row.appendChild(node); return; }
    if (!prev.classList.contains("join")) {
      var join = el("span", "join");
      row.replaceChild(join, prev);
      join.appendChild(prev);
      prev = join;
    }
    prev.appendChild(node);
  }
  function rubyUnit(base, reading) {
    var unit = el("span", "ruby-unit");
    unit.appendChild(el("span", "rt", reading || ""));
    unit.appendChild(el("span", "base", base));
    return unit;
  }

  /* ---------- the line through a phrase's dots ---------- */
  // It runs from dot to dot as the browser laid them out, so it is drawn when the phrase first
  // gets a size and again each time that size changes (a narrower window wraps the phrase, a
  // font arrives). The fall is the one segment a learner has to find, so it is marked as such.
  var SVG = "http://www.w3.org/2000/svg";
  var contours = new ResizeObserver(function (entries) {
    entries.forEach(function (entry) { drawContour(entry.target); });
  });
  function drawContour(phraseEl) {
    var old = phraseEl.querySelector("svg.contour");
    if (old) old.remove();
    var box = phraseEl.getBoundingClientRect();
    var svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", "contour");
    svg.setAttribute("aria-hidden", "true");
    var arrow = phraseEl.querySelector(".downstep");
    if (arrow) arrow.classList.remove("at-break");
    var prev = null;
    phraseEl.querySelectorAll(".dot").forEach(function (dot) {
      var r = dot.getBoundingClientRect();
      var at = {
        x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top,
        row: dot.closest(".mora").offsetTop, high: dot.classList.contains("high")
      };
      // No line from the end of one row to the start of the next. If the fall is there, no line
      // shows it, and the arrow does.
      if (prev && prev.row !== at.row) {
        if (arrow && prev.high && !at.high) arrow.classList.add("at-break");
      } else if (prev) {
        var dx = at.x - prev.x, dy = at.y - prev.y;
        var clear = (r.width / 2 + 2) / Math.sqrt(dx * dx + dy * dy); // stop 2 px short of each dot
        var seg = document.createElementNS(SVG, "line");
        seg.setAttribute("x1", prev.x + dx * clear);
        seg.setAttribute("y1", prev.y + dy * clear);
        seg.setAttribute("x2", at.x - dx * clear);
        seg.setAttribute("y2", at.y - dy * clear);
        if (dy > 1) seg.setAttribute("class", "fall");
        else if (dy < -1) seg.setAttribute("class", "rise");
        svg.appendChild(seg);
      }
      prev = at;
    });
    phraseEl.appendChild(svg);
  }

  /* ---------- reading + pitch: drawn from the active model only ---------- */
  // Each token keeps its character range in the line and the nodes drawn for it
  // (its ruby units and its morae), so a dictionary word can light them up.
  function paintLine(line) {
    var tokens = tokensFor(line, mode);
    var section = el("div", "line");
    var rubyLine = ja("div", "ruby-line");
    var pitchLine = ja("div", "pitch-line");
    var owners = []; // mora index -> token range
    var cursor = 0;
    line.ranges = tokens.map(function (tok) {
      var start = cursor;
      cursor += tok.surface.length;
      var pron = pronOf(tok);
      var special = mecari.isSpecial(pron);
      var node = el(special ? "span" : "button", "token");
      var range = { start: start, end: cursor, nodes: [node], pron: pron };
      if (tok.leadingWhitespace) rubyLine.appendChild(el("span", "space", "　"));
      if (!special) {
        node.type = "button";
        node.setAttribute("aria-label", tok.surface + " " + pron);
        node.addEventListener("click", function () { chooseAt(line, start, node); });
      }
      if (special || pron === tok.surface) {
        node.appendChild(rubyUnit(tok.surface, ""));
      } else if (!tok.spans) {
        node.appendChild(rubyUnit(tok.surface, pron));
      } else {
        tok.spans.forEach(function (sp) {
          node.appendChild(rubyUnit(sp.text, sp.trivial || !sp.pron || sp.pron === sp.text ? "" : sp.pron));
        });
      }
      attach(rubyLine, node, special ? tok.surface : "");
      tok.parts.forEach(function (part) {
        if (mecari.isSpecial(part.pron)) return;
        mecari.splitMoras(part.pron).forEach(function () { owners.push(range); });
      });
      return range;
    });

    var beat = 0;
    computePhrases(tokens, mecari.splitMoras, mecari.isSpecial).forEach(function (ph) {
      if (ph.punct !== undefined) {
        attach(pitchLine, el("span", "punct", /^\s+$/.test(ph.punct) ? "　" : ph.punct), ph.punct);
        return;
      }
      var phraseEl = el("span", "phrase");
      ph.moras.forEach(function (mora, i) {
        var cell = el("span", "mora");
        var zone = el("span", "dot-zone");
        var owner = owners[beat++];
        zone.appendChild(el("span", "dot " + (ph.pitch[i] === "H" ? "high" : "low")));
        cell.appendChild(zone);
        cell.appendChild(el("span", "kana", mora));
        if (owner) {
          owner.nodes.push(cell);
          cell.addEventListener("click", function () { chooseAt(line, owner.start, owner.nodes[0]); });
        }
        phraseEl.appendChild(cell);
        if (i === ph.downstepAt) phraseEl.appendChild(el("span", "downstep", "↓"));
      });
      contours.observe(phraseEl);
      pitchLine.appendChild(phraseEl);
    });
    section.appendChild(rubyLine);
    section.appendChild(pitchLine);
    return section;
  }

  function redraw() {
    contours.disconnect();
    els.output.replaceChildren();
    if (!lines.length) {
      els.output.appendChild(el("p", "empty", t("emptyInput")));
      return;
    }
    lines.forEach(function (line) { els.output.appendChild(paintLine(line)); });
    highlight();
  }

  // The box grows with the text, up to about half the screen.
  function fit() {
    els.input.style.height = "auto";
    els.input.style.height = Math.min(els.input.scrollHeight + 2, Math.round(window.innerHeight * 0.45)) + "px";
  }

  // New text: analyse, draw, then ask the dictionary (if it is loaded) for words.
  function render() {
    fit();
    if (!ready) return;
    seq++;
    selected = null;
    variant = 0;
    closeSheet();
    els.terms.replaceChildren();
    lines = els.input.value.split("\n").filter(function (s) { return s.trim(); })
      .map(function (text) { return { text: text }; });
    try {
      redraw();
      setError("");
    } catch (e) {
      els.output.replaceChildren();
      setError(e.message || String(e));
      return;
    }
    showEntry();
    query();
  }

  /* ---------- dictionary: optional, in a worker ---------- */
  function dictUI() {
    var s = dict.state;
    els.words.hidden = s === "none";
    els.dictOffer.hidden = s !== "off";
    els.dictSize.textContent = ASSETS ? t("dictSize").replace("{mb}", Math.round(ASSETS.lexiconBytes / 1e6)) : "";
    var text = "", frac = null;
    if (s === "loading") {
      var p = dict.progress;
      if (dict.opening) text = t("dictOpening");
      else if (!p) text = t("dictDownloading") + "…";
      else {
        var total = p.total || ASSETS.lexiconBytes;
        text = t(p.cached ? "fromCache" : "dictDownloading") + "… " + mb(p.got) + " / " + mb(total);
        frac = Math.min(1, p.got / total);
      }
    }
    dict.text = text;
    els.dictStatus.replaceChildren();
    els.dictStatus.hidden = s !== "loading" && s !== "failed";
    if (s === "loading") els.dictStatus.textContent = text;
    if (s === "failed") {
      els.dictStatus.appendChild(document.createTextNode(t("dictFailed")));
      var again = el("button", "", t("retry"));
      again.type = "button";
      again.addEventListener("click", startDict);
      els.dictStatus.appendChild(again);
    }
    els.dictBar.classList.toggle("on", frac !== null);
    if (frac !== null) els.dictBarFill.style.width = Math.round(frac * 100) + "%";
  }
  function failDict(reason) {
    console.error("dictionary:", reason);
    if (dict.worker) dict.worker.terminate();
    dict.worker = null;
    dict.state = "failed";
    dictUI();
    showEntry();
  }
  function startDict() {
    if (!ASSETS || dict.state === "loading" || dict.state === "ready") return;
    dict.state = "loading";
    dict.progress = null;
    dict.opening = false;
    dictUI();
    showEntry();
    try {
      var worker = new Worker(ASSETS.worker);
      dict.worker = worker;
      worker.onerror = function (e) { failDict(e.message || "worker error"); };
      worker.onmessage = function (ev) {
        var d = ev.data;
        if (d.progress) { dict.progress = d.progress; dictUI(); if (!selected) showEntry(); }
        else if (d.opening) { dict.opening = true; dictUI(); if (!selected) showEntry(); }
        else if (d.ready) {
          dict.state = "ready";
          try { localStorage.setItem(DICT_PREF, "1"); } catch (e) { /* private mode */ }
          dictUI();
          showEntry();
          query();
        }
        else if (d.error) { if (dict.state !== "ready") failDict(d.error); else console.error("dictionary:", d.error); }
        else if (d.seq === seq) loadWords(d.groups);
      };
      worker.postMessage({ load: ASSETS.lexicon });
    } catch (e) {
      failDict(e.message || String(e));
    }
  }

  // The dictionary always reads the furigana model, also while the page shows the
  // pronounced kana (せってー): dictionary forms are spelled, not pronounced.
  function query() {
    if (dict.state !== "ready" || !ready || !lines.length) return;
    try {
      dict.worker.postMessage({ seq: seq, lines: lines.map(function (line) {
        return tokensFor(line, "readings").map(function (tok) {
          return { surface: tok.surface, leadingWhitespace: tok.leadingWhitespace, parts: tok.parts };
        });
      }) });
    } catch (e) {
      console.error("dictionary:", e);
    }
  }

  function loadWords(groups) {
    els.terms.replaceChildren();
    var first = null, pending = null;
    lines.forEach(function (line, i) {
      var tokens = tokensFor(line, "readings");
      var offsets = [0];
      tokens.forEach(function (tok) { offsets.push(offsets[offsets.length - 1] + tok.surface.length); });
      line.words = [];
      if (i) els.terms.appendChild(el("span", "break"));
      groups[i].forEach(function (g) {
        var run = tokens.slice(g.start, g.end);
        var form = run.map(function (tok) { return tok.surface; }).join("");
        if (run.every(function (tok) { return mecari.isSpecial(pronOf(tok)); })) {
          els.terms.appendChild(el("span", "separator", form));
          return;
        }
        var button = el("button", "", form);
        button.type = "button";
        var word = { start: offsets[g.start], end: offsets[g.end], line: line, form: form,
          button: button, results: g.results, phrase: g.phrase };
        line.words.push(word);
        button.addEventListener("click", function () { choose(word, true); });
        els.terms.appendChild(button);
        if (!first || (!first.results.length && g.results.length)) first = word;
        if (line.pending != null && word.start <= line.pending && line.pending < word.end) pending = word;
      });
      delete line.pending;
    });
    if (pending) choose(pending, true);
    else if (first) choose(first, false);
  }

  /* ---------- picking a word ---------- */
  function narrow() { return window.matchMedia("(max-width: 999.98px)").matches; }
  function openSheet(anchor) {
    document.body.classList.add("sheet-open");
    if (!anchor || !narrow()) return;
    // Keep the tapped word above the sheet.
    var box = anchor.getBoundingClientRect();
    var floor = window.innerHeight - Math.min(window.innerHeight * 0.5, 460) - 28;
    if (box.bottom > floor || box.top < 70) {
      var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      anchor.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
    }
  }
  function closeSheet() {
    document.body.classList.remove("sheet-open");
    if (userPicked) { userPicked = false; highlight(); }
  }
  function chooseAt(line, pos, anchor) {
    if (dict.state === "none") return;
    if (line.words) {
      var word = line.words.filter(function (w) { return w.start <= pos && pos < w.end; })[0];
      if (word) choose(word, true, anchor);
      return;
    }
    // No words yet: remember the tap, and let the sheet offer or report the dictionary.
    lines.forEach(function (l) { delete l.pending; });
    line.pending = pos;
    showEntry();
    openSheet(anchor);
  }
  function highlight() {
    lines.forEach(function (line) {
      (line.ranges || []).forEach(function (range) {
        var on = userPicked && !!selected && line === selected.line &&
          range.start < selected.end && selected.start < range.end;
        range.nodes.forEach(function (node) { node.classList.toggle("selected", on); });
      });
      (line.words || []).forEach(function (word) {
        word.button.setAttribute("aria-pressed", word === selected && userPicked ? "true" : "false");
      });
    });
  }
  function choose(word, picked, anchor) {
    variant = 0;
    selected = word;
    userPicked = picked;
    highlight();
    showEntry();
    if (!picked) return;
    if (!anchor) {
      var hit = (word.line.ranges || []).filter(function (r) { return r.start < word.end && word.start < r.end; })[0];
      anchor = hit && hit.nodes[0];
    }
    openSheet(anchor);
  }

  /* ---------- the inspector ---------- */
  function posLabel(tag) {
    var short = tag.match(/^(v5|v1|vs)/);
    var pair = window.LABELS.POS[tag] || (short && window.LABELS.POS[short[0]]);
    return pair ? pair[zh() ? 0 : 1] : tag;
  }
  function pathLabel(step) {
    var pair = window.LABELS.PATH[step];
    return pair ? pair[zh() ? 0 : 1] : step;
  }
  // Chinese interface: Chinese first, English under it. Every other interface: English.
  function glossLines(sense) {
    var out = [];
    if (zh() && sense.zh.length) out.push({ text: sense.zh.join("；"), lang: "zh-CN" });
    if (sense.en.length) out.push({ text: sense.en.join(" · "), lang: "en" });
    return out;
  }
  function offerDict(box) {
    box.appendChild(el("p", "hint", t("dictHint")));
    var offer = el("div", "words-offer");
    var go = el("button", "act", t("dictShow"));
    go.type = "button";
    go.setAttribute("data-glass", "tinted");
    go.addEventListener("click", startDict);
    offer.appendChild(go);
    offer.appendChild(el("span", "note", els.dictSize.textContent));
    box.appendChild(offer);
  }

  function showEntry() {
    var box = els.entry;
    box.replaceChildren();
    if (!selected) {
      if (dict.state === "off") offerDict(box);
      else if (dict.state === "loading") box.appendChild(el("p", "hint", dict.text));
      else if (dict.state === "failed") box.appendChild(el("p", "hint", t("dictFailed")));
      else if (dict.state === "ready") box.appendChild(el("p", "hint", lines.length ? t("dictBusy") : t("dictHint")));
      return;
    }
    var word = selected;
    var match = word.results[variant];

    // The model's reading for this stretch, when its tokens end where the word does.
    var ranges = word.line.ranges.filter(function (r) { return r.start < word.end && r.end > word.start; });
    var aligned = ranges.length && ranges[0].start === word.start && ranges[ranges.length - 1].end === word.end;
    var predicted = aligned ? ranges.map(function (r) { return r.pron; }).join("") : "";
    var sameForm = !!match && word.form.normalize("NFKC") === match.headword.normalize("NFKC");
    if (!sameForm || match.path.length || (predicted && predicted !== match.reading)) {
      var caption = el("div", "caption");
      caption.appendChild(el("span", "", t("inText")));
      caption.appendChild(ja("strong", "", word.form));
      if (predicted && predicted !== word.form) caption.appendChild(ja("span", "", predicted));
      if (match && match.path.length) caption.appendChild(el("span", "", match.path.map(pathLabel).join(" + ")));
      box.appendChild(caption);
    }
    if (!match) {
      box.appendChild(el("p", "hint", t("unknown")));
      return;
    }

    var head = el("div", "entry-head");
    head.appendChild(ja("h3", "", sameForm ? word.form : match.headword));
    if (match.headword !== match.reading) head.appendChild(ja("span", "reading-kana", match.reading));
    if (match.kanji && match.kanji !== match.headword) head.appendChild(ja("span", "kanji", match.kanji));
    box.appendChild(head);
    var tags = el("div", "tags");
    match.pos.forEach(function (tag) { tags.appendChild(el("span", "pos", posLabel(tag))); });
    box.appendChild(tags);

    if (word.phrase && word.phrase.id !== match.id) {
      var part = el("div", "part-of");
      part.appendChild(el("span", "label", t("partOf")));
      part.appendChild(ja("span", "phrase-word", word.phrase.headword));
      var first = glossLines(word.phrase.senses[0])[0];
      if (first) { var g = el("span", "gloss", first.text); g.lang = first.lang; part.appendChild(g); }
      box.appendChild(part);
    }

    var senses = el("ol", "meanings"), extra = el("ol", "meanings");
    match.senses.forEach(function (sense, index) {
      var li = el("li"), group = el("div");
      li.setAttribute("data-n", index + 1);
      glossLines(sense).forEach(function (line) {
        var p = el("p", "", line.text);
        p.lang = line.lang;
        group.appendChild(p);
      });
      li.appendChild(group);
      (index < 3 ? senses : extra).appendChild(li);
    });
    box.appendChild(senses);
    if (extra.childElementCount) {
      var more = el("details");
      more.appendChild(el("summary", "", t("moreSenses") + " (" + match.senses.length + ")"));
      more.appendChild(extra);
      box.appendChild(more);
    }
    if (word.results.length > 1) {
      var others = el("details"), list = el("div", "variants");
      others.appendChild(el("summary", "", t("otherMatches") + " (" + (word.results.length - 1) + ")"));
      word.results.forEach(function (result, i) {
        if (i === variant) return;
        var btn = ja("button", "", result.headword + (result.reading === result.headword ? "" : " " + result.reading));
        btn.type = "button";
        var gloss = glossLines(result.senses[0])[0];
        if (gloss) {
          var preview = el("span", "preview", "  " + gloss.text.split(/[；·]/)[0].trim().slice(0, 40));
          preview.lang = gloss.lang;
          btn.appendChild(preview);
        }
        btn.addEventListener("click", function () { variant = i; showEntry(); });
        list.appendChild(btn);
      });
      others.appendChild(list);
      box.appendChild(others);
    }
  }

  els.dictShow.addEventListener("click", startDict);
  els.close.addEventListener("click", closeSheet);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && document.body.classList.contains("sheet-open")) closeSheet();
  });
  if (els.lexiconLink) {
    if (ASSETS) els.lexiconLink.href = ASSETS.lexicon;
    else els.lexiconLink.parentNode.hidden = true;
  }

  /* ---------- the sentence lives in #q=, so the address bar is the share link.
     A fragment stays in the browser: no server, ours included, ever receives the sentence. ---------- */
  function hashQ() {
    return (new URLSearchParams(location.hash.slice(1)).get("q") || "").trim();
  }
  function shareUrl() {
    var u = new URL(location.href);
    var q = els.input.value.trim();
    u.searchParams.delete("q"); // links made while the sentence was in ?q=
    u.hash = q ? new URLSearchParams({ q: q }).toString() : "";
    return u.toString();
  }
  function syncUrl() {
    try { history.replaceState(null, "", shareUrl()); } catch (e) { /* file:// etc. */ }
  }
  var legacyQ = (new URLSearchParams(location.search).get("q") || "").trim();
  var initialQ = hashQ() || legacyQ;
  if (initialQ) els.input.value = initialQ;
  if (legacyQ) syncUrl(); // an old ?q= link: move the sentence into the fragment
  // Opening another #q= link in the same tab does not reload the page.
  window.addEventListener("hashchange", function () {
    var q = hashQ();
    if (!q || q === els.input.value.trim()) return;
    els.input.value = q;
    fit();
    if (speaking) stopSpeaking();
    render();
  });

  /* ---------- read aloud (browser speechSynthesis) ---------- */
  var synth = window.speechSynthesis;
  var RATE = 0.95;
  var speaking = false;
  var utter = null;
  function speakButton() {
    els.speak.classList.toggle("on", speaking);
    els.speak.setAttribute("aria-pressed", speaking ? "true" : "false");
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
    if (ready) readyStatus();
    if (synth) speakButton();
    if (ready && !lines.length) redraw();
    dictUI();
    showEntry();
  });

  var debounce = null;
  function later() {
    clearTimeout(debounce);
    debounce = setTimeout(function () { render(); syncUrl(); }, 250);
  }
  els.input.addEventListener("input", function (e) {
    fit();
    if (e.isComposing) { clearTimeout(debounce); return; } // wait for the IME to commit
    later();
  });
  els.input.addEventListener("compositionend", later);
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
    [["readings", els.modeReadings], ["prons", els.modeProns]].forEach(function (pair) {
      pair[1].classList.toggle("active", pair[0] === m);
      pair[1].setAttribute("aria-pressed", pair[0] === m ? "true" : "false");
    });
    if (!mecari) return;
    els.modeReadings.disabled = true;
    els.modeProns.disabled = true;
    ensureModel(m).then(function () {
      setProgress(null);
      readyStatus();
      // Same text, other model: redraw, and keep the words and the selection.
      try { redraw(); setError(""); showEntry(); }
      catch (e) { setError(e.message || String(e)); }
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
  // Then, only for a visitor who asked for it before, the dictionary.
  fit();
  dictUI();
  showEntry();
  setStatus(t("loadingEngine"));
  loadMecariWasm().then(function (mod) {
    mecari = createMecari(mod);
    return ensureAligner();
  }).then(function () {
    return ensureModel("readings");
  }).then(function () {
    ready = true;
    setProgress(null);
    readyStatus();
    render();
    var wanted = false;
    try { wanted = localStorage.getItem(DICT_PREF) === "1"; } catch (e) { /* private mode */ }
    if (wanted) startDict();
    dropOldModels();
  }).catch(function (e) {
    setProgress(null);
    setStatus(t("loadFailed"));
    setError((e.message || String(e)) + " " + t("networkHint"));
  });
})();
