const test = require("node:test");
const assert = require("node:assert/strict");
const { computePhrases } = require("../shared/pitch.js");
const { speechParts } = require("../shared/speech.js");

const split = (pron) => (/^sil|^sp/.test(pron) ? null : pron.match(/.[ゃゅょぁぃぅぇぉゎ]?/gu));
const line = (rows) => rows.map(([surface, parts]) =>
  ({ surface, parts: parts.map(([pron, start, accentType]) => ({ phraseStart: !!start, accentType, moras: split(pron) })) }));
const recorded = (name) => {
  const all = require(`./fixtures/${name}.json`);
  return new Map((Array.isArray(all) ? all : Object.entries(all)).map(([text, rows]) => [text, line(rows)]));
};
const mark = (surface) => [surface, [["sil-m", 0, 0]]];

test("sounds from the pronunciation model, pitch from what is shown", () => {
  const shown = line([["東京", [["とうきょう", 1, 0]]], ["は", [["は", 0, 0]]], mark("。")]);
  const prons = line([["東京", [["とーきょー", 1, 1]]], ["は", [["わ", 0, 0]]], mark("。")]);
  assert.deepEqual(speechParts(shown, prons), [{ text: "東京は。", reading: "とーきょーわ" }]);
});

test("falls, phrases, pauses; one part per sentence, with what closes it", () => {
  const tokens = line([mark("「"), ["箸", [["はし", 1, 1]]], ["を", [["お", 0, 0]]], mark("、"), ["橋", [["はし", 1, 2]]], ["で", [["で", 0, 0]]],
    ["持つ", [["もつ", 1, 1]]], mark("。"), mark("」"), ["端", [["はし", 1, 0]]], mark("？")]);
  assert.deepEqual(speechParts(tokens, tokens),
    [{ text: "「箸を、橋で持つ。」", reading: "は'しお_はし'で/も'つ" }, { text: "端？", reading: "はし" }]);
});

test("another number of morae: the pronunciation model as it is", () => {
  const shown = line([["行く", [["いく", 1, 0]]]]), prons = line([["行く", [["ゆいく", 1, 2]]]]);
  assert.deepEqual(speechParts(shown, prons), [{ text: "行く", reading: "ゆい'く" }]);
});

test("nothing to say: nothing", () => {
  assert.deepEqual(speechParts([], []), []);
  assert.deepEqual(speechParts(line([mark("。")]), line([mark("。")])), []);
});

test("recorded sentences: the voice is given the pitch the page draws, in both modes", async (t) => {
  let layer1;
  try { ({ layer1 } = await import("chibi-runtime/tts")); }
  catch { t.skip("chibi-runtime is missing: run `npm install`"); return; }
  const prons = recorded("tokens-prons");
  let followed = 0, all = 0;
  for (const shown of [recorded("tokens"), prons]) for (const [text, tokens] of shown) {
    const want = computePhrases(tokens).flatMap((phrase) => phrase.pitch || []).join("");
    const got = speechParts(tokens, prons.get(text)).flatMap((part) => {
      const { symbols, pitch } = layer1(part.reading, { sentence: part.text });
      return symbols.flatMap((s, i) => (/^([aiueoN]|cl)$/.test(s) ? [pitch[i] === 1 ? "L" : "H"] : []));
    }).join("");
    all++;
    if (got === want) followed++;
    else assert.notEqual(got.length, want.length, text); // only where the morae do not match
  }
  t.diagnostic(`${followed} of ${all} as drawn`);
  assert.ok(followed >= all - 2, `${followed} of ${all}`);
});
