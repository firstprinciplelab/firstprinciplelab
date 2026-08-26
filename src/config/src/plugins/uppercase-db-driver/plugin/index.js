'use strict';

// Example installable plugin: uppercases db.driver at compile time
class UppercaseDbDriverPlugin {
  install(config) {
    // DX core exposes .use() to register a leaf transform (runs off hot path)
    config.use(function transformLeaf(value, ctx) {
      // ctx.path is like "db.driver"
      if (ctx && ctx.path === 'db.driver' && typeof value === 'string') {
        return value.toUpperCase();
      }
      return value;
    });

    // Optional: observe reloads (DX core is an EventEmitter)
    if (typeof config.on === 'function') {
      config.on('reloaded', function onReload(diff) {
        try { /* no-op or metrics */ } catch (_) {}
      });
    }
  }
}

export default UppercaseDbDriverPlugin;


