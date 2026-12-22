// Inline web/index.html's local <link rel="stylesheet"> and <script src> into
// one self-contained dist/index.html: the form deployed to japanese-pitch.44san.com.
// Remote URLs (the Mecari wrapper on google.github.io) are left as they are.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webDir = resolve(root, "web");
const isRemote = (u) => /^(https?:)?\/\//.test(u);
const read = (rel) => readFileSync(resolve(webDir, rel), "utf8").trimEnd();

let html = readFileSync(resolve(webDir, "index.html"), "utf8");
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) =>
  isRemote(href) ? m : `<style>\n${read(href)}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) =>
  isRemote(src) ? m : `<script>\n${read(src).replace(/<\/script/gi, "<\\/script")}\n</script>`);

const leftover = [...html.matchAll(/(?:src|href)="(?!https?:|#|mailto:)([^"]+)"/g)].map((x) => x[1]);
if (leftover.length) throw new Error("unresolved local refs: " + leftover.join(", "));

mkdirSync(resolve(root, "dist"), { recursive: true });
writeFileSync(resolve(root, "dist/index.html"), html);
console.log(`dist/index.html ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB`);
