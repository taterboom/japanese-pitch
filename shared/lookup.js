/*
 * Dictionary lookup and word grouping over Mecari tokens. Pure: no DOM, no
 * network. Shared by web/ (in a worker), and later the extension, desktop and MCP.
 *
 * The dictionary only groups and ranks. It never changes the model's tokens,
 * readings or pitch: those stay the source of truth for what is on screen.
 *
 * openLexicon(bytes) -> { lookup(surface, reading?) -> [entry], segment(tokens) -> [group] }
 *   bytes   the unpacked dictionary pack built by scripts/dictionary.mjs
 *   entry   {id, headword, reading, pos, path, senses:[{pos, en, zh}]}
 *           path lists the inflections between the dictionary form and the text
 *   group   {start, end, results:[entry], phrase?: entry}  token range [start, end)
 *           phrase is a set expression this word is part of (嘘をつく for つく)
 */
var deinflectWord = typeof deinflect === "function" ? deinflect : require("./vendor/deinflect.js").deinflect;

function openLexicon(bytes) {
  // Keep the pack as UTF-8, decode just the rows visited by a binary search.
  const decoder = new TextDecoder();
  const first = bytes.indexOf(10), second = bytes.indexOf(10, first + 1);
  const words = Number(decoder.decode(bytes.subarray(0, first)));
  const keys = Number(decoder.decode(bytes.subarray(first + 1, second)));
  if (!words || !keys || words + keys > bytes.length) throw Error("Invalid lexicon header");
  const offsets = new Uint32Array(words + keys + 1);
  offsets[0] = second + 1;
  for (let i = 1; i < offsets.length; i++) {
    offsets[i] = bytes.indexOf(10, offsets[i - 1]) + 1;
    if (!offsets[i]) throw Error("Incomplete lexicon");
  }
  const rows = new Map();
  function row(i) {
    if (rows.has(i)) return rows.get(i);
    const data = JSON.parse(decoder.decode(bytes.subarray(offsets[i], offsets[i + 1] - 1)));
    if (rows.size >= 8192) rows.clear();
    rows.set(i, data);
    return data;
  }
  function entries(key) {
    let lo = words, hi = words + keys;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1, hit = row(mid);
      if (hit[0] === key) return hit.slice(1).map(row);
      if (hit[0] < key) lo = mid + 1;
      else hi = mid;
    }
    return [];
  }

  const norm = text => text.normalize("NFKC");
  const hira = text => text.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
  const kata = text => text.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96));
  const kinds = { i: /^v1/, g: /^v5/, a: /^adj-i/, n: /^adj-na$/, s: /^vs/, k: /^vk$/, cop: /^cop$/ };
  const copula = new Map([
    ["でした", ["です", "past"]], ["だった", ["だ", "past"]],
    ["ではない", ["だ", "negative"]], ["じゃない", ["だ", "negative"]],
    ["ではなかった", ["だ", "negative", "past"]], ["じゃなかった", ["だ", "negative", "past"]]
  ]);
  function forms(text) {
    const candidates = [{ base: text, path: [] }, ...deinflectWord(text)];
    // A bare stem has no ending for the rule table to take off: 会い (に行く),
    // 食べ (終わる), 行か (なきゃ). Ask what it would be with ます or ない attached.
    for (const [ending, step, label] of [["ます", "polite", "stem"], ["ない", "negative", "nai-stem"]]) {
      for (const c of deinflectWord(text + ending)) {
        if (c.path.length === 1 && c.path[0] === step) candidates.push({ base: c.base, kind: c.kind, path: [label] });
      }
    }
    if (text.length > 2 && text.endsWith("する")) {
      candidates.push({ base: text.slice(0, -2), path: ["plain"], kind: "s" });
    }
    if (copula.has(text)) {
      const [base, ...path] = copula.get(text);
      candidates.push({ base, path, kind: "cop" });
    }
    return candidates;
  }
  const rare = tags => tags && tags.some(t => /^(rK|rk|sK|sk|ik|iK|oK|ok)$/.test(t));
  // こと and もの in kana are the nouns far more often than the sentence-final
  // particles of the same spelling, which would otherwise win as kana-only entries.
  const formalNouns = new Map([["こと", "事"], ["もの", "物"]]);
  const cache = new Map();
  function search(surface, reading) {
    const key = surface + "\0" + reading;
    if (cache.has(key)) return cache.get(key);
    const found = new Map();
    const spoken = forms(hira(reading));
    for (const {base, path, kind} of forms(surface)) {
      const variants = new Set([base]);
      if (/^[ぁ-ゖー]+$/.test(base)) variants.add(kata(base));
      if (/^[ァ-ヶー]+$/.test(base)) variants.add(hira(base));
      for (const variant of variants) {
        for (const [id, spellings, readings, definitions, ranked] of entries(variant)) {
          const written = spellings.find(k => norm(k[0]) === variant);
          for (const [kana, common, tags, applies] of readings) {
            if (!written && norm(kana) !== variant) continue;
            const spelling = written || spellings.find(k => !applies || applies.includes(k[0]));
            if (applies && written && !applies.includes(written[0])) continue;
            const senses = definitions.filter(([pos, ks, rs]) =>
              (!kind || pos.some(tag => kinds[kind].test(tag))) &&
              (!ks || (written ? ks.includes(written[0]) : spellings.some(k => ks.includes(k[0]) && (!applies || applies.includes(k[0]))))) &&
              (!rs || rs.includes(kana))
            );
            if (!senses.length) continue;
            const [pos,,, misc] = senses[0];
            const kanaWord = !spellings.length || misc.includes("uk") || pos.includes("prt") || rare(spelling?.[2]);
            const headword = written ? written[0] : kanaWord || !spelling ? kana : spelling[0];
            const matches = !reading || spoken.some(r => r.kind === kind && r.base === hira(norm(kana))
              && r.path.join() === path.join());
            // Reading is a preference, never a hard filter. 行った can be 行く or 行う.
            const usual = common || spelling?.[1];
            const marked = rare(tags) || rare(written?.[2]) || misc.some(t => ["arch","obs","rare"].includes(t));
            let score = (matches ? 50 : 0) + (usual ? 7 : 0) + (common ? 3 : 0)
              + (variant === base ? 13 : 0) + (kind ? 0 : 12) - (marked ? 15 : 0);
            if (ranked) score += 2;
            if (pos.some(t => /^(pref|suf|n-pref|n-suf)$/.test(t))) score -= 3;
            if (kana === readings[0][0]) score += 11;
            if (!written && kanaWord) score += 9;
            if (!written && pos.includes("prt")) score += 6;
            if (!written && spellings.length && formalNouns.get(variant) === spellings[0][0]) score += 20;
            if (!kind && pos.includes("cop")) score += 6;
            const unique = id + "/" + kana;
            if ((found.get(unique)?.score ?? -Infinity) >= score) continue;
            const result = {id, headword, reading: kana, pos, path,
              senses: senses.map(([pos,,,,,en,zh]) => ({pos, en, zh}))};
            // A word shown in kana keeps its usual kanji as a note: つく (吐く).
            if (headword === kana && spelling && !rare(spelling[2])) result.kanji = spelling[0];
            // Combining adjacent tokens must have stronger support than a
            // chance homophone, especially for strings of kana particles.
            const cost = 8 + (usual ? 0 : 5) + (marked ? 12 : 0)
              + (!written && !kanaWord && !kind ? 12 : 0)
              + (variant !== base ? 12 : 0) - (kind ? 2 : 0);
            found.set(unique, {result, score, cost, matches, kanji: spellings.map(k => k[0])});
          }
        }
      }
    }
    const ranked = [...found.values()].sort((a,b) => b.score - a.score);
    const hit = {results: ranked.map(x => x.result), best: ranked[0], ranked};
    if (cache.size >= 1024) cache.clear();
    cache.set(key, hit);
    return hit;
  }
  function lookup(surface, reading = "") {
    return search(norm(surface), norm(reading)).results;
  }

  // Pick a low-cost partition over short runs of Mecari units. Bound the
  // search window even for long lines. Punctuation and whitespace are barriers.
  function segment(tokens) {
    const units = tokens.map((t, i) => ({
      text: norm(t.surface),
      reading: norm(t.parts.map(p => p.pron).join("")),
      boundary: /^[\s\p{P}\p{S}]+$/u.test(t.surface),
      // Do not let e.g. 絵を描く hide 描く. Within one accent phrase
      // fixed expressions such as 気を付ける can still be looked up whole.
      separate: t.surface === "は" || (/^[がを]$/.test(t.surface)
        && tokens[i + 1]?.parts[0]?.phraseStart !== false)
    }));
    const cuts = [], costs = [];
    costs[units.length] = 0;
    for (let i = units.length - 1; i >= 0; i--) {
      cuts[i] = {start: i, end: i + 1, results: []};
      costs[i] = costs[i + 1] + 25;
      let surface = "", reading = "";
      for (let j = i; j < Math.min(i + 10, units.length); j++) {
        if (units[j].boundary || (j > i && (tokens[j].leadingWhitespace ||
            units[j].separate || units[j - 1].separate))) break;
        surface += units[j].text;
        reading += units[j].reading;
        if (j > i && surface.length > 24) break;
        const {results, best, ranked} = search(surface, reading);
        if (!best || (j > i && !best.matches)) continue;
        const cost = costs[j + 1] + best.cost;
        // On a tie the longer word wins: 動けなく + なった, not 動け + なくなった.
        if (j === i || cost <= costs[i]) {
          cuts[i] = {start: i, end: j + 1, results, ranked};
          costs[i] = cost;
        }
      }
    }
    const groups = [];
    for (let i = 0; i < tokens.length; i = cuts[i].end) groups.push(cuts[i]);
    groups.forEach((group, g) => setPhrase(units, groups[g - 2], groups[g - 1], group));
    return groups.map(({start, end, results, phrase}) => phrase ? {start, end, results, phrase} : {start, end, results});
  }

  // を and が keep a noun and its verb apart (so 絵を描く does not hide 描く), which
  // leaves the verb of a set phrase on its own: つく in 嘘をつく. If noun + particle +
  // dictionary form is an entry, attach it, and let its spellings (嘘を吐く) say
  // which homophone this is. Evidence only: the verb's own entries all remain.
  const hasKanji = text => /[㐀-鿿々]/.test(text);
  function setPhrase(units, noun, particle, verb) {
    if (!noun || !verb.ranked || particle.end - particle.start !== 1) return;
    const mark = units[particle.start].text;
    if (mark !== "を" && mark !== "が") return;
    const head = units.slice(noun.start, noun.end).map(u => u.text).join("") + mark;
    const tried = new Set();
    for (const {result} of verb.ranked.slice(0, 12)) {
      for (const tail of [result.headword, result.reading]) {
        const key = norm(head + tail);
        if (tried.has(key)) continue;
        tried.add(key);
        const row = entries(key).find(([, , , definitions]) => definitions.some(([pos]) => pos.includes("exp")));
        if (!row) continue;
        verb.phrase = search(key, "").results.find(r => r.id === row[0]);
        const tails = new Set(row[1].filter(k => !rare(k[2])).map(k => norm(k[0])).filter(k => k.includes(mark))
          .map(k => k.slice(k.indexOf(mark) + 1)).filter(hasKanji));
        const named = verb.ranked.filter(x => x.kanji.some(k => tails.has(norm(k))));
        if (named.length) {
          const first = new Set(named.map(x => x.result));
          verb.results = [...first, ...verb.results.filter(r => !first.has(r))];
        }
        return;
      }
    }
  }
  return {lookup, segment};
}
if (typeof module !== "undefined" && module.exports) module.exports = {openLexicon};
