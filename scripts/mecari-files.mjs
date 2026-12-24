// The one Mecari engine + model set everything here uses: the site, the extension, Node.
// Pinned by SHA-256. The engine is in vendor/mecari/ (upstream does not keep old builds);
// the models are release assets, downloaded once into data/mecari/.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const vendor = fileURLToPath(new URL("../vendor/mecari/", import.meta.url));
const cache = fileURLToPath(new URL("../data/mecari/", import.meta.url));
/** The models' release tag. The demo site says which one it serves in models/version.json. */
export const RELEASE_TAG = "models-20261223";
const RELEASE = `https://github.com/google/mecari/releases/download/${RELEASE_TAG}/`;

export const ENGINE = ["mecari_wasm_wrapper.js", "mecari_wasm_wrapper.wasm"];
export const ALIGNER = "mecari_pron_aligner.bin";
export const MODELS = { readings: "mecari_readings_pitch.bin", prons: "mecari_prons_pitch.bin" };
export const SHA256 = {
  "mecari_wasm_wrapper.js": "04709357ae5ae9154791927eaba222d10b12348ab5fd121afb0bb40d74581e76",
  "mecari_wasm_wrapper.wasm": "e013585be348090168d819dc746f496c511c9baa0c408fd1f2e4f166a3bd3930",
  "mecari_pron_aligner.bin": "f6a09e04b7f64de71424ea3ba7734a7b0a1ebd7dbe18495ff9d0befc42463918",
  "mecari_readings_pitch.bin": "dd09fba8916d40eff1c0690c7c7e76ed352d993841f28f48bd176e2d527f61ea",
  "mecari_prons_pitch.bin": "68955f7727927082857a9aa70e67cd40dfe916f0de6379a8996146db7a1031b9",
};
/** Names this set: a new engine or model is a new folder, so no visitor ever gets half of each. */
export const VERSION = createHash("sha256").update(Object.values(SHA256).join()).digest("hex").slice(0, 8);

export async function mecariFile(name) {
  const file = (ENGINE.includes(name) ? vendor : cache) + name;
  let bytes, fresh = false;
  if (existsSync(file)) bytes = readFileSync(file);
  else {
    console.error("Downloading", RELEASE + name);
    const res = await fetch(RELEASE + name);
    if (!res.ok) throw new Error(`${name} HTTP ${res.status}`);
    bytes = Buffer.from(await res.arrayBuffer());
    fresh = true;
  }
  if (createHash("sha256").update(bytes).digest("hex") !== SHA256[name]) throw new Error("Mecari SHA-256 mismatch: " + name);
  if (fresh) { mkdirSync(cache, { recursive: true }); writeFileSync(file, bytes); }
  return { file, bytes };
}
