// The extension's voice: chibi-tts (Apache-2.0) and its runtime, without its reader. The runtime is
// pinned in package.json and package-lock.json, and its catalog pins the model by revision and
// SHA-256. The model is downloaded once into data/chibi/.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { read, root } from "./parts.mjs";

const runtime = resolve(root, "node_modules/chibi-runtime");
const FILES = ["js/tts.mjs", "js/layer1.mjs", "js/frontend.js", "js/load.mjs", "js/fetch.mjs", "js/catalog.mjs", "js/yomi.mjs",
  ...["relaxed", "simd"].flatMap((build) => [`dist/tts/web/${build}/chibi_tts.js`, `dist/tts/web/${build}/chibi_tts_bg.wasm`])];

async function model() {
  const { default: catalog } = await import(pathToFileURL(resolve(runtime, "js/catalog.mjs")));
  const { repository, revision, type, files } = catalog.models.find((m) => m.name === "chibi-tts");
  const { file, size, sha256 } = files.find((f) => f.type === type);
  const name = file.split("/").pop(), kept = resolve(root, "data/chibi", name);
  const good = (bytes) => bytes.length === size && createHash("sha256").update(bytes).digest("hex") === sha256;
  if (existsSync(kept) && good(readFileSync(kept))) return { name, bytes: readFileSync(kept) };
  const url = `https://huggingface.co/${repository}/resolve/${revision}/${file}`;
  console.log("Downloading", url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name} HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!good(bytes)) throw new Error("chibi-tts SHA-256 mismatch: " + name);
  mkdirSync(dirname(kept), { recursive: true });
  writeFileSync(kept, bytes);
  return { name, bytes };
}

/** Voice worker, runtime and model into `out`; returns what the page needs to know (PITCHLAB.voice). */
export async function writeVoice(out) {
  for (const file of FILES) cpSync(resolve(runtime, file), resolve(out, "chibi", file));
  const { name, bytes } = await model();
  writeFileSync(resolve(out, "chibi", name), bytes);
  writeFileSync(resolve(out, "voice-worker.js"), read("shared/rpc.js") + "\n\n" + read("shared/voice-worker.js") + "\n");
  console.log(`${name} ${(bytes.length / 1e6).toFixed(1)} MB`);
  return { worker: "voice-worker.js", model: "chibi/" + name, name: "yamato" };
}
