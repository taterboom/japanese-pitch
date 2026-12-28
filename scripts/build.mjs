// Build dist/, the folder deployed to japanese-pitch.44san.com. Runs after
// `vite build`, which has emptied dist/ and written the glass layer into it.
//
// dist/index.html        web/index.html with its local <link rel="stylesheet"> and
//                        <script src> inlined.
// dist/assets/main-*     the glass layer (web/glass/, built by Vite): one module and
//                        one stylesheet, linked from index.html. The page works
//                        without them.
// dist/engine-worker.js, dist/mecari-<version>/    the pinned Mecari engine and models
// dist/dict-worker.js, dist/lexicon-<hash>.gz      the dictionary, made by `npm run data`
// dist/*.png, *.svg, *.xml                       web/public/: icons, link preview, sitemap
//
// The dictionary is optional: without data/lexicon.gz the page is built with
// readings and pitch only.
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { RELEASE_TAG, VERSION } from "./mecari-files.mjs";
import { kb, read, root, writeDictionary, writeEngine } from "./parts.mjs";

// The extension's page in the Chrome Web Store (listed 2026-12-27). By id alone, so the
// address outlives a rename; the links add utm_* to it, which the store's dashboard counts
// page views by. STORE_URL="" builds the page without any mention of the extension.
const STORE_URL = process.env.STORE_URL ?? "https://chromewebstore.google.com/detail/hiecldlimjakmplamenejakedjdgbahh";

const dist = resolve(root, "dist");
const icons = resolve(root, "web/public");

const config = {
  engine: await writeEngine(dist, `mecari-${VERSION}/`, {
    part: 20 * 1024 * 1024, // Cloudflare takes files up to 25 MiB
    // Mecari's demo site serves the same models, but only ever its latest release.
    upstream: { base: "https://google.github.io/mecari/models/", tag: RELEASE_TAG },
    cache: "44san-mecari-v1", // keep: changing it re-downloads ~30 MB for every returning visitor
  }),
  dict: writeDictionary(dist, { cache: "44san-lexicon-v1" }),
};

const statics = readdirSync(icons);
for (const name of statics) copyFileSync(resolve(icons, name), resolve(dist, name));

let html = readFileSync(resolve(root, "web/index.html"), "utf8");
html = STORE_URL
  ? html.replaceAll("__STORE_URL__", STORE_URL).replaceAll("__CAT__", () => readFileSync(resolve(icons, "favicon.svg"), "utf8").trim())
  : html.replace(/ *<!-- extension\b[\s\S]*?<!-- \/extension -->\n/g, "");
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => `<style>\n${read("web/" + href)}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) =>
  (src === "app.js" ? `<script>window.PITCHLAB = ${JSON.stringify(config)};</script>\n` : "") +
  `<script>\n${read("web/" + src).replace(/<\/script/gi, "<\\/script")}\n</script>`);

const leftover = [...html.matchAll(/(?:src|href)="(?!https?:|#|mailto:)([^"]+)"/g)].map((x) => x[1])
  .filter((ref) => !statics.includes(ref));
if (leftover.length) throw new Error("unresolved local refs: " + leftover.join(", "));

// The glass layer, as Vite named it.
const manifestPath = resolve(dist, ".vite/manifest.json");
if (existsSync(manifestPath)) {
  const entry = JSON.parse(readFileSync(manifestPath, "utf8"))["main.tsx"];
  const tags = (entry.css || []).map((href) => `<link rel="stylesheet" href="${href}">`)
    .concat(`<script type="module" src="${entry.file}"></script>`).join("\n");
  html = html.replace("</head>", tags + "\n</head>");
  rmSync(resolve(dist, ".vite"), { recursive: true });
} else {
  console.warn("No glass layer in dist/: run `vite build` first (npm run build does). Building the plain page.");
}

writeFileSync(resolve(dist, "index.html"), html);
console.log(`dist/index.html ${kb(Buffer.byteLength(html))}`);
