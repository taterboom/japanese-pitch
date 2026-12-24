/*
 * Dictionary worker, for the site and the extension. Built as shared/rpc.js +
 * shared/vendor/deinflect.js + shared/lookup.js + this file.
 * Only the dictionary lives here: readings and pitch keep working if this worker, the
 * download or DecompressionStream is unavailable.
 *
 * calls   load(url, cacheName | null)   download (cache first), unpack and index the pack, once
 *         segment(lines)                lines: one token list per sentence -> its words
 * events  {event:"progress", got, total, cached} | {event:"opening"}
 */
var dict = null;
var opening = null;

async function download(url, cacheName) {
  var cache = null, res = null;
  try {
    if (cacheName) { cache = await caches.open(cacheName); res = await cache.match(url); }
  } catch (e) { /* no Cache API: plain fetch */ }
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
    postMessage({ event: "progress", got: got, total: total, cached: cached });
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

rpcServe(self, {
  load: function (url, cacheName) {
    if (!opening) {
      opening = (async function () {
        var blob = await download(url, cacheName);
        postMessage({ event: "opening" });
        dict = openLexicon(await unpack(blob));
      })().catch(function (e) { opening = null; throw e; });
    }
    return opening;
  },
  segment: function (lines) {
    return lines.map(function (tokens) { return dict.segment(tokens); });
  }
});
