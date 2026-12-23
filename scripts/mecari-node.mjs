// Run the real Mecari engine in Node: the pinned demo build cached in data/mecari/.
// Used by the fixture recorder and, later, by anything else that needs the engine
// without a browser. Downloads on first use; every file is checked by SHA-256.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { createMecari } = require("../shared/engine.js");
const dir = fileURLToPath(new URL("../data/mecari/", import.meta.url));
const DEMO = "https://google.github.io/mecari/";
const FILES = {
  "mecari_wasm_wrapper.js": "4d39ceed35a60c90e8109eaf127041b75f8feb3f65ac979aebe89725f73d2c0c",
  "mecari_wasm_wrapper.wasm": "f6267a77c62c29bf740e66d3fa2cad2df4f399ebc7ca741bdf81878c5daa7246",
  "models/mecari_pron_aligner.bin": "f6a09e04b7f64de71424ea3ba7734a7b0a1ebd7dbe18495ff9d0befc42463918",
  "models/mecari_readings_pitch.bin.xz": "6432854b18cd850b2f3108121c892c431891884235fb7aadbbc3155e015d7234",
  "models/mecari_prons_pitch.bin.xz": "661a8400f6e15a846ba435a8cb00023c32d87fa724ef3b0850cb06c93bcef3d8"
};

async function asset(path) {
  const file = dir + path.split("/").pop();
  let bytes;
  if (existsSync(file)) bytes = readFileSync(file);
  else {
    console.error("Downloading", DEMO + path);
    const res = await fetch(DEMO + path);
    if (!res.ok) throw new Error(`${path} HTTP ${res.status}`);
    bytes = Buffer.from(await res.arrayBuffer());
  }
  if (createHash("sha256").update(bytes).digest("hex") !== FILES[path]) {
    throw new Error("Mecari SHA-256 mismatch: " + path);
  }
  if (!existsSync(file)) writeFileSync(file, bytes);
  return { file, bytes };
}

export async function loadMecari(modes = ["readings"]) {
  mkdirSync(dir, { recursive: true });
  const wrapper = await asset("mecari_wasm_wrapper.js");
  const wasm = await asset("mecari_wasm_wrapper.wasm");
  // The Emscripten glue ignores wasmBinary: hand it the compiled module directly.
  const compiled = await WebAssembly.compile(wasm.bytes);
  const mod = await require(wrapper.file)({
    instantiateWasm(imports, ready) {
      ready(new WebAssembly.Instance(compiled, imports), compiled);
    }
  });
  const mecari = createMecari(mod);
  mecari.loadAligner((await asset("models/mecari_pron_aligner.bin")).bytes);
  for (const mode of modes) {
    const stream = mecari.modelStream(mode);
    try {
      stream.write((await asset(`models/mecari_${mode}_pitch.bin.xz`)).bytes);
    } catch (e) { stream.abort(); throw e; }
    stream.end();
  }
  return mecari;
}
