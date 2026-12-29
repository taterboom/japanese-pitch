"use strict";
/*
 * 44san 音調ラボ — the page: the web site, and the panel of the browser extension.
 *
 * Reading and pitch come from Mecari (Apache License 2.0), which runs in a worker
 * (shared/engine-worker.js). Everything runs on this device.
 *
 * Depends on: i18n.js (window.I18N), labels.js (window.LABELS), shared/rpc.js (rpcClient),
 * shared/pitch.js (computePhrases), and window.PITCHLAB, which says where things are:
 *   engine   what shared/engine-worker.js calls its config, plus {worker: url}
 *   dict     {worker, lexicon, lexiconBytes, cache} | null: readings and pitch only
 *   bundled  true: every file is already on the device. Nothing is downloaded, so nothing says
 *            so, and the dictionary loads without being asked
 *   inline   true: the word is shown under the sentence, not in a sheet over it
 *   voice    optional {worker, model, name, off}: a voice of our own, which says the pitch that is
 *            shown (shared/voice-worker.js, shared/speech.js); without it, or while it is off, the
 *            device's voice reads
 *   connect  optional (url) -> something like a Worker; by default a Worker
 *   onText   optional (show) -> Promise: calls show(text) for the first text, then resolves, and
 *            again for later ones. By default the text is in the address, as #q=
 *
 * Reading and pitch are the page. The dictionary is an optional layer on top: on the site it is
 * downloaded only when asked for, and it may only highlight what the model already drew. If it
 * fails, nothing else does.
 */

