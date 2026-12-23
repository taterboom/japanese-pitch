/*
 * Dictionary worker. scripts/build.mjs writes dist/dict-worker.js as
 * shared/vendor/deinflect.js + shared/lookup.js + this file.
 * Only the dictionary lives here: readings and pitch stay on the page and keep
 * working if this worker, the download or DecompressionStream is unavailable.
 *
 * in   {load: url}            download (cache first), unpack and index the pack
 *      {seq, lines:[tokens]}  group one sentence per line into words
 * out  {progress:{got, total, cached}} | {opening:true} | {ready:true}
 *      {seq, groups:[[group]]} | {error, seq}
 */
var dict = null;
var LEXICON_CACHE = "44san-lexicon-v1";

async function download(url) {
  var cache = null, res = null;
  try { cache = await caches.open(LEXICON_CACHE); res = await cache.match(url); } catch (e) { /* no Cache API: plain fetch */ }
  var cached = !!res;
  // The page URL may carry the sentence (?q=): never send it along as a referrer.
  if (!res) res = await fetch(url, { referrerPolicy: "no-referrer" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  var copy = !cached && cache ? res.clone() : null;
  var total = Number(res.headers.get("Content-Length")) || 0;
  var chunks = [], got = 0, reader = res.body.getReader();
  for (;;) {
    var step = await reader.read();
    if (step.done) break;
    chunks.push(step.value);
    got += step.value.byteLength;
    postMessage({ progress: { got: got, total: total, cached: cached } });
  }
  if (copy) {
    try {
      await cache.put(url, copy);
      // The pack's name carries its hash: drop the packs of earlier releases.
      var current = new URL(url, location.href).href;
      for (var key of await cache.keys()) if (key.url !== current) await cache.delete(key);
    } catch (e) { /* quota: the pack is simply fetched again next time */ }
  }
  return new Blob(chunks);
}

async function unpack(blob) {
  // A server may already have undone the gzip (Content-Encoding): check the magic bytes.
  var head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  var stream = head[0] === 0x1f && head[1] === 0x8b
    ? blob.stream().pipeThrough(new DecompressionStream("gzip"))
    : blob.stream();
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

onmessage = async function (event) {
  var data = event.data;
  try {
    if (data.load) {
      var blob = await download(data.load);
      postMessage({ opening: true });
      dict = openLexicon(await unpack(blob));
      postMessage({ ready: true });
      return;
    }
    postMessage({ seq: data.seq, groups: data.lines.map(function (tokens) { return dict.segment(tokens); }) });
  } catch (error) {
    postMessage({ error: String(error && error.message || error), seq: data.seq });
  }
};
