'use strict';
// src/submodules/config-manager/sources/webhook.js
export default function webhook(cm, http, spec) {
  const srv = http.createWebhookServer(Object.assign({ path: '/cfg/patch' }, spec));
  srv.on('patch', (rec) => {
    cm.write(Object.assign({}, rec, { _source:{ kind:'webhook', name: spec.name } }));
  });
  srv.on('error', (err) => cm.emit('source:error', { kind:'webhook', name:spec.name, error: err }));
  return { close() { try { srv.close(); } catch (_) {} } };
};


