/*
 * The extension's own voice, chibi-tts, in a worker. Built as shared/rpc.js + this file, a module.
 * It only says what it is given: the reading and the pitch come from the page (shared/speech.js),
 * so chibi-tts's own reader, chibi-yomi, is neither loaded nor in the package.
 *
 * calls   load(url)                      the model file, once
 *         speak(reading, text, voice)    one sentence -> {audio: Float32Array, sampleRate}
 */
import { layer1, limitPeak, load } from "./chibi/js/tts.mjs";

let opening = null, speaker = null;

function open(url) {
  opening ||= (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    speaker = await load(await res.arrayBuffer(), { reader: {} });
  })().catch((e) => { opening = null; throw e; });
  return opening;
}

// A sentence longer than the model takes is cut at the pause, or else the phrase, nearest its middle.
function cut(reading) {
  for (const mark of ["_", "/"]) {
    const places = [...reading].flatMap((c, i) => (c === mark ? [i] : []));
    const middle = reading.length / 2;
    if (places.length) return places.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a));
  }
  throw new Error("too long to say in one breath: " + reading);
}
function clips(reading, text, voice) {
  const { symbols, pitch } = layer1(reading, { sentence: text });
  const { ids, stress, unknown } = speaker.frontend.fromLayer1(symbols, pitch, speaker.pitchValues);
  if (unknown.length) throw new Error("sounds the voice does not have: " + unknown.join(" "));
  if (ids.length <= speaker.maxTokens - 12) return [speaker.synthesize({ sentence: text, ids, stress }, { voice })];
  const at = cut(reading);
  return [...clips(reading.slice(0, at), "、", voice), ...clips(reading.slice(at + 1), text, voice)];
}

rpcServe(self, {
  load: open,
  speak(reading, text, voice) {
    const all = clips(reading, text, voice);
    const audio = new Float32Array(all.reduce((sum, clip) => sum + clip.length, 0));
    let at = 0;
    for (const clip of all) { audio.set(clip, at); at += clip.length; }
    limitPeak(audio);
    return { audio, sampleRate: speaker.sampleRate };
  },
});
