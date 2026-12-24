// Build data/lexicon.gz: JMdict (English) + Chinese glosses + JMnedict names, with a lookup index.
// Build-time only (Node 24, curl, tar). Nothing here runs in the browser.
//
// Sources, all CC BY-SA 4.0 and pinned by checksum:
//   JMdict, JMnedict / EDRDG via scriptin/jmdict-simplified      https://www.edrdg.org/edrdg/licence.html
//   Chinese glosses © Tomoshi (Y1Z), AI-assisted        https://github.com/tomoshi-app/tomoshi-dict-data
// The result is an adaptation and is shared under CC BY-SA 4.0 as well.
//
//   node scripts/dictionary.mjs            build
//   node scripts/dictionary.mjs --report   also print how the Chinese glosses were matched
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync,
  renameSync, rmSync, writeFileSync
} from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createZstdDecompress, gzipSync } from "node:zlib";

const data = fileURLToPath(new URL("../data/", import.meta.url));
const cache = data + "sources/";
mkdirSync(cache, { recursive: true });

const JMDICT = { repo: "scriptin/jmdict-simplified", tag: "3.6.2+20261221203755",
  file: "jmdict-eng-3.6.2+20261221203755.json.tgz", member: "jmdict-eng-3.6.2.json",
  sha256: "ac3fecb5dd2f9d0c6440cf8bb72046d5d3677f8380151ace52c213d70c43c481" };
const JMNEDICT = { repo: JMDICT.repo, tag: JMDICT.tag,
  file: "jmnedict-all-3.6.2+20261221203755.json.tgz", member: "jmnedict-all-3.6.2.json",
  sha256: "9f51ebfe784fcc7eb017e8d77b1b345fd86b18c93a456a6f60bba1980df4b041" };
const TOMOSHI = { repo: "tomoshi-app/tomoshi-dict-data", tag: "v2026-11-16",
  file: "tomoshi-dict-open.db.zst",
  sha256: "793d26a8963bff8b4dc39e83190d6f1608449f25aa5a8b5f9163c44e8c39b684" };

