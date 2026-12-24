// Word lookup and segmentation against the built dictionary pack.
// Needs data/lexicon.gz (`npm run data`, ~100 MB of downloads the first time);
// without it these tests are skipped, the pitch tests still run.
const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { gunzipSync } = require("node:zlib");
const { openLexicon } = require("../shared/lookup.js");

const pack = join(__dirname, "../data/lexicon.gz");
const skip = existsSync(pack) ? false : "data/lexicon.gz is missing: run `npm run data`";
const dict = skip ? null : openLexicon(gunzipSync(readFileSync(pack)));

// Every group must cover the tokens exactly once, in order, without touching them.
function segment(tokens) {
  const before = structuredClone(tokens);
  const groups = dict.segment(tokens);
  assert.deepEqual(tokens, before);
  let i = 0;
  for (const { start, end } of groups) {
    assert.equal(start, i);
    assert.ok(end > start);
    i = end;
  }
  assert.equal(i, tokens.length);
  return groups.map(g => ({
    surface: tokens.slice(g.start, g.end).map(t => t.surface).join(""),
    top: g.results[0], results: g.results, phrase: g.phrase
  }));
}

// Hand-written model units, with | marking the start of a new pitch phrase.
function words(spec) {
  return segment(spec.split(" ").map(unit => {
    const [surface, pron = surface] = unit.replace(/^\|/, "").split("/");
    return { surface, parts: [{ pron, phraseStart: unit.startsWith("|") }] };
  })).map(g => [g.surface, g.top]);
}

test("the two 1日 readings remain distinct across different token boundaries", { skip }, () => {
  const result = words("|3/さん 月/がつ |1日/ついたち から |1/いち 日/にち だけ |休む/やすむ 。");
  assert.deepEqual(result.map(([s, r]) => [s, r?.reading]), [
    ["3月", "さんがつ"], ["1日", "ついたち"], ["から", "から"], ["1日", "いちにち"],
    ["だけ", "だけ"], ["休む", "やすむ"], ["。", undefined]
  ]);
  assert.ok(result[1][1].senses[0].zh.length && result[1][1].senses[0].en.length);
  assert.notEqual(result[1][1].id, result[3][1].id);
});

test("dictionary forms follow contextual readings without replacing the alternatives", { skip }, () => {
  const result = words("|学校/がっこう に |行っ/いっ た 。 |会議/かいぎ を |行っ/おこなっ た 。");
  assert.deepEqual(result.filter(([s]) => s === "行った").map(([, r]) => r.headword), ["行く", "行う"]);
  for (const reading of ["いった", "おこなった"]) {
    const alternatives = dict.lookup("行った", reading).map(r => r.headword);
    assert.ok(alternatives.includes("行く") && alternatives.includes("行う"));
  }
});

test("inflection can span pitch phrases, with senses limited by reading", { skip }, () => {
  const result = words("|娘/むすめ が |絵/え を |描い/かい て |くれ まし た 。");
  assert.deepEqual(result.map(([s]) => s), ["娘", "が", "絵", "を", "描いてくれました", "。"]);
  const hit = result[4][1];
  assert.equal(hit.headword, "描く");
  assert.equal(hit.reading, "かく");
  assert.deepEqual(hit.path, ["te", "given to me", "polite", "past"]);
  const alternate = dict.lookup("描く", "えがく")[0];
  assert.ok(alternate.senses.length > hit.senses.length);
});

test("multi-token nouns, a passive and an inflected suru noun", { skip }, () => {
  const result = words("|先週/せんしゅう |頼ま/たのま れ た |設定/せってい の |件/けん 、 |お 客/きゃく さん に |確認/かくにん し たら");
  assert.deepEqual(result.map(([, r]) => r?.headword), ["先週", "頼む", "設定", "の", "件", undefined, "お客さん", "に", "確認"]);
  assert.deepEqual(result[1][1].path, ["passive", "past"]);
  assert.deepEqual(result.at(-1)[1].path, ["tara-conditional"]);
  assert.equal(words("|日曜/にちよう 日/び")[0][1].headword, "日曜日");
});

test("particles and homophones", { skip }, () => {
  const result = words("|橋/はし の 端/はし で |箸/はし を |持つ/もつ 。");
  assert.deepEqual(result.map(([, r]) => r?.headword), ["橋", "の", "端", "で", "箸", "を", "持つ", undefined]);
  for (const particle of ["から", "に", "は", "を", "が", "の", "で", "も", "と", "へ"]) {
    assert.ok(dict.lookup(particle)[0].pos.includes("prt"), particle);
  }
  assert.deepEqual(dict.lookup("はし").slice(0, 3).map(r => r.headword), ["橋", "箸", "端"]);
});

test("everyday nouns written in kana are not taken for rare particles", { skip }, () => {
  assert.ok(dict.lookup("こと", "こと")[0].pos.includes("n"));
  assert.ok(dict.lookup("もの", "もの")[0].pos.includes("n"));
});

test("prefer common dictionary forms over speculative conjugations", { skip }, () => {
  for (const [kana, spelling] of [["いぬ", "犬"], ["いく", "行く"], ["みる", "見る"]]) {
    assert.equal(dict.lookup(kana, kana)[0].headword, spelling);
  }
});

