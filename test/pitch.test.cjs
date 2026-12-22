const test = require("node:test");
const assert = require("node:assert/strict");
const { computePhrases } = require("../shared/pitch.js");

// Kana -> moras, good enough for tests (small kana attach to previous).
const splitMoras = (s) => s.match(/.[ゃゅょャュョァィゥェォ]?/g) || [];
const isSpecial = (s) => /^[、。！？\s]+$/.test(s);
const tok = (surface, parts) => ({ surface, parts });
const part = (pron, accentType, phraseStart = true) => ({ pron, accentType, phraseStart });
const pitchOf = (tokens) => computePhrases(tokens, splitMoras, isSpecial)
  .map((p) => (p.punct !== undefined ? p.punct : p.pitch.join("")));

test("橋[2] 箸[1] 端[0]: odaka, atamadaka, heiban", () => {
  assert.deepEqual(pitchOf([tok("橋", [part("はし", 2)])]), ["LH"]);
  assert.deepEqual(pitchOf([tok("箸", [part("はし", 1)])]), ["HL"]);
  assert.deepEqual(pitchOf([tok("端", [part("はし", 0)])]), ["LH"]);
});

test("downstep index points at the nucleus mora", () => {
  const [ph] = computePhrases([tok("日曜日", [part("にちようび", 3)])], splitMoras, isSpecial);
  assert.deepEqual(ph.moras, ["に", "ち", "よ", "う", "び"]);
  assert.equal(ph.downstepAt, 2);
  assert.equal(ph.pitch.join(""), "LHHLL");
});

test("non-phraseStart parts join the current phrase; only first nucleus counts", () => {
  const phrases = computePhrases([
    tok("雨", [part("あめ", 1)]),
    tok("が", [part("が", 0, false)]),
    tok("降る", [part("ふる", 1)]),
  ], splitMoras, isSpecial);
  assert.equal(phrases.length, 2);
  assert.deepEqual(phrases[0].moras, ["あ", "め", "が"]);
  assert.equal(phrases[0].pitch.join(""), "HLL");
});

test("youon stays one mora; punctuation breaks phrases", () => {
  assert.deepEqual(pitchOf([
    tok("東京", [part("とうきょう", 0)]),
    tok("、", [part("、", 0)]),
    tok("今日", [part("きょう", 1)]),
  ]), ["LHHH", "、", "HL"]);
});

test("accentType beyond the part's length clamps to its last mora", () => {
  const [ph] = computePhrases([tok("x", [part("あい", 5)])], splitMoras, isSpecial);
  assert.equal(ph.downstepAt, 1);
});
