// The one Mecari engine + model set everything here uses: the site, the extension, Node.
// Pinned by SHA-256. The engine is in vendor/mecari/ (upstream does not keep old builds);
// the models are release assets, downloaded once into data/mecari/.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const vendor = fileURLToPath(new URL("../vendor/mecari/", import.meta.url));
const cache = fileURLToPath(new URL("../data/mecari/", import.meta.url));
const RELEASE = "https://github.com/google/mecari/releases/download/models-20261217/";

export const ENGINE = ["mecari_wasm_wrapper.js", "mecari_wasm_wrapper.wasm"];
export const ALIGNER = "mecari_pron_aligner.bin";
export const MODELS = { readings: "mecari_readings_pitch.bin.xz", prons: "mecari_prons_pitch.bin.xz" };
const SHA256 = {
  "mecari_wasm_wrapper.js": "4d39ceed35a60c90e8109eaf127041b75f8feb3f65ac979aebe89725f73d2c0c",
  "mecari_wasm_wrapper.wasm": "f6267a77c62c29bf740e66d3fa2cad2df4f399ebc7ca741bdf81878c5daa7246",
  "mecari_pron_aligner.bin": "f6a09e04b7f64de71424ea3ba7734a7b0a1ebd7dbe18495ff9d0befc42463918",
  "mecari_readings_pitch.bin.xz": "6432854b18cd850b2f3108121c892c431891884235fb7aadbbc3155e015d7234",
  "mecari_prons_pitch.bin.xz": "661a8400f6e15a846ba435a8cb00023c32d87fa724ef3b0850cb06c93bcef3d8",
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
