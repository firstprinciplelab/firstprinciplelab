

'use strict';

// src/view/adapters/fastify.js

/**
 * Adapter for Fastify's @fastify/view
 * Usage: fastify.register(pointOfView, { engine: { raw: rawViewAdapter(view) } })
 */
export function rawViewAdapter(rawViewInstance) {
  return {
    compile: (template, options) => {
      // Fastify reads the file string *for* us and passes the string 'template'.
      // But RawNode View expects a *filename* to handle Caching & Includes efficiently.

      // CHALLENGE: Fastify loads the string; we want the filename to hit our Cache.
      // Fastify options usually contain 'filename'.

      const filePath = options.filename;

      // We return a function that renders the data
      return function (data) {
        // We ignore the pre-loaded 'template' string from Fastify
        // and let our Engine load/cache the file via the filePath.
        // This ensures @extends works correctly.
        return rawViewInstance.render(filePath, data);
      };
    }
  };
}


