/*
 * What the panel shows -> what its voice reads. Pure: no DOM, no engine. Needs shared/pitch.js.
 * Unit-tested in test/speech.test.cjs.
 *
 * speechParts(shown, prons) takes the tokens of one line twice: as they are on the page (either
 * model) and from the pronunciation model. The sounds are the latter's (は said わ, せってー), the
 * pitch is what the page shows: the two models do not always agree on it, and a voice that says
 * something else than the graph beside it teaches nothing. Only where the two do not have the
 * same number of morae is a sentence read as the pronunciation model has it.
 *
 * returns [{text, reading}], one per sentence with something to say. reading is kana with ' after
 * the mora the pitch falls after, / between phrases and _ at a pause (chibi-runtime's layer1).
 */
(function (scope) {
  var phrasesOf = typeof require === "function" ? require("./pitch.js").computePhrases : scope.computePhrases;
  var END = /[。．.！？!?…]/, PAUSE = /[、，,；;：:。．.！？!?…‥―—]/;

  function silent(token) { return token.parts.every(function (part) { return !part.moras; }); }

  // A sentence ends with its mark and whatever closes after it: 「行く。」
  function sentences(tokens) {
    var all = [], open = false;
    tokens.forEach(function (token) {
      var quiet = silent(token);
      if (!open && !(quiet && all.length)) { all.push([]); open = true; }
      all[all.length - 1].push(token);
      if (quiet && END.test(token.surface)) open = false;
    });
    return all;
  }

  function moras(phrases) {
    return phrases.reduce(function (all, phrase) { return all.concat(phrase.moras || []); }, []);
  }

  // The phrases and falls of `shown` with the sounds of `said`, or null if they do not fit.
  function follow(shown, said) {
    var sounds = moras(said), at = 0;
    if (moras(shown).length !== sounds.length) return null;
    var out = shown.map(function (phrase) {
      if (!phrase.moras) return phrase;
      at += phrase.moras.length;
      return { moras: sounds.slice(at - phrase.moras.length, at), downstepAt: phrase.downstepAt };
    });
    // A long vowel needs the vowel it lengthens in its own phrase.
    return out.some(function (phrase) { return phrase.moras && phrase.moras[0] === "ー"; }) ? null : out;
  }

  function write(phrases) {
    var out = "";
    function gap(mark) {
      if (!out) return;
      if (/[/_]$/.test(out)) { if (mark === "_") out = out.slice(0, -1) + mark; }
      else out += mark;
    }
    phrases.forEach(function (phrase) {
      if (!phrase.moras) { gap(PAUSE.test(phrase.punct) ? "_" : "/"); return; }
      gap("/");
      phrase.moras.forEach(function (mora, i) { out += mora + (i === phrase.downstepAt ? "'" : ""); });
    });
    return out.replace(/[/_]$/, "");
  }

  function speechParts(shown, prons) {
    var seen = sentences(shown), said = sentences(prons);
    return said.map(function (tokens, i) {
      var phrases = phrasesOf(tokens);
      if (seen.length === said.length) phrases = follow(phrasesOf(seen[i]), phrases) || phrases;
      return { text: tokens.map(function (token) { return token.surface; }).join(""), reading: write(phrases) };
    }).filter(function (part) { return part.reading; });
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { speechParts: speechParts };
  else scope.speechParts = speechParts;
})(globalThis);