var CONFIG = window.PITCHLAB;
var ASSETS = CONFIG.dict;
var connect = CONFIG.connect || function (url) { return new Worker(url); };
var MODEL_LABEL = { aligner: "modelAligner", readings: "modelReadings", prons: "modelProns" };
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
  var ready = false;
  // One per non-empty input line: {text, readings, prons, ranges, words, pending}
  var lines = [];
  var selected = null;    // the word shown in the inspector
  var variant = 0;        // which of its dictionary matches
  var userPicked = false; // a tap highlights; the automatic first word does not
  var seq = 0;            // bumps with every new text, to drop stale worker replies
  var dict = { state: ASSETS ? "off" : "none", worker: null, call: null, progress: null, opening: false, text: "" };

  function t(key) { return window.I18N ? window.I18N.t(key) : key; }
  function zh() { return !!window.I18N && window.I18N.lang === "zh"; }
  // Both are given as functions, so that they can be said again in another language.
  var says = {};
  function setStatus(say) { says.status = say; els.status.textContent = say(); }
  function setProgress(frac) {
    if (frac === null) { els.bar.classList.remove("on"); return; }
    els.bar.classList.add("on");
    els.barFill.style.width = Math.round(frac * 100) + "%";
  }
  function setError(say) {
    says.error = say;
    var text = say ? say() : "";
    els.error.textContent = text;
    els.error.style.display = text ? "block" : "none";
  }
  function mb(n) { return (n / (1024 * 1024)).toFixed(1) + " MB"; }
  function readyStatus() {
    setStatus(function () { return t("ready") + " · " + t(MODEL_LABEL[mode]) + " (" + t("localRun") + ")"; });
  }

  var engine = rpcClient(connect(CONFIG.engine.worker), function (event) {
    function label() { return t(MODEL_LABEL[event.what]); }
    if (event.event === "starting") {
      setStatus(function () { return t("initializing") + " " + label() + "…"; });
      setProgress(1);
    } else {
      setStatus(function () {
        if (CONFIG.bundled) return t("initializing") + " " + label() + "…";
        return t(event.cached ? "fromCache" : "downloading") + " " + label() + "… " + mb(event.got) + " / " + mb(event.total);
      });
      setProgress(event.got / event.total);
    }
  });
  function loadModel(m) { return engine("load", CONFIG.engine, m); }

  // What the model says about each line, kept on the line. Drawing reads it from there.
  async function analyze(some, m) {
    var missing = some.filter(function (line) { return !line[m]; });
    if (!missing.length) return;
    await loadModel(m); // at once if it is there: a mode picked during start-up is not yet
    var results = await engine("analyze", missing.map(function (line) { return line.text; }), m);
    missing.forEach(function (line, i) { line[m] = results[i]; });
  }
  function pronOf(tok) { return tok.parts.map(function (p) { return p.pron; }).join(""); }
  // Punctuation and spaces: written, not pronounced.
  function silent(tok) { return tok.parts.every(function (p) { return !p.moras; }); }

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
    if (!box.width) return; // not shown: it is drawn when it is
    var svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", "contour");
    svg.setAttribute("aria-hidden", "true");
    var arrow = phraseEl.querySelector(".downstep");
    if (arrow) arrow.classList.remove("at-break");
    function line(x1, y1, x2, y2, kind) {
      var seg = document.createElementNS(SVG, "line");
      seg.setAttribute("x1", x1);
      seg.setAttribute("y1", y1);
      seg.setAttribute("x2", x2);
      seg.setAttribute("y2", y2);
      if (kind) seg.setAttribute("class", kind);
      svg.appendChild(seg);
    }
    var prev = null;
    phraseEl.querySelectorAll(".dot").forEach(function (dot) {
      var r = dot.getBoundingClientRect();
      var at = {
        x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top,
        row: dot.closest(".mora").offsetTop, high: dot.classList.contains("high")
      };
      // From the end of one row to the start of the next: a short end of line on both says that it
      // goes on. If the fall is there, no line shows it, and the arrow does.
      if (prev && prev.row !== at.row) {
        var near = r.width / 2 + 2, far = near + 8;
        line(prev.x + near, prev.y, prev.x + far, prev.y, "on");
        line(at.x - far, at.y, at.x - near, at.y, "on");
        if (arrow && prev.high && !at.high) arrow.classList.add("at-break");
      } else if (prev) {
        var dx = at.x - prev.x, dy = at.y - prev.y;
        var clear = (r.width / 2 + 2) / Math.sqrt(dx * dx + dy * dy); // stop 2 px short of each dot
        line(prev.x + dx * clear, prev.y + dy * clear, at.x - dx * clear, at.y - dy * clear,
          dy > 1 ? "fall" : dy < -1 ? "rise" : "");
      }
      prev = at;
    });
    phraseEl.appendChild(svg);
  }

  /* ---------- reading + pitch: drawn from the active model only ---------- */
  // Each token keeps its character range in the line and the nodes drawn for it
  // (its ruby units and its morae), so a dictionary word can light them up.
  // `still`: from the furigana model, and nothing in it can be clicked.
  function paintLine(line, still) {
    var tokens = line[still ? "readings" : mode];
    var section = el("div", "line");
    var rubyLine = ja("div", "ruby-line");
    var pitchLine = ja("div", "pitch-line");
    var owners = []; // mora index -> token range
    var cursor = 0;
    line.ranges = tokens.map(function (tok) {
      var start = cursor;
      cursor += tok.surface.length;
      var pron = pronOf(tok);
      var special = silent(tok);
      var node = el(special || still ? "span" : "button", "token");
      var range = { start: start, end: cursor, nodes: [node], pron: pron };
      if (tok.leadingWhitespace) rubyLine.appendChild(el("span", "space", "　"));
      if (!special && !still) {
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
        (part.moras || []).forEach(function () { owners.push(range); });
      });
      return range;
    });

    var beat = 0;
    computePhrases(tokens).forEach(function (ph) {
      if (ph.punct !== undefined) {
        attach(pitchLine, el("span", "punct", /^\s+$/.test(ph.punct) ? "　" : ph.punct), ph.punct);
        return;
      }
      // A phrase too long for the row wraps between tokens, not inside one.
      var phraseEl = el("span", "phrase"), unit = null, unitOwner = null;
      ph.moras.forEach(function (mora, i) {
        var cell = el("span", "mora");
        var zone = el("span", "dot-zone");
        var owner = owners[beat++];
        zone.appendChild(el("span", "dot " + (ph.pitch[i] === "H" ? "high" : "low")));
        cell.appendChild(zone);
        cell.appendChild(el("span", "kana", mora));
        if (owner && !still) {
          owner.nodes.push(cell);
          cell.addEventListener("click", function () { chooseAt(line, owner.start, owner.nodes[0]); });
        }
        if (!unit || owner !== unitOwner) unit = phraseEl.appendChild(el("span", "unit"));
        unitOwner = owner;
        unit.appendChild(cell);
        if (i === ph.downstepAt) unit.appendChild(el("span", "downstep", "↓"));
      });
      contours.observe(phraseEl);
      pitchLine.appendChild(phraseEl);
    });
    section.appendChild(rubyLine);
    section.appendChild(pitchLine);
    return section;
  }

  function redraw() {
    els.output.querySelectorAll(".phrase").forEach(function (phrase) { contours.unobserve(phrase); });
    els.output.replaceChildren();
    if (!lines.length) {
      els.output.appendChild(el("p", "empty", t("emptyInput")));
      return;
    }
    lines.forEach(function (line) { els.output.appendChild(paintLine(line)); });
    highlight();
  }

  /* ---------- the same text from the other model ---------- */
  // Most of it is the same: that stays as it is. What reads differently fades in, and what is
  // pushed aside slides to its new place. A piece is known by the character it starts at.
  var GLIDE = { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" };
  function pieces() {
    var found = {};
    lines.forEach(function (line, n) {
      (line.ranges || []).forEach(function (range) {
        range.nodes.forEach(function (node, i) {
          var phrase = i ? node.closest(".phrase") : null; // the first node is the token, the others are morae
          var block = !i ? node : phrase.querySelector(".mora") === node ? phrase : null;
          var part = node.querySelector(i ? ".kana" : ".rt");
          found[[n, range.start, i]] = {
            block: block, box: block && block.getBoundingClientRect(),
            part: part, text: i ? part.textContent : node.textContent,
            dot: i ? node.querySelector(".dot") : null, level: i ? node.querySelector(".dot").className : ""
          };
        });
      });
    });
    return found;
  }
  function under() {
    var below = [els.words].concat(Array.from(document.querySelectorAll(".legend")), CONFIG.inline ? els.inspector : []);
    var entry = Array.from(els.entry.children).filter(function (node) { return !node.classList.contains("caption"); });
    return {
      nodes: below.concat(entry), entry: entry.length,
      tops: below.concat(entry).map(function (node) { return node.getBoundingClientRect().top; })
    };
  }
  function fadeIn(node) { node.animate({ opacity: [0, 1] }, GLIDE); }
  function slide(node, x, y) {
    if (Math.abs(x) + Math.abs(y) >= 1) node.animate({ transform: ["translate(" + x + "px," + y + "px)", "none"] }, GLIDE);
  }
  function glide(change) {
    if (calmly() === "auto" || !els.output.animate) { change(); return; }
    var was = pieces(), wasUnder = under();
    change();
    var now = pieces(), nowUnder = under();
    Object.keys(now).forEach(function (key) {
      var a = was[key], b = now[key];
      if (b.block && a && a.block) slide(b.block, a.box.left - b.box.left, a.box.top - b.box.top);
      else if (b.block && b.dot) fadeIn(b.block); // the phrases are cut differently here
      if (!a) return;
      if (a.text !== b.text) fadeIn(b.part);
      if (a.level !== b.level) fadeIn(b.dot);
    });
    if (wasUnder.entry !== nowUnder.entry) return;
    var inside = CONFIG.inline ? wasUnder.tops[nowUnder.nodes.indexOf(els.inspector)] - nowUnder.tops[nowUnder.nodes.indexOf(els.inspector)] : 0;
    nowUnder.nodes.forEach(function (node, i) {
      slide(node, 0, wasUnder.tops[i] - nowUnder.tops[i] - (i >= nowUnder.nodes.length - nowUnder.entry ? inside : 0));
    });
  }

  // The box grows with the text, up to its max-height. While it is not shown it has no height to
  // take.
  function fit() {
    els.input.style.height = "auto";
    if (els.input.scrollHeight) els.input.style.height = els.input.scrollHeight + 2 + "px";
  }

  // New text: analyse, draw, then ask the dictionary (if it is loaded) for words. What is on the
  // page stays until the new text is ready, and a newer text drops an older one still on its way.
  // If the pronunciation model cannot be had, the text is shown with the furigana model.
  async function render() {
    fit();
    if (!ready) return;
    var turn = ++seq, problem = null, failed = false;
    var next = els.input.value.split("\n").filter(function (s) { return s.trim(); })
      .map(function (text) { return { text: text }; });
    for (var m = null; m !== mode;) { // the mode may change while the model works
      m = mode;
      failed = false;
      try { await analyze(next, m); }
      catch (e) {
        problem = trouble("analyzeFailed", m, e);
        failed = true;
      }
      if (turn !== seq) return;
      if (failed && m === mode) showMode("readings");
    }
    setProgress(null);
    if (failed) setStatus(function () { return t("analyzeFailed"); });
    else readyStatus();
    lines = failed ? [] : next;
    selected = null;
    variant = 0;
    closeSheet();
    els.terms.replaceChildren();
    setError(problem);
    if (failed) els.output.replaceChildren();
    else redraw();
    showEntry();
    query();
  }

  function trouble(what, m, e) {
    return function () { return t(what) + " · " + t(MODEL_LABEL[m]) + ": " + e.message; };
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
      if (dict.opening || CONFIG.bundled) text = t("dictOpening");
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
    dict.worker = connect(ASSETS.worker);
    dict.call = rpcClient(dict.worker, function (event) {
      if (event.event === "progress") dict.progress = event;
      else dict.opening = true;
      dictUI();
      if (!selected) showEntry();
    });
    dict.call("load", ASSETS.lexicon, ASSETS.cache).then(function () {
      dict.state = "ready";
      if (!CONFIG.bundled) try { localStorage.setItem(DICT_PREF, "1"); } catch (e) { /* private mode */ }
      dictUI();
      showEntry();
      query();
    }, failDict);
  }

  // The dictionary always reads the furigana model, also while the page shows the
  // pronounced kana (せってー): dictionary forms are spelled, not pronounced.
  async function query() {
    if (dict.state !== "ready" || !ready || !lines.length) return;
    var turn = seq, asked = lines, groups;
    try { await analyze(asked, "readings"); }
    catch (e) { console.error("dictionary:", e); return; }
    try {
      groups = await dict.call("segment", asked.map(function (line) {
        return line.readings.map(function (tok) {
          return { surface: tok.surface, leadingWhitespace: tok.leadingWhitespace, parts: tok.parts };
        });
      }));
    } catch (e) {
      if (dict.state === "ready") failDict(e); // offers to try again
      return;
    }
    if (turn === seq && asked === lines) loadWords(groups);
  }

  function loadWords(groups) {
    els.terms.replaceChildren();
    var first = null, pending = null;
    lines.forEach(function (line, i) {
      var tokens = line.readings;
      var offsets = [0];
      tokens.forEach(function (tok) { offsets.push(offsets[offsets.length - 1] + tok.surface.length); });
      line.words = [];
      if (i) els.terms.appendChild(el("span", "break"));
      groups[i].forEach(function (g) {
        var run = tokens.slice(g.start, g.end);
        var form = run.map(function (tok) { return tok.surface; }).join("");
        if (run.every(silent)) {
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
  function calmly() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"; }
  function openSheet(anchor) {
    if (CONFIG.inline) {
      // The word is below the sentence: bring it into view, as much of it as fits. First the
      // panel grows to what it holds.
      clearTimeout(openSheet.soon);
      openSheet.soon = setTimeout(function () {
        var word = els.inspector.getBoundingClientRect();
        var down = Math.min(word.bottom - window.innerHeight, word.top);
        if (down > 0) window.scrollBy({ top: down, behavior: calmly() });
      }, 260);
      return;
    }
    document.body.classList.add("sheet-open");
    if (!anchor || !narrow()) return;
    // Keep the tapped word above the sheet.
    var box = anchor.getBoundingClientRect();
    var floor = window.innerHeight - Math.min(window.innerHeight * 0.5, 460) - 28;
    if (box.bottom > floor || box.top < 70) anchor.scrollIntoView({ block: "start", behavior: calmly() });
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
    // One word, one shape, however many tokens and morae it has: only its ends are round. In the
    // pitch graph that is per phrase, and the small gap at the fall belongs to the word too.
    els.output.querySelectorAll(".downstep").forEach(function (gap) {
      var next = gap.nextElementSibling || (gap.parentNode.nextElementSibling || gap).firstElementChild;
      gap.classList.toggle("selected", !!next && next.classList.contains("selected") &&
        gap.previousElementSibling.classList.contains("selected"));
    });
    els.output.querySelectorAll(".ruby-line, .phrase").forEach(function (row) {
      var on = row.querySelectorAll(".selected");
      on.forEach(function (node, i) {
        node.classList.toggle("first", i === 0);
        node.classList.toggle("last", i === on.length - 1);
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

    // A name has no senses: its tags say what it names.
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
    if (match.senses.length) box.appendChild(senses);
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
        var gloss = result.senses.length ? glossLines(result.senses[0])[0] : null;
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
  if (els.close) els.close.addEventListener("click", closeSheet);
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
    if (CONFIG.onText) return; // the extension: no text in an address, addresses end up in the history
    try { history.replaceState(null, "", shareUrl()); } catch (e) { /* file:// etc. */ }
  }
  function show(q) {
    els.input.value = q;
    fit();
    if (speaking) stopSpeaking();
    render();
  }
  var legacyQ = (new URLSearchParams(location.search).get("q") || "").trim();
  var initialQ = hashQ() || legacyQ;
  if (initialQ) els.input.value = initialQ;
  if (legacyQ) syncUrl(); // an old ?q= link: move the sentence into the fragment
  // Opening another #q= link in the same tab does not reload the page.
  window.addEventListener("hashchange", function () {
    var q = hashQ();
    if (q && q !== els.input.value.trim()) show(q);
  });

  /* ---------- read aloud: our own voice if there is one, else the browser's speechSynthesis ---------- */
  var synth = window.speechSynthesis;
  var RATE = 0.95;
  var speaking = false;
  var utter = null;   // what the device's voice is saying
  var playing = null; // what our own voice is saying: its AudioContext
  function speakButton() {
    els.speak.classList.toggle("on", speaking);
    els.speak.setAttribute("aria-pressed", speaking ? "true" : "false");
    els.speak.querySelector("[data-i18n]").textContent = t(speaking ? "stop" : "speak");
  }
  // Natural voices first (Apple, Windows). macOS also lists
  // robotic Eloquence voices (Eddy, Grandpa, Rocko…) before Kyoko: skip them.
  var GOOD_VOICE = /Kyoko|O-ren|Otoya|Hattori|Nanami|Keita|Ayumi|Haruka|Ichiro|Sayaka|Aoi|Daichi|Mayu|Naoki|Shiori/i;
  var ROBOTIC_VOICE = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/;
  // Only voices on this device: an online one (Google 日本語, Microsoft … Online) would send the
  // sentence to the browser's maker, and this page says that no text leaves the device.
  function japaneseVoice() {
    var vs = synth.getVoices().filter(function (v) { return v.localService && /^ja([-_]|$)/i.test(v.lang); });
    var pick = function (f) { return vs.filter(f)[0]; };
    return pick(function (v) { return GOOD_VOICE.test(v.name); }) ||
      pick(function (v) { return v.default; }) ||
      pick(function (v) { return !ROBOTIC_VOICE.test(v.name); }) ||
      vs[0] || null;
  }
  // iPhone: as "playback" a page's sound is meant to be heard in silent mode too. Only while
  // reading aloud, so that other apps' sound is left alone.
  function audible(on) {
    try { if (navigator.audioSession) navigator.audioSession.type = on ? "playback" : "auto"; } catch (e) { /* as it was */ }
  }
  function stopSpeaking() {
    utter = null;
    if (playing) playing.close();
    playing = null;
    speaking = false;
    if (synth) synth.cancel();
    audible(false);
    speakButton();
  }
  function speak() {
    if (speaking) { stopSpeaking(); return; }
    var text = els.input.value.trim();
    if (!text) return;
    if (CONFIG.voice && !CONFIG.voice.off) speakOwn(text);
    else speakDevice(text);
  }
  function speakDevice(text) {
    // Only when there is something to cancel: some Safari versions drop what is spoken right after.
    if (synth && (synth.speaking || synth.pending)) synth.cancel();
    var v = synth && window.SpeechSynthesisUtterance && japaneseVoice();
    if (!v) { setError(function () { return t("noVoice"); }); return; }
    var u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    u.rate = RATE;
    u.voice = v;
    // cancel() fires end/error on the previous utterance asynchronously:
    // only the current one may reset the buttons.
    u.onend = u.onerror = function () {
      if (utter !== u) return;
      utter = null; speaking = false; audible(false); speakButton();
    };
    utter = u;
    speaking = true;
    speakButton();
    audible(true);
    synth.speak(u);
  }

  // Our own voice says the sentences one after the other: the first is heard while the next is made.
  // What it cannot say, and all that follows, the device's voice reads.
  var voice = null;
  function callVoice() {
    if (!voice) {
      var worker = new Worker(CONFIG.voice.worker, { type: "module" });
      voice = rpcClient(worker);
      // One that broke is replaced the next time.
      worker.addEventListener("error", function () { worker.terminate(); voice = null; });
    }
    return voice.apply(null, arguments);
  }
  async function toSay(text) {
    var some = text.split("\n").filter(function (s) { return s.trim(); }).map(function (s) { return { text: s }; });
    // The lines on the page, if they are of this text: they are analysed already.
    if (lines.length === some.length && lines.every(function (line, i) { return line.text.trim() === some[i].text.trim(); })) some = lines;
    var shown = mode;
    await analyze(some, shown);
    await analyze(some, "prons");
    if (ready) { setProgress(null); readyStatus(); }
    return some.reduce(function (all, line) { return all.concat(window.speechParts(line[shown], line.prons)); }, []);
  }
  async function speakOwn(text) {
    var context = playing = new AudioContext(); // made in the click, or the browser keeps it silent
    var until = 0, ended = Promise.resolve(), rest = text;
    speaking = true;
    speakButton();
    setError(null);
    audible(true);
    try {
      var got = await Promise.all([toSay(text), callVoice("load", CONFIG.voice.model)]);
      for (var parts = got[0]; parts.length; parts = parts.slice(1)) {
        rest = parts.map(function (part) { return part.text; }).join("");
        var clip = await callVoice("speak", parts[0].reading, parts[0].text, CONFIG.voice.name);
        if (playing !== context) return; // stopped, or something else is read
        var buffer = context.createBuffer(1, clip.audio.length, clip.sampleRate);
        buffer.copyToChannel(clip.audio, 0);
        var source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        until = Math.max(until, context.currentTime);
        source.start(until);
        until += buffer.duration;
        ended = new Promise(function (resolve) { source.onended = resolve; });
      }
      rest = "";
    } catch (e) {
      console.error("voice:", e);
      if (ready) setProgress(null);
    }
    await ended;
    if (playing !== context) return;
    stopSpeaking();
    if (rest) speakDevice(rest);
  }
  if (CONFIG.voice || (synth && window.SpeechSynthesisUtterance)) {
    els.speak.addEventListener("click", speak);
    if (synth) synth.getVoices(); // kick off async voice loading (Chrome)
    window.addEventListener("pagehide", function () { if (synth) synth.cancel(); });
  } else {
    els.speak.hidden = true;
  }

  document.addEventListener("pitchlab-lang", function () {
    setStatus(says.status);
    setError(says.error);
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

  function showMode(m) {
    mode = m;
    [["readings", els.modeReadings], ["prons", els.modeProns]].forEach(function (pair) {
      pair[1].classList.toggle("active", pair[0] === m);
      pair[1].setAttribute("aria-pressed", pair[0] === m ? "true" : "false");
    });
  }
  function setMode(m) {
    if (m === mode && ready) return;
    showMode(m);
    if (!ready) return;
    els.modeReadings.disabled = true;
    els.modeProns.disabled = true;
    loadModel(m).then(async function () {
      if (!lines.length) return render(); // nothing drawn yet, or the last try failed
      // Same text, other model: redraw, and keep the words and the selection.
      var turn = seq;
      await analyze(lines, m);
      setProgress(null);
      readyStatus();
      if (turn !== seq) return; // a new text came in, and is drawn on its own
      setError(null);
      glide(function () { redraw(); showEntry(); });
    }).catch(async function (e) {
      // Back to the model that works, so that the other one can be tried again.
      showMode("readings");
      setProgress(null);
      if (lines.length) readyStatus();
      else await render();
      setError(trouble("loadFailed", m, e));
    }).then(function () {
      els.modeReadings.disabled = false;
      els.modeProns.disabled = false;
    });
  }
  els.modeReadings.addEventListener("click", function () { setMode("readings"); });
  els.modeProns.addEventListener("click", function () { setMode("prons"); });

  // Any other sentence, drawn the same way (web/demo.js).
  CONFIG.draw = async function (text) {
    var line = { text: text };
    await analyze([line], "readings");
    return paintLine(line, true);
  };

  // Boot: engine, readings model, first drawing. Then the dictionary, if it is already here or
  // the visitor asked for it before.
  fit();
  dictUI();
  showEntry();
  setStatus(function () { return t("loadingEngine"); });
  Promise.all([loadModel(mode), CONFIG.onText && CONFIG.onText(show)]).then(function () {
    ready = true;
    render();
    var wanted = CONFIG.bundled;
    try { wanted = wanted || localStorage.getItem(DICT_PREF) === "1"; } catch (e) { /* private mode */ }
    if (wanted) startDict();
  }).catch(function (e) {
    setProgress(null);
    setStatus(function () { return t("loadFailed"); });
    setError(function () { return e.message + (CONFIG.bundled ? "" : " " + t("networkHint")); });
  });
})();