function snapshot({ repo, tag, file, sha256 }) {
  const path = cache + file;
  const valid = f => existsSync(f) && createHash("sha256").update(readFileSync(f)).digest("hex") === sha256;
  if (valid(path)) return path;
  const url = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(file)}`;
  const temp = path + "." + process.pid;
  try {
    console.log("Downloading", url);
    execFileSync("curl", ["-fsSL", "--retry", "3", "-o", temp, url], { stdio: "inherit" });
    if (!valid(temp)) throw Error("Snapshot checksum failed: " + url);
    renameSync(temp, path);
    return path;
  } finally {
    rmSync(temp, { force: true });
  }
}

const texts = items => items.map(item => item.text);
const glosses = (old, lang) => old.senses.map(s => texts(s.glosses.filter(g => g.lang === lang)));
const restrict = list => list.length === 1 && list[0] === "*" ? 0 : list;
const form = f => [f.text, +f.common, f.tags.length ? f.tags : 0];

const STOP = new Set(("the and for with from that this one ones etc esp not into out about something someone " +
  "being used often usu such than its one's oneself also some any are was has have had can may e.g i.e").split(" "));
const words = group => new Set(group.join(" ").toLowerCase().match(/[a-z][a-z'-]{2,}/g)?.filter(w => !STOP.has(w)) || []);
const shared = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };

// The two snapshots have different dates. An entry number is stable, but its
// senses can be reworded, inserted or removed in between, so a Chinese gloss is
// only carried over to a sense it demonstrably belongs to:
//   exact     the whole English gloss group is identical and unique on both sides
//   overlap   the senses share literal English glosses and are each other's only best match
//   position  same number of senses, every other match kept its position, and the
//             two senses at this position still share meaning-bearing English words
//             (two of them, or one when a gloss is only a word or two long: sharing
//             just "behavior" does not make "crazy behavior" the old "disgraceful behavior")
// A sense that passes none of these stays English-only. Spellings and readings are
// not compared: a newly listed variant (静か gaining 徐か) does not change a meaning.
const stats = { exact: 0, overlap: 0, position: 0, none: 0 };
const review = { overlap: [], position: [] }; // the inexact matches, for --report
function align(en, record) {
  const zh = en.map(() => []);
  if (!record) { stats.none += en.length; return { zh, ranked: 0 }; }
  const old = JSON.parse(record.data);
  const ranked = +old.kanji.concat(old.kana).some(f => f.priority.some(p => /^nf\d+$/.test(p)));
  const before = glosses(old, "eng"), chinese = glosses(old, "zho");
  const to = new Array(en.length).fill(-1), taken = new Set();
  const pair = (i, j, how) => {
    to[i] = j; taken.add(j); stats[how]++;
    review[how]?.push([old.id, en[i].join("; "), before[j].join("; "), chinese[j].join("；")]);
  };

  const oldKeys = before.map(g => JSON.stringify(g)), newKeys = en.map(g => JSON.stringify(g));
  newKeys.forEach((key, i) => {
    const j = oldKeys.indexOf(key);
    if (j >= 0 && j === oldKeys.lastIndexOf(key) && i === newKeys.lastIndexOf(key) && newKeys.indexOf(key) === i) pair(i, j, "exact");
  });

  const literal = (i, j) => en[i].filter(g => before[j].includes(g)).length;
  const best = (score, candidates) => {
    let top = 0, at = -1, tie = false;
    for (const k of candidates) {
      const s = score(k);
      if (s > top) { top = s; at = k; tie = false; } else if (s === top && s > 0) tie = true;
    }
    return tie ? -1 : at;
  };
  const freeOld = () => before.map((_, j) => j).filter(j => !taken.has(j));
  const freeNew = () => en.map((_, i) => i).filter(i => to[i] < 0);
  for (const i of freeNew()) {
    const j = best(k => literal(i, k), freeOld());
    if (j >= 0 && best(k => literal(k, j), freeNew()) === i) pair(i, j, "overlap");
  }

  if (en.length === before.length && to.every((j, i) => j < 0 || j === i)) {
    for (const i of freeNew()) {
      if (taken.has(i)) continue;
      const a = words(en[i]), b = words(before[i]), n = shared(a, b);
      if (n >= 2 || (n === 1 && Math.min(a.size, b.size) <= 2)) pair(i, i, "position");
    }
  }
  to.forEach((j, i) => { if (j >= 0) zh[i] = chinese[j].filter(t => t.trim()); else stats.none++; });
  return { zh, ranked, how: to };
}

const unpacked = source => JSON.parse(execFileSync("tar", ["-xOzf", snapshot(source), source.member], { maxBuffer: 512 * 1024 * 1024 }));

// Surnames, places, stations and given names: spelling -> its readings, each with what it
// can be the name of. Companies, works and whole persons are left out. So are names in
// hiragana: a piece of grammar the dictionary does not list (してるよ) looks just like one,
// and is far more common.
const NAMES = { surname: 1, place: 2, station: 4, given: 8, fem: 8, masc: 8 };
function nameRows() {
  const names = new Map();
  for (const word of unpacked(JMNEDICT).words) {
    const kinds = word.translation.flatMap(t => t.type).reduce((bits, type) => bits | (NAMES[type] || 0), 0);
    if (!kinds) continue;
    for (const { text } of word.kanji.length ? word.kanji : word.kana) {
      const key = text.normalize("NFKC");
      if (/^[ぁ-ゖー]+$/.test(key)) continue;
      if (!names.has(key)) names.set(key, new Map());
      const readings = names.get(key);
      for (const kana of word.kana) {
        if (word.kanji.length && !kana.appliesToKanji.some(k => k === "*" || k === text)) continue;
        readings.set(kana.text, readings.get(kana.text) | kinds);
      }
    }
  }
  return [...names.keys()].filter(key => names.get(key).size).sort()
    .map(key => JSON.stringify([key, ...[...names.get(key)].flat()]));
}

function pack(db) {
  const jm = unpacked(JMDICT);
  if (jm.languages.join() !== "eng" || jm.commonOnly) throw Error("Expected the full English JMdict");
  const query = db.prepare("SELECT data FROM entries WHERE id = ?");
  const lines = [], index = new Map();
  const count = { entries: 0, allChinese: 0, someChinese: 0, common: 0, commonFirstSenseEnglishOnly: 0 };
  for (const word of jm.words) {
    const en = word.sense.map(s => texts(s.gloss));
    const { zh, ranked } = align(en, query.get(word.id));
    count.entries++;
    if (zh.every(g => g.length)) count.allChinese++;
    else if (zh.some(g => g.length)) count.someChinese++;
    if (word.kanji.concat(word.kana).some(f => f.common)) {
      count.common++;
      if (!zh[0].length) count.commonFirstSenseEnglishOnly++;
    }
    const keys = new Set(word.kanji.concat(word.kana).map(f => f.text.normalize("NFKC")));
    for (const key of keys) {
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(lines.length);
    }
    lines.push(JSON.stringify([
      +word.id, word.kanji.map(form), word.kana.map(k => [...form(k), restrict(k.appliesToKanji)]),
      word.sense.map((s, i) => [
        s.partOfSpeech, restrict(s.appliesToKanji), restrict(s.appliesToKana),
        s.misc, s.field, en[i], zh[i]
      ]), ranked
    ]));
  }
  // Line 1: number of entries. Line 2: number of index keys. Line 3: number of names.
  // Then one JSON row per entry, then one row per key: the NFKC key followed by zero-based
  // entry numbers, then one row per name: the NFKC spelling followed by pairs of a reading
  // and its kinds (NAMES). Keys and names are each sorted by JS string order, so the
  // reader can binary-search without decoding all.
  const entries = lines.length;
  for (const key of [...index.keys()].sort()) lines.push(JSON.stringify([key, ...index.get(key)]));
  const names = nameRows();
  for (const name of names) lines.push(name);
  lines.unshift(entries, index.size, names.length);
  const bytes = Buffer.from(lines.join("\n") + "\n");
  const gzip = gzipSync(bytes, { level: 9 });
  const sha256 = createHash("sha256").update(gzip).digest("hex");
  writeFileSync(data + "lexicon.gz.tmp", gzip);
  renameSync(data + "lexicon.gz.tmp", data + "lexicon.gz");
  const meta = { jmdict: JMDICT.tag, jmnedict: JMNEDICT.tag, tomoshi: TOMOSHI.tag, ...count, keys: index.size, names: names.length,
    bytes: bytes.length, gzip: gzip.length, sha256 };
  writeFileSync(data + "lexicon.json", JSON.stringify(meta, null, 2) + "\n");
  console.log("data/lexicon.gz", meta);
  if (process.argv.includes("--report")) {
    console.log("Chinese gloss matching, per sense:", stats);
    // Print an evenly spaced sample of the inexact matches so a person can check them.
    for (const [how, list] of Object.entries(review)) {
      const step = Math.max(1, Math.floor(list.length / 30));
      console.log(`\n${how}: ${list.length} senses, every ${step}th shown as  new English | old English | Chinese`);
      for (let i = 0; i < list.length; i += step) console.log(" ", list[i].join("  |  "));
    }
  }
}

// The decompressed SQLite file is large and only needed while packing.
const sqlitePath = cache + "tomoshi-" + process.pid + ".db";
let db;
try {
  await pipeline(createReadStream(snapshot(TOMOSHI)), createZstdDecompress(), createWriteStream(sqlitePath));
  db = new DatabaseSync(sqlitePath, { readOnly: true });
  pack(db);
} finally {
  db?.close();
  rmSync(sqlitePath, { force: true });
}
