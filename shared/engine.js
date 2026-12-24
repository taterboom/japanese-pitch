/*
 * Mecari engine wrapper. Pure: no DOM, no fetch, no storage. The caller loads
 * the Emscripten module and hands over model bytes, so the same code serves the
 * web page, a browser extension, a desktop shell and Node (tests, MCP server).
 *
 * Bindings used (the official demo build, https://google.github.io/mecari/):
 *   new Module.MecariWebDemoEngine()
 *   new Module.AlignedByteBuffer(); buf.reserve(size); buf.appendChunkPtr(ptr, len)
 *   engine.loadPronAlignerFromBuffer(buf)
 *   engine.loadModelFromBuffer(modelId, buf) / hasModel(modelId)
 *   engine.analyze(modelId, text) -> {ok, value:{tokens}} | {ok:false, status:{message}}
 *   engine.alignPronunciation(surface, pron, options) -> spans {text, pronunciation, isTrivial}
 *   Module.MecariWebDemoEngine.splitIntoMorasForRuby / isSpecialPronunciation
 *   Module.AllocBuffer / FreeBuffer / HEAPU8
 * Embind hands back owned handles for vectors, statuses and tokens: every one
 * is deleted here, so callers only ever see plain objects.
 *
 * createMecari(Module) -> {
 *   loadAligner(bytes), hasModel(mode), loadModel(mode, bytes),
 *   analyze(text, mode) -> [{surface, leadingWhitespace, isSemiotic,
 *                            parts:[{pron, phraseStart, accentType, moras}],
 *                            spans:[{text, pron, trivial}] | null}]
 * }
 * moras is null for what is not pronounced (punctuation, spaces). The result is plain data, so
 * it can be sent from a worker or another process as it is.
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
  // Bytes go into the engine's own memory through a small window, so that they are there once.
  function load(bytes, consume) {
    var STEP = 1 << 20;
    var buffer = new mod.AlignedByteBuffer();
    var ptr = mod.AllocBuffer(STEP);
    try {
      var room = ptr && buffer.reserve(bytes.byteLength);
      for (var at = 0; room && at < bytes.byteLength; at += STEP) {
        var piece = bytes.subarray(at, at + STEP);
        mod.HEAPU8.set(piece, ptr);
        room = buffer.appendChunkPtr(ptr, piece.byteLength);
      }
      if (!room) throw new Error("Mecari: out of memory (" + bytes.byteLength + " bytes)");
      check(consume(buffer));
    } finally {
      if (ptr) mod.FreeBuffer(ptr);
      buffer.delete();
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
    loadAligner: function (bytes) {
      load(bytes, function (buffer) { return engine.loadPronAlignerFromBuffer(buffer); });
    },
    hasModel: function (mode) { return !!engine.hasModel(modelId(mode)); },
    loadModel: function (mode, bytes) {
      var id = modelId(mode);
      load(bytes, function (buffer) { return engine.loadModelFromBuffer(id, buffer); });
    },
    analyze: function (text, mode) {
      return use(engine.analyze(modelId(mode || "readings"), text), function (r) {
        if (!r.ok) throw new Error(use(r.status, function (s) { return s.message; }));
        return use(r.value, function (value) {
          return collect(value.tokens, function (token) {
            var parts = collect(token.pronParts, function (p) {
              var pron = p.pronunciation;
              return { pron: pron, phraseStart: !!p.phraseStart, accentType: p.accentType,
                moras: isSpecial(pron) ? null : splitMoras(pron) };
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
    }
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { createMecari: createMecari };
}
