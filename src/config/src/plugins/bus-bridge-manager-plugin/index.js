'use strict';

// Bridge: PubSub -> ConfigManager (write side)
class BusBridgeManagerPlugin {
  constructor(opts = {}) {
    this.topic = typeof opts.topic === 'string' ? opts.topic : 'cfg.patch';
    this.pubsub = opts.pubsub || null;
    this.sid = null;
  }

  // Called by ConfigManager.use(plugin)
  install(manager /*, opts */) {
    if (!this.pubsub) {
      manager.logger('BusBridgeManagerPlugin requires a PubSubService instance', 'warn');
      return;
    }
    // subscribe to NDJSON-like patch messages or plain objects
    this.sid = this.pubsub.subscribe(this.topic, (patch) => {
      try {
        if (!patch || typeof patch !== 'object') return;
        const op = patch.op || 'merge';
        if (op === 'set') manager.set(patch.path, patch.value, { scope: patch.scope || 'runtime' });
        else if (op === 'delete') manager.del(patch.path, { scope: patch.scope || 'runtime' });
        else manager.merge(patch.value, { scope: patch.scope || 'runtime' }); // op === 'merge'
      } catch (e) {
        try { manager.emit('source:error', { source: 'pubsub', error: e }); } catch (_) {}
      }
    });

    manager.logger(`[bus-bridge] subscribed to "${this.topic}"`, 'info');
  }

  stop(manager) {
    if (this.pubsub && this.sid) {
      try { this.pubsub.unsubscribe(this.sid); } catch (_) {}
      this.sid = null;
      manager.logger('[bus-bridge] unsubscribed', 'info');
    }
  }
}

export default BusBridgeManagerPlugin;


