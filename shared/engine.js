/*
 * Mecari engine wrapper. Pure: no DOM, no fetch, no storage. The caller loads
 * the Emscripten module and hands over model bytes, so the same code serves the
 * web page, a browser extension, a desktop shell and Node (tests, MCP server).
 *
 * Bindings used (the official demo build, https://google.github.io/mecari/):
 *   new Module.MecariWebDemoEngine()
 *   engine.loadPronAlignerBytesPtr(ptr, len) / hasPronAligner()
 *   new Module.StreamingXzDecompressor(); dec.feedChunkPtr(ptr, len)
 *   engine.loadModelFromDecompressor(modelId, dec) / hasModel(modelId)
 *   engine.analyze(modelId, text) -> {ok, value:{tokens}} | {ok:false, status:{message}}
 *   engine.alignPronunciation(surface, pron, options) -> spans {text, pronunciation, isTrivial}
 *   Module.MecariWebDemoEngine.splitIntoMorasForRuby / isSpecialPronunciation
 *   Module.AllocBuffer / FreeBuffer / HEAPU8
 * Embind hands back owned handles for vectors, statuses and tokens: every one
 * is deleted here, so callers only ever see plain objects.
 *
 * createMecari(Module) -> {
 *   hasAligner(), loadAligner(bytes),
 *   hasModel(mode), modelStream(mode) -> {write(chunk), end(), abort()},
 *   analyze(text, mode) -> [{surface, leadingWhitespace, isSemiotic,
 *                            parts:[{pron, phraseStart, accentType}],
 *                            spans:[{text, pron, trivial}] | null}],
 *   splitMoras(pron), isSpecial(pron)
 * }
 * mode is "readings" (furigana) or "prons" (actual pronunciation).
 */
function createMecari(mod) {
  var MODEL = { readings: "mecari_readings_pitch", prons: "mecari_prons_pitch" };
  var Engine = mod.MecariWebDemoEngine;
  var engine = new Engine();

  function use(handle, read) {
    try { return read(handle); }
    finally { if (handle && handle.delete) handle.delete(); }
  }
  function collect(vector, map) {
    return use(vector, function (v) {
      var out = [];
      for (var i = 0; i < v.size(); i++) out.push(use(v.get(i), map));
      return out;
    });
  }
  function check(status) {
    use(status, function (s) { if (!s.ok) throw new Error(s.message); });
  }
  function feed(bytes, consume) {
    var ptr = mod.AllocBuffer(bytes.byteLength);
    if (!ptr) throw new Error("Mecari: out of memory (" + bytes.byteLength + " bytes)");
    try {
      mod.HEAPU8.set(bytes, ptr);
      check(consume(ptr, bytes.byteLength));
    } finally {
      mod.FreeBuffer(ptr);
    }
  }
  function modelId(mode) {
    if (!MODEL[mode]) throw new Error("Unknown Mecari model: " + mode);
    return MODEL[mode];
  }
  function isSpecial(pron) { return !!Engine.isSpecialPronunciation(pron); }
  function splitMoras(pron) {
    return collect(Engine.splitIntoMorasForRuby(pron), function (m) { return m; });
  }

  function align(surface, pron, isSemiotic, mode) {
    if (!pron || isSpecial(pron) || pron === surface) return null;
    var result = engine.alignPronunciation(surface, pron, {
      mode: mode === "prons" ? mod.PronCompareMode.FUZZY : mod.PronCompareMode.STRICT,
      vowelEqChoonpu: false, haEqWa: false, heEqE: false, woEqO: false,
      fineGrained: true, mergeTrivialSpans: false, isSemiotic: !!isSemiotic
    });
    return use(result, function (r) {
      if (!r.ok) return null;
      var spans = collect(r.value, function (s) {
        return { text: s.text, pron: s.pronunciation, trivial: !!s.isTrivial };
      });
      return spans.length ? spans : null;
    });
  }

  return {
    hasAligner: function () { return !!engine.hasPronAligner(); },
    loadAligner: function (bytes) {
      feed(bytes, function (p, n) { return engine.loadPronAlignerBytesPtr(p, n); });
    },
    hasModel: function (mode) { return !!engine.hasModel(modelId(mode)); },
    // Models are .xz streams of ~25 MB: feed them chunk by chunk as they arrive
    // instead of holding the whole download in JS memory.
    modelStream: function (mode) {
      var id = modelId(mode);
      var decoder = new mod.StreamingXzDecompressor();
      return {
        write: function (chunk) {
          feed(chunk, function (p, n) { return decoder.feedChunkPtr(p, n); });
        },
        end: function () {
          try { check(engine.loadModelFromDecompressor(id, decoder)); }
          finally { decoder.delete(); }
        },
        abort: function () { decoder.delete(); }
      };
    },
    analyze: function (text, mode) {
      return use(engine.analyze(modelId(mode || "readings"), text), function (r) {
        if (!r.ok) throw new Error(use(r.status, function (s) { return s.message; }));
        return use(r.value, function (value) {
          return collect(value.tokens, function (token) {
            var parts = collect(token.pronParts, function (p) {
              return { pron: p.pronunciation, phraseStart: !!p.phraseStart, accentType: p.accentType };
            });
            var pron = parts.map(function (p) { return p.pron; }).join("");
            return {
              surface: token.surface,
              leadingWhitespace: token.leadingWhitespace,
              isSemiotic: !!token.isSemiotic,
              parts: parts,
              spans: align(token.surface, pron, token.isSemiotic, mode || "readings")
            };
          });
        });
      });
    },
    splitMoras: splitMoras,
    isSpecial: isSpecial
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { createMecari: createMecari };
}
