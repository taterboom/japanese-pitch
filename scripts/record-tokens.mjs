// Record what the real Mecari reading model outputs for every sentence in
// test/fixtures/lookup-cases.json, so `npm test` can replay it without the
// 30 MB model. Re-run (`npm run record`) after adding a case or when the
// pinned model changes; a diff in tokens.json then shows what the model changed.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadMecari } from "./mecari-node.mjs";

const fixtures = fileURLToPath(new URL("../test/fixtures/", import.meta.url));
const { cases } = JSON.parse(readFileSync(fixtures + "lookup-cases.json", "utf8"));
const mecari = await loadMecari(["readings"]);
const tokens = {};
for (const { text } of cases) {
  // [surface, [[pron, phraseStart, accentType], ...], leadingWhitespace?]
  tokens[text] = mecari.analyze(text, "readings").map(t => {
    const row = [t.surface, t.parts.map(p => [p.pron, +p.phraseStart, p.accentType])];
    if (t.leadingWhitespace) row.push(t.leadingWhitespace);
    return row;
  });
}
const lines = Object.entries(tokens).map(([text, row]) => JSON.stringify(text) + ": " + JSON.stringify(row));
writeFileSync(fixtures + "tokens.json", "{\n" + lines.join(",\n") + "\n}\n");
console.log(`test/fixtures/tokens.json: ${lines.length} sentences`);
