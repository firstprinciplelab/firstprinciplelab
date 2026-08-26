'use strict';
// src/submodules/config-manager/sources/http-sse.js
export default function httpSSE(cm, http, spec) {
  const ctrl = http.fetchSSE(spec.url, {
    onMessage(ev) {
      try {
        const rec = JSON.parse(ev.data);             // one record per event
        cm.write(Object.assign({}, rec, { _source:{ kind:'sse', name:spec.name } }));
      } catch (e) {
        cm.emit('source:error', { kind:'sse', name: spec.name, error: e });
      }
    },
    onError(err) { cm.emit('source:error', { kind:'sse', name: spec.name, error: err }); }
  }, { headers: spec.headers || {} });

  return { close() { try { ctrl.close(); } catch (_) {} } };
};


