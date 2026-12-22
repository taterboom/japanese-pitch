/*
 * Pitch phrase computation from Mecari tokens. Pure: no DOM, no engine.
 * Shared by web/ and (later) extension/. Unit-tested in test/pitch.test.cjs.
 *
 * Pitch semantics (verified on 橋[2]/箸[1]/端[0] and the official example):
 *   accentType = mora position (1-based, within the part) after which pitch
 *   drops; 0 = no downstep in this part. phraseStart opens a new accent
 *   phrase. Within a phrase pitch starts low, rises, and drops after the
 *   nucleus; a phrase whose first mora is the nucleus starts high.
 *
 * tokens: [{surface, parts:[{pron, phraseStart, accentType}]}]
 * returns: [{punct}] | [{moras:[kana], downstepAt:int(-1 = none), pitch:["H"|"L"]}]
 */
/* ---------- pure pitch computation (also unit-tested in Node) ---------- */
function computePhrases(tokens, splitMoras, isSpecial) {
  var phrases = [];
  var cur = null;
  tokens.forEach(function (tok) {
    tok.parts.forEach(function (part) {
      if (isSpecial(part.pron)) {
        cur = null;
        phrases.push({ punct: tok.surface });
        return;
      }
      if (part.phraseStart || !cur) {
        cur = { moras: [], downstepAt: -1 };
        phrases.push(cur);
      }
      var moras = splitMoras(part.pron);
      if (part.accentType > 0 && cur.downstepAt < 0) {
        cur.downstepAt = cur.moras.length + Math.min(part.accentType, moras.length) - 1;
      }
      cur.moras = cur.moras.concat(moras);
    });
  });
  phrases.forEach(function (ph) {
    if (!ph.moras) return;
    ph.pitch = ph.moras.map(function (_, i) {
      if (ph.downstepAt === 0) return i === 0 ? "H" : "L"; // 頭高型
      if (i === 0) return "L";
      if (ph.downstepAt > 0 && i > ph.downstepAt) return "L";
      return "H";
    });
  });
  return phrases;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { computePhrases: computePhrases };
}
