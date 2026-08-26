'use strict';

// src/submodules/services/pub-sub-service/adapters/in-memory/index.js

export default function InMemoryAdapter(bus) {
  return {
    name: 'in-memory',
    publish: function publish(msg) { bus._routeLocal(msg); },
    subscribe: function subscribe() {},
    unsubscribe: function unsubscribe() {},
    close: function close() {}
  };
};


