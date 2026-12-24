// What the site and the extension have in common: the two workers, and the engine's config.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ALIGNER, ENGINE, MODELS, SHA256, mecariFile } from "./mecari-files.mjs";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const read = (rel) => readFileSync(resolve(root, rel), "utf8").trimEnd();
export const kb = (n) => (n / 1024).toFixed(1) + " KB";

const join = (...files) => files.map(read).join("\n\n") + "\n";

/** Engine worker, engine and models into `out`/`base`. Files over `part` bytes are cut up. */
export async function writeEngine(out, base, { part = Infinity, upstream = null, cache = null } = {}) {
  mkdirSync(resolve(out, base), { recursive: true });
  writeFileSync(resolve(out, "engine-worker.js"), join("shared/rpc.js", "shared/engine.js", "shared/engine-worker.js"));
  for (const name of ENGINE) writeFileSync(resolve(out, base, name), (await mecariFile(name)).bytes);
  const files = {};
  for (const [what, name] of Object.entries({ aligner: ALIGNER, ...MODELS })) {
    const { bytes } = await mecariFile(name);
    const cut = bytes.length > part;
    const parts = [];
    for (let at = 0; at < bytes.length; at += part) {
      parts.push(cut ? `${name}.${parts.length}` : name);
      writeFileSync(resolve(out, base, parts.at(-1)), bytes.subarray(at, at + part));
    }
    files[what] = { name, parts, bytes: bytes.length, sha256: SHA256[name] };
  }
  return { worker: "engine-worker.js", base, script: ENGINE[0], files, upstream, cache };
}

/** Dictionary worker and pack into `out`, or null if the pack was not made (npm run data). */
export function writeDictionary(out, { cache = null } = {}) {
  const pack = resolve(root, "data/lexicon.gz"), about = resolve(root, "data/lexicon.json");
  if (!existsSync(pack) || !existsSync(about)) {
    console.warn("data/lexicon.gz not found: building without the dictionary. Run `npm run data` first to include it.");
    return null;
  }
  const meta = JSON.parse(readFileSync(about, "utf8"));
  const lexicon = `lexicon-${meta.sha256.slice(0, 8)}.gz`;
  copyFileSync(pack, resolve(out, lexicon));
  writeFileSync(resolve(out, "dict-worker.js"),
    join("shared/rpc.js", "shared/vendor/deinflect.js", "shared/lookup.js", "shared/dict-worker.js"));
  console.log(`${lexicon} ${(meta.gzip / 1e6).toFixed(1)} MB (JMdict ${meta.jmdict})`);
  return { worker: "dict-worker.js", lexicon, lexiconBytes: meta.gzip, cache };
}
