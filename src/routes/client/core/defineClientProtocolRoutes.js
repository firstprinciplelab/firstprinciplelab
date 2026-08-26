'use strict';

export function defineClientProtocolRoutes(builder, options = {}) {
  if (typeof builder !== 'function') throw new TypeError('Client protocol route builder must be a function.');
  return Object.freeze({
    name: options.name || null,
    protocol: options.protocol || null,
    install(router) { return builder(router); },
  });
}

export default defineClientProtocolRoutes;
