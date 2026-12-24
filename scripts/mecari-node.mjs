// Run the real Mecari engine in Node. Used by the fixture recorder and, later, by anything
// else that needs the engine without a browser.
import { createRequire } from "node:module";
import { ALIGNER, ENGINE, MODELS, mecariFile } from "./mecari-files.mjs";

const require = createRequire(import.meta.url);
const { createMecari } = require("../shared/engine.js");

export async function loadMecari(modes = ["readings"]) {
  const [wrapper, wasm] = await Promise.all(ENGINE.map(mecariFile));
  // The Emscripten glue ignores wasmBinary: hand it the compiled module directly.
  const compiled = await WebAssembly.compile(wasm.bytes);
  const mod = await require(wrapper.file)({
    instantiateWasm(imports, ready) {
      ready(new WebAssembly.Instance(compiled, imports), compiled);
    }
  });
  const mecari = createMecari(mod);
  mecari.loadAligner((await mecariFile(ALIGNER)).bytes);
  for (const mode of modes) {
    const stream = mecari.modelStream(mode);
    try {
      stream.write((await mecariFile(MODELS[mode])).bytes);
    } catch (e) { stream.abort(); throw e; }
    stream.end();
  }
  return mecari;
}
