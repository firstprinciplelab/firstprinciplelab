'use strict';


// src/submodules/services/pub-sub-service/adapters/worker.js

// Bridge over worker_threads MessagePort
// Usage: bus.use(require('./adapters/worker')(port))

export default function WorkerAdapterFactory(port, name) {
  return function WorkerAdapter(bus) {
    const adapterName = name || 'worker';
    if (port && typeof port.on === 'function') {
      port.on('message', function onMsg(m) {
        if (m && m._ps === 1 && m.msg) {
          bus._routeExternal(m.msg, adapterName);
        }
      });
    }
    return {
      name: adapterName,
      publish: function publish(msg) {
        if (port && typeof port.postMessage === 'function') {
          try {
            port.postMessage({ _ps: 1, msg: msg });
          } catch (e) {
            // ignore failed cross-post
          }
        }
      },
      subscribe: function subscribe() {},
      unsubscribe: function unsubscribe() {},
      close: function close() {
        try { if (typeof port.close === 'function') { port.close(); } } catch (e) {}
      }
    };
  };
};


