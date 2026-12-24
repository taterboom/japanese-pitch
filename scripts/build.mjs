// Build dist/, the folder deployed to japanese-pitch.44san.com. Runs after
// `vite build`, which has emptied dist/ and written the glass layer into it.
//
// dist/index.html        web/index.html with its local <link rel="stylesheet"> and
//                        <script src> inlined.
// dist/mecari-<version>/ the pinned Mecari engine and models (scripts/mecari-files.mjs)
// dist/assets/main-*    the glass layer (web/glass/, built by Vite): one module and
//                        one stylesheet, linked from index.html. The page works
//                        without them.
// dist/*.png, *.svg      web/public/, the icons
// dist/dict-worker.js    shared/vendor/deinflect.js + shared/lookup.js + web/dict-worker.js
// dist/lexicon-<hash>.gz data/lexicon.gz, made by `npm run data`
//
// The dictionary is optional: without data/lexicon.gz the page is built with
// readings and pitch only.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ALIGNER, ENGINE, MODELS, VERSION, mecariFile } from "./mecari-files.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webDir = resolve(root, "web");
const dist = resolve(root, "dist");
const isRemote = (u) => /^(https?:)?\/\//.test(u);
const read = (rel) => readFileSync(resolve(webDir, rel), "utf8").trimEnd();
const kb = (n) => (n / 1024).toFixed(1) + " KB";

mkdirSync(dist, { recursive: true });
for (const name of readdirSync(dist)) {
  if (/^lexicon-.*\.gz$/.test(name) || name === "dict-worker.js") rmSync(resolve(dist, name));
}

// Cloudflare takes files up to 25 MiB and the readings model is a little over: models go up in
// parts, which the page feeds to the engine one after another.
const PART = 20 * 1024 * 1024;
const engine = { base: `mecari-${VERSION}/`, aligner: ALIGNER, models: {} };
mkdirSync(resolve(dist, engine.base), { recursive: true });
for (const name of [...ENGINE, ALIGNER]) writeFileSync(resolve(dist, engine.base, name), (await mecariFile(name)).bytes);
for (const [mode, name] of Object.entries(MODELS)) {
  const { bytes } = await mecariFile(name);
  const parts = [];
  for (let at = 0; at < bytes.length; at += PART) {
    parts.push(`${name}.${parts.length}`);
    writeFileSync(resolve(dist, engine.base, parts.at(-1)), bytes.subarray(at, at + PART));
  }
  engine.models[mode] = { file: name, parts, bytes: bytes.length };
}
console.log(`dist/${engine.base}`);

let assets = null;
const pack = resolve(root, "data/lexicon.gz");
if (existsSync(pack) && existsSync(resolve(root, "data/lexicon.json"))) {
  const meta = JSON.parse(readFileSync(resolve(root, "data/lexicon.json"), "utf8"));
  const name = `lexicon-${meta.sha256.slice(0, 8)}.gz`;
  copyFileSync(pack, resolve(dist, name));
  const worker = ["../shared/vendor/deinflect.js", "../shared/lookup.js", "dict-worker.js"].map(read).join("\n\n") + "\n";
  writeFileSync(resolve(dist, "dict-worker.js"), worker);
  assets = { worker: "dict-worker.js", lexicon: name, lexiconBytes: meta.gzip };
  console.log(`dist/dict-worker.js ${kb(Buffer.byteLength(worker))}`);
  console.log(`dist/${name} ${(meta.gzip / 1e6).toFixed(1)} MB (JMdict ${meta.jmdict})`);
} else {
  console.warn("data/lexicon.gz not found: building without the dictionary. Run `npm run data` first to include it.");
}

// Served as they are: the icons.
const statics = readdirSync(resolve(webDir, "public"));
for (const name of statics) copyFileSync(resolve(webDir, "public", name), resolve(dist, name));

let html = readFileSync(resolve(webDir, "index.html"), "utf8");
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) =>
  isRemote(href) ? m : `<style>\n${read(href)}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  // The engine finds its .wasm next to its own script, so it stays a file.
  if (src.startsWith("mecari/")) return m.replace("mecari/", engine.base);
  if (isRemote(src)) return m;
  const config = src !== "app.js" ? "" : `<script>window.PITCHLAB_ENGINE = ${JSON.stringify(engine)};` +
    `${assets ? ` window.PITCHLAB_ASSETS = ${JSON.stringify(assets)};` : ""}</script>\n`;
  return `${config}<script>\n${read(src).replace(/<\/script/gi, "<\\/script")}\n</script>`;
});

const leftover = [...html.matchAll(/(?:src|href)="(?!https?:|#|mailto:|mecari-)([^"]+)"/g)].map((x) => x[1]).filter((ref) => !statics.includes(ref));
if (leftover.length) throw new Error("unresolved local refs: " + leftover.join(", "));

// The glass layer, as Vite named it.
const manifestPath = resolve(dist, ".vite/manifest.json");
if (existsSync(manifestPath)) {
  const entry = JSON.parse(readFileSync(manifestPath, "utf8"))["main.tsx"];
  const tags = (entry.css || []).map((href) => `<link rel="stylesheet" href="${href}">`)
    .concat(`<script type="module" src="${entry.file}"></script>`).join("\n");
  html = html.replace("</head>", tags + "\n</head>");
  rmSync(resolve(dist, ".vite"), { recursive: true });
  console.log(`dist/${entry.file} ${kb(readFileSync(resolve(dist, entry.file)).length)}`);
} else {
  console.warn("No glass layer in dist/: run `vite build` first (npm run build does). Building the plain page.");
}

writeFileSync(resolve(dist, "index.html"), html);
console.log(`dist/index.html ${kb(Buffer.byteLength(html))}`);
