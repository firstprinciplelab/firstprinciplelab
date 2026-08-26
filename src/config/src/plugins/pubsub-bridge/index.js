'use strict';

// Publish normalized events to a bus; optionally subscribe to patches.
export default function pubsubBridge(bus, opts) {
  const o = opts || {};
  const topic = (o.topicPrefix || 'cfg.').replace(/\.?$/, '.'); // ensure trailing dot once
  const allowSet = o.allowSet === true; // whether to apply inbound patches

  // Optional: redact outgoing payloads
  const redact = typeof o.redact === 'function'
    ? o.redact
    : function passthrough(_k, v) { return v; };

  return {
    name: 'pubsub-bridge',
    // ConfigService.use() accepts bundles with `hooks: []`
    hooks: [{
      // first publish on boot (compiled snapshot)
      afterCompile({ snapshot }) {
        try { bus.publish(topic + 'snapshot', redact('snapshot', snapshot)); } catch (_) {}
      },
      // then publish diffs on every reload
      onReloadComplete({ diff }) {
        try { bus.publish(topic + 'diff', redact('diff', diff)); } catch (_) {}
      }
    }],
    // optional inbound patches (publishers send {op,path,value})
    enableInbound(topicName) {
      const t = typeof topicName === 'string' ? topicName : (topic + 'patch');
      const self = this;
      const sid = bus.subscribe(t, function onPatch(rec, _ctx) {
        try {
          if (!allowSet || !rec || typeof rec !== 'object') { return; }
          // shape: { op:'set'|'merge'|'delete', path, value }
          const svc = self._service || self; // allow binding via .bind config function
          if (!svc || typeof svc.set !== 'function') { return; }
          if (rec.op === 'set' && typeof rec.path === 'string') { svc.set(rec.path, rec.value); }
          // For 'merge' or 'delete', extend here if needed.
        } catch (_) {}
      });
      return sid;
    }
  };
};


