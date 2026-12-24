/*
 * Calls to a worker as promises. The other side may be a Worker, or anything else with
 * postMessage and onmessage: the extension puts a chrome.runtime port behind the same two.
 *
 * call   {id, call, args}      reply  {id, result} | {id, error}
 * event  {event, ...}          sent by the worker on its own, e.g. download progress
 */
function rpcClient(worker, onEvent) {
  var next = 1, waiting = new Map();
  worker.onmessage = function (message) {
    var data = message.data;
    if (data.event) { if (onEvent) onEvent(data); return; }
    var call = waiting.get(data.id);
    if (!call) return;
    waiting.delete(data.id);
    if (data.error !== undefined) call.reject(new Error(data.error));
    else call.resolve(data.result);
  };
  // The worker itself broke: nothing it was asked will be answered.
  worker.onerror = function (error) {
    waiting.forEach(function (call) { call.reject(new Error(error && error.message || "worker error")); });
    waiting.clear();
  };
  return function (call) {
    var args = Array.prototype.slice.call(arguments, 1);
    return new Promise(function (resolve, reject) {
      waiting.set(next, { resolve: resolve, reject: reject });
      worker.postMessage({ id: next++, call: call, args: args });
    });
  };
}

function rpcServe(scope, handlers) {
  scope.onmessage = async function (message) {
    var data = message.data;
    try { scope.postMessage({ id: data.id, result: await handlers[data.call].apply(null, data.args) }); }
    catch (error) { scope.postMessage({ id: data.id, error: String(error && error.message || error) }); }
  };
}
