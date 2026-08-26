'use strict';

class PubSubBridgePlugin {
  constructor(opts = {}, manager) {
    this.manager = manager;
    this.bus = opts.bus;
    this.topicBase = typeof opts.topicBase === 'string' ? opts.topicBase : 'config';
    this.ingest = opts.ingest !== false;  // default true; listen for incoming patches
    this.publish = opts.publish !== false; // default true; publish lifecycle events
  }

  install(manager) {
    if (!this.bus || typeof this.bus.publish !== 'function') return;

    // Publish lifecycle
    if (this.publish === true) {
      manager.on('configLoaded', () => {
        try { this.bus.publish(this.topicBase + '.change', { type: 'full' }); } catch (_) {}
      });
      manager.on('configReloaded', () => {
        try { this.bus.publish(this.topicBase + '.reload', { ts: Date.now() }); } catch (_) {}
      });
      manager.on('configLoadCompletedWithErrors', (e) => {
        try { this.bus.publish(this.topicBase + '.invalid', { errors: (e && e.errors) ? e.errors.length : 0 }); } catch (_) {}
      });
    }

    // Ingest patches (runtime only)
    if (this.ingest === true && typeof this.bus.subscribe === 'function') {
      this.bus.subscribe(this.topicBase + '.patch.*', (payload) => {
        // normalized record shape:
        // { op: 'set'|'merge'|'delete', path?: 'a.b', value?: any }
        try {
          if (payload && payload.op === 'set' && typeof payload.path === 'string') {
            // Prefer manager runtime set if available; else fallback to ConfigService (core) if exposed
            if (typeof manager.set === 'function') {
              manager.set(payload.path, payload.value, { scope: 'runtime' });
            } else if (manager.config && typeof manager.config.set === 'function') {
              manager.config.set(payload.path, payload.value);
            }
          } else if (payload && payload.op === 'merge' && payload.value && typeof manager.merge === 'function') {
            manager.merge(payload.value, { scope: 'runtime' });
          } else if (payload && payload.op === 'delete' && typeof payload.path === 'string' && typeof manager.del === 'function') {
            manager.del(payload.path, { scope: 'runtime' });
          }
        } catch (_) {/* no-throw */}
      });
    }
  }
}

export default PubSubBridgePlugin;


