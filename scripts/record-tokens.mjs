// Record what the two real Mecari models (furigana and actual pronunciation) output for every sentence in
// test/fixtures/lookup-cases.json, so `npm test` can replay it without the
// 30 MB models. Re-run (`npm run record`) after adding a case or when the
// pinned model changes; a diff in tokens.json then shows what the model changed.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadMecari } from "./mecari-node.mjs";

const fixtures = fileURLToPath(new URL("../test/fixtures/", import.meta.url));
const { cases } = JSON.parse(readFileSync(fixtures + "lookup-cases.json", "utf8"));
const mecari = await loadMecari(["readings", "prons"]);
for (const [mode, file] of [["readings", "tokens.json"], ["prons", "tokens-prons.json"]]) {
  const lines = cases.map(({ text }) => {
    // [surface, [[pron, phraseStart, accentType], ...], leadingWhitespace?]
    const row = mecari.analyze(text, mode).map(t => {
      const unit = [t.surface, t.parts.map(p => [p.pron, +p.phraseStart, p.accentType])];
      if (t.leadingWhitespace) unit.push(t.leadingWhitespace);
      return unit;
    });
    return JSON.stringify(text) + ": " + JSON.stringify(row);
  });
  writeFileSync(fixtures + file, "{\n" + lines.join(",\n") + "\n}\n");
  console.log(`test/fixtures/${file}: ${lines.length} sentences`);
}
