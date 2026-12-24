/*
 * The Mecari engine in a worker, for the site and the extension. Built as
 * shared/rpc.js + shared/engine.js + this file.
 *
 * calls   load(config, mode)      start the engine if needed, then get and open one model
 *         analyze(texts, mode)    one token list per text; waits for the model if it is on its way
 * events  {event:"progress", what, got, total, cached}   what: "aligner" | "readings" | "prons"
 *         {event:"starting", what}
 *
 * config  {base, script, files: {aligner, readings, prons}: {name, parts, bytes, sha256},
 *          upstream: {base, tag} | null, cache: name | null}
 *
 * Where a model comes from: this browser's cache; else Mecari's own site, if it serves the very
 * release the engine was pinned with; else the copy next to this page. The upstream site only
 * keeps its latest release, so it is asked which one that is first. Whatever the source, a file
 * is used only if its SHA-256 is the pinned one (on plain http browsers cannot tell: then only
 * our own copy is used). The engine itself is code, and always ours.
 */
var STALL = 10000; // give up on the upstream site after this long without a byte
var engine = null;
var opened = {}; // "aligner" | mode -> Promise
var upstreamHasIt = null;

async function openCache(config) {
  try { return config.cache ? await caches.open(config.cache) : null; } catch (e) { return null; }
}

async function matches(bytes, sha256) {
  if (!self.crypto || !crypto.subtle) return null; // plain http: cannot tell
  var sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(sum, function (b) { return b.toString(16).padStart(2, "0"); }).join("") === sha256;
}

// Read one file, served in one or more responses, into one array.
async function read(file, what, cached, responses, stall) {
  var bytes = new Uint8Array(file.bytes), got = 0;
  for (var get of responses) {
    var control = new AbortController();
    var timer = stall && setTimeout(function () { control.abort(); }, stall);
    try {
      var res = await get(control.signal);
      if (!res.ok) throw new Error("HTTP " + res.status);
      var reader = res.body.getReader();
      for (;;) {
        var step = await reader.read();
        if (step.done) break;
        if (stall) { clearTimeout(timer); timer = setTimeout(function () { control.abort(); }, stall); }
        bytes.set(step.value, got); // throws if there is more than there should be
        got += step.value.byteLength;
        postMessage({ event: "progress", what: what, got: got, total: file.bytes, cached: cached });
      }
    } finally { clearTimeout(timer); }
  }
  if (got !== file.bytes) throw new Error("incomplete: " + got + " of " + file.bytes + " bytes");
  return bytes;
}

function askUpstream(upstream) {
  if (!upstreamHasIt) {
    upstreamHasIt = (async function () {
      if (!self.crypto || !crypto.subtle) return false; // plain http: what comes from there could not be checked
      try {
        var res = await fetch(upstream.base + "version.json", { signal: AbortSignal.timeout(3000), referrerPolicy: "no-referrer" });
        return (await res.json()).version === upstream.tag;
      } catch (e) { return false; }
    })();
  }
  return upstreamHasIt;
}

async function getFile(config, what) {
  var file = config.files[what], key = config.base + file.name;
  var cache = await openCache(config);
  var hit = cache && await cache.match(key).catch(function () {});
  if (hit) {
    try {
      var kept = await read(file, what, true, [function () { return hit; }]);
      if (await matches(kept, file.sha256) !== false) return kept;
    } catch (e) { /* a damaged copy: get it again */ }
  }
  var bytes = null;
  if (config.upstream && await askUpstream(config.upstream)) {
    try {
      bytes = await read(file, what, false, [function (signal) {
        return fetch(config.upstream.base + file.name, { signal: signal, referrerPolicy: "no-referrer" });
      }], STALL);
      if (await matches(bytes, file.sha256) !== true) bytes = null;
    } catch (e) { bytes = null; }
  }
  if (!bytes) {
    bytes = await read(file, what, false, file.parts.map(function (part) {
      return function () { return fetch(config.base + part); };
    }));
    if (await matches(bytes, file.sha256) === false) throw new Error(file.name + ": wrong checksum");
  }
  if (cache) await cache.put(key, new Response(bytes)).catch(function () { /* quota */ });
  return bytes;
}

// Engine and models are upgraded together, under a new folder name: drop what earlier ones left.
async function dropOld(config) {
  var cache = await openCache(config);
  if (!cache) return;
  var current = new URL(config.base, location.href).href;
  for (var key of await cache.keys()) if (!key.url.startsWith(current)) await cache.delete(key);
}

// One attempt at a time per thing; a failed one may be tried again.
function once(what, start) {
  if (!opened[what]) opened[what] = start().catch(function (e) { delete opened[what]; throw e; });
  return opened[what];
}
function start(config) {
  return once("aligner", async function () {
    if (!engine) {
      importScripts(config.base + config.script);
      engine = createMecari(await loadMecariWasm({ locateFile: function (name) { return config.base + name; } }));
    }
    engine.loadAligner(await getFile(config, "aligner"));
  });
}

rpcServe(self, {
  load: function (config, mode) {
    return once(mode, async function () {
      await start(config);
      var bytes = await getFile(config, mode);
      postMessage({ event: "starting", what: mode });
      engine.loadModel(mode, bytes);
      dropOld(config).catch(function () {});
    });
  },
  analyze: async function (texts, mode) {
    if (!opened[mode]) throw new Error("model not loaded: " + mode);
    await opened[mode];
    return texts.map(function (text) { return engine.analyze(text, mode); });
  }
});
