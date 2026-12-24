/*
 * One engine worker and one dictionary worker for the whole browser. Panels connect with a
 * port named after the worker they want and speak shared/rpc.js over it; calls are passed on
 * under this page's own ids, and progress goes to every panel that is waiting for an answer.
 * With no panel open for a while, the page closes and gives its memory back.
 */
const IDLE = 10 * 60 * 1000;
const hosts = {};
let panels = 0, idle = null;

function host(url) {
  if (!hosts[url]) {
    const waiting = new Map(); // port -> how many of its calls are not answered yet
    const worker = new Worker(url);
    const call = rpcClient(worker, (event) => waiting.forEach((calls, port) => { if (calls) port.postMessage(event); }));
    hosts[url] = { waiting, call };
    // A worker that broke is replaced: its panels are let go, and get a new one when they call again.
    worker.addEventListener("error", () => {
      worker.terminate();
      delete hosts[url];
      [...waiting.keys()].forEach((port) => { port.disconnect(); left(port, waiting); });
    });
  }
  return hosts[url];
}
function left(port, waiting) {
  if (waiting.delete(port) && --panels === 0) idle = setTimeout(() => window.close(), IDLE);
}

chrome.runtime.onConnect.addListener((port) => {
  const { waiting, call } = host(port.name);
  waiting.set(port, 0);
  panels++;
  clearTimeout(idle);
  port.onDisconnect.addListener(() => left(port, waiting));
  port.onMessage.addListener((message) => {
    const answer = (reply) => {
      if (!waiting.has(port)) return;
      waiting.set(port, waiting.get(port) - 1);
      port.postMessage({ id: message.id, ...reply });
    };
    waiting.set(port, waiting.get(port) + 1);
    call(message.call, ...message.args).then(
      (result) => answer({ result: result ?? null }), (error) => answer({ error: error.message }));
  });
});