test("bare verb stems resolve to the verb", { skip }, () => {
  for (const [stem, reading, verb, path] of [
    ["会い", "あい", "会う", "stem"], ["食べ", "たべ", "食べる", "stem"],
    ["召し上がり", "めしあがり", "召し上がる", "stem"], ["行か", "いか", "行く", "nai-stem"]
  ]) {
    const hit = dict.lookup(stem, reading)[0];
    assert.equal(hit?.headword, verb, stem);
    assert.deepEqual(hit.path, [path], stem);
  }
  // A noun that happens to look like a stem stays a noun.
  assert.equal(dict.lookup("話", "はなし")[0].headword, "話");
  assert.equal(dict.lookup("休み", "やすみ")[0].headword, "休み");
});

test("a set phrase split by を or が still names the right verb", { skip }, () => {
  const unit = ([surface, pron, phraseStart]) => ({ surface, parts: [{ pron, phraseStart: !!phraseStart }] });
  const [noun, , verb] = segment([["嘘", "うそ", 1], ["を", "を", 0], ["つく", "つく", 1]].map(unit));
  assert.equal(noun.surface, "嘘");
  assert.equal(verb.surface, "つく");
  assert.equal(verb.top.kanji, "吐く");
  assert.equal(verb.phrase.headword, "嘘をつく");
  assert.ok(verb.phrase.senses[0].en.length);
  // The verb's other entries are still offered.
  assert.ok(verb.results.length > 3);
});

test("unchanged senses retain Chinese, new ones only carry the English source", { skip }, () => {
  const tea = dict.lookup("お茶", "おちゃ")[0];
  assert.ok(tea.senses.every(s => s.en.length));
  assert.deepEqual(tea.senses.map(s => !!s.zh.length), [true, true, true, false]);
  // A new spelling or reading on the entry does not cost it its Chinese.
  for (const [word, reading] of [["静か", "しずか"], ["思い出", "おもいで"], ["はい", "はい"], ["会う", "あう"]]) {
    assert.ok(dict.lookup(word, reading)[0].senses[0].zh.length, word);
  }
});

test("unlisted words, whitespace and punctuation", { skip }, () => {
  assert.deepEqual(dict.lookup("ZZZZZZZZZZZZ"), []);
  const token = (surface, pron) => ({ surface, parts: [{ pron }] });
  const groups = dict.segment([token("日曜", "にちよう"), { ...token("日", "ひ"), leadingWhitespace: true },
    token("。", "sil-m"), token("ZZZZZZZZZZZZ", "")]);
  assert.equal(groups.length, 4);
  assert.deepEqual(groups.slice(-2).map(g => g.results), [[], []]);
  assert.deepEqual(dict.segment([]), []);
});

// Real model output, recorded by scripts/record-tokens.mjs.
const fixtures = join(__dirname, "fixtures");
const { cases } = JSON.parse(readFileSync(join(fixtures, "lookup-cases.json"), "utf8"));
const recordings = { readings: "tokens.json", prons: "tokens-prons.json" };
for (const mode in recordings) recordings[mode] = JSON.parse(readFileSync(join(fixtures, recordings[mode]), "utf8"));

function mismatches(text, list, recorded) {
  assert.ok(recorded[text], "no recorded tokens for " + text + ": run `npm run record`");
  const groups = segment(recorded[text].map(([surface, parts, leadingWhitespace]) => ({
    surface, leadingWhitespace: leadingWhitespace || "",
    parts: parts.map(([pron, phraseStart, accentType]) => ({ pron, phraseStart: !!phraseStart, accentType }))
  })));
  const wrong = [];
  let from = 0;
  for (const [surface, headword, reading, meaning] of list) {
    const at = groups.findIndex((g, i) => i >= from && g.surface === surface);
    if (at < 0) { wrong.push(`${surface}: not a group in [${groups.map(g => g.surface).join("|")}]`); continue; }
    from = at + 1;
    const top = groups[at].top;
    // A word usually written in kana is shown in kana: its kanji then identifies the entry.
    if ((top?.headword !== headword && top?.kanji !== headword) || (reading && top.reading !== reading)) {
      wrong.push(`${surface}: got ${top ? top.headword + "【" + top.reading + "】" : "nothing"}, want ${headword}${reading ? "【" + reading + "】" : ""}`);
    }
    const gloss = top?.senses[0]?.en[0];
    if (meaning && !gloss?.startsWith(meaning)) wrong.push(`${surface}: got "${gloss}", want "${meaning}"`);
  }
  return wrong;
}

// Long vowels and particles are written differently in the two (しよう しよー, は わ): what the
// words are must not depend on it.
for (const mode in recordings) {
  test(`recorded sentences (${mode}): every expected word is found with the right entry first`, { skip }, () => {
    const wrong = cases.flatMap(c => mismatches(c.text, c.expect, recordings[mode]).map(m => c.text + "  " + m));
    assert.deepEqual(wrong, []);
  });
}

test("names: only where the dictionary has nothing, and as the model read them", { skip }, () => {
  const [tanaka] = dict.lookup("田中", "たなか");
  assert.deepEqual([tanaka.reading, tanaka.pos, tanaka.senses], ["たなか", ["surname", "place"], []]);
  assert.deepEqual(dict.lookup("田中", "やまだ"), []);
  // 東京 and 雨 are names too, but the dictionary explains them.
  for (const word of ["東京", "雨"]) assert.ok(dict.lookup(word)[0].senses.length, word);
  // A name can take several tokens, unless they are words with hiragana between them.
  assert.deepEqual(words("|能登/のと 半島/はんとう で").map(([s]) => s), ["能登半島", "で"]);
  assert.deepEqual(words("|丘/おか の |上/うえ").map(([s]) => s), ["丘", "の", "上"]);
  // Nothing in the list: still nothing, not the nearest name.
  assert.equal(words("|田中/やまだ")[0][1], undefined);
});
