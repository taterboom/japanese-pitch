// Build dist-extension/, the unpacked browser extension (Chrome, Edge). Runs after
// `vite build --outDir ../../dist-extension`, which has emptied it and written the glass layer.
//
// Everything is in the package: code, engine, both models, dictionary. The manifest's
// content security policy allows no other source, so the extension cannot go online.
// --zip also writes pitch-lab-extension-<version>.zip, the file for the stores.
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { read, root, writeDictionary, writeEngine } from "./parts.mjs";
import { writeVoice } from "./voice.mjs";

const out = resolve(root, "dist-extension");
const put = (name, text) => writeFileSync(resolve(out, name), text);

cpSync(resolve(root, "extension"), out, { recursive: true, filter: (path) => !path.endsWith(".DS_Store") });
for (const name of ["web/style.css", "web/i18n.js", "web/labels.js", "web/app.js", "shared/rpc.js", "shared/pitch.js", "shared/speech.js"]) {
  copyFileSync(resolve(root, name), resolve(out, name.split("/").pop()));
}

const dict = writeDictionary(out);
if (!dict) throw new Error("the extension needs the dictionary");
const config = { engine: await writeEngine(out, "mecari/"), dict, voice: await writeVoice(out), bundled: true, inline: true };
put("config.js", `window.PITCHLAB = ${JSON.stringify(config)};\n`);

const entry = JSON.parse(readFileSync(resolve(out, ".vite/manifest.json"), "utf8"))["main.tsx"];
const glass = (entry.css || []).map((href) => `<link rel="stylesheet" href="${href}">`)
  .concat(`<script type="module" src="${entry.file}"></script>`).join("\n");
const notices = read("web/index.html").match(/^ *<p lang="en">.*<\/p>$/gm);
if (!notices || notices.length < 6) throw new Error("the notices in web/index.html were not found");
function page(name, ...marks) {
  let html = read("extension/" + name);
  for (const [mark, text] of [[/<\/head>/, glass + "\n</head>"], ...marks]) {
    if (!mark.test(html)) throw new Error(name + ": missing " + mark);
    html = html.replace(mark, () => text);
  }
  put(name, html + "\n");
}
page("panel.html");
page("history.html");
page("settings.html",
  [/ *<!-- NOTICES.*?-->/, notices.join("\n").replaceAll('<a href="http', '<a target="_blank" rel="noopener" href="http')],
  [/(?<=id="lexicon-link" href=")#notices/, dict.lexicon]);
rmSync(resolve(out, ".vite"), { recursive: true });

put("LICENSES.txt", [
  ["Mecari (engine and models) — not an official Google product", "vendor/mecari/LICENSE"],
  ["Libraries inside the Mecari engine", "vendor/mecari/THIRD_PARTY.txt"],
  ["@johnmorrisdotca/jisho (inflection rules)", "shared/vendor/jisho-LICENSE.txt"],
  ["chibi-tts (voice) and chibi-runtime", "node_modules/chibi-runtime/LICENSE"],
  ["Liquid Glass UI", "web/glass/liquid-glass/LICENSE"],
  ["React", "node_modules/react/LICENSE"],
  ["UI SDK", "node_modules/@ui-sdk/react/LICENSE"],
  ["Tailwind CSS", "node_modules/tailwindcss/LICENSE"],
].map(([name, file]) => `${"=".repeat(78)}\n${name}\n${"=".repeat(78)}\n\n${read(file)}\n`).join("\n") + `
${"=".repeat(78)}
Dictionary pack (${dict.lexicon})
${"=".repeat(78)}

JMdict and JMnedict (c) Electronic Dictionary Research and Development Group, used under the EDRDG licence
(https://www.edrdg.org/edrdg/licence.html). Chinese glosses (c) Tomoshi (Y1Z). The combined pack is
shared under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).
`);

// The icon beside a selection is drawn from its source: a page may refuse an image, not an element.
const icon = read("extension/icon.js");
if (!icon.includes('"__ICON__"')) throw new Error("icon.js: missing __ICON__");
put("icon.js", icon.replace('"__ICON__"', () => JSON.stringify(read("web/public/favicon.svg"))) + "\n");

const { version } = JSON.parse(read("extension/manifest.json"));
console.log(`dist-extension/ ${version}: ${execFileSync("du", ["-sh", out]).toString().split("\t")[0].trim()}`);
if (process.argv.includes("--zip")) {
  const zip = resolve(root, `pitch-lab-extension-${version}.zip`);
  rmSync(zip, { force: true });
  // Windows has no zip, but its own tar writes one (Git's tar, first on the PATH there, does not).
  if (process.platform === "win32") execFileSync(resolve(process.env.SystemRoot, "System32/tar.exe"), ["-a", "-cf", zip, ...readdirSync(out)], { cwd: out });
  else execFileSync("zip", ["-qr", "-X", zip, "."], { cwd: out });
  console.log(`${zip}: ${execFileSync("du", ["-h", zip]).toString().split("\t")[0].trim()}`);
}
