'use strict';
import * as __tmp_next from "../../submodules/config/pipeline/index.js";
// import { deepMerge } from "../../submodules/config/pipeline/index.js";

import {deepMerge}  from "../../submodules/config/pipeline/index.js";

// moved import for { deepMerge } // safe merge, replaces arrays
// If you prefer utils: const { deepMerge } = require('../submodules/utils');

export default function httpRemote(http, spec) {
  // spec: { url, type:'pull'|'sse'|'ndjson', namespace?:'remote', intervalMs?:30000, headers?, maxJSONBytes? }
  const s = Object.assign({ type: 'pull', namespace: 'remote', intervalMs: 30000 }, spec || {});
  let _timer = null;
  let _closeSSE = null;
  let _ndjsonActive = false;

  async function pullOnce(ctx) {
    const res = await http.fetchJSON(s.url, { headers: s.headers, maxJSONBytes: s.maxJSONBytes });
    const value = res && res.value;
    if (value && typeof value === 'object') {
      deepMerge(ctx.tree, { [s.namespace]: value });
    }
  }

  async function startSSE(self) {
    if (_closeSSE) { try { _closeSSE(); } catch (_) {} _closeSSE = null; }
    _closeSSE = http.fetchSSE(s.url, {
      onMessage: (ev) => {
        try {
          if (!ev || !ev.data) { return; }
          const rec = JSON.parse(ev.data);
          if (rec && typeof rec === 'object' && typeof rec.op === 'string') {
            // patch grammar: { op:'set'|'merge'|'delete', path, value }
            if (typeof self.set === 'function' && s.allowSet === true && rec.op === 'set') {
              self.set(rec.path, rec.value);
            }
          } else if (rec && typeof rec === 'object') {
            // whole-tree merge into namespace
            const ns = {}; ns[s.namespace] = rec;
           const next = deepMerge(self.snapshot(), ns);
            // republish atomically by reloading snapshot route if you expose one
            if (typeof self.loadSnapshot === 'function') self.loadSnapshot(next, self._service && self._service.options);
          }
        } catch (_) {}
      }
    }, { headers: s.headers });
  }

  async function runNDJSON(self) {
    if (_ndjsonActive) { return; }
    _ndjsonActive = true;
    try {
      await http.fetchNDJSON(s.url, (item) => {
        try {
          if (item && typeof item.op === 'string' && s.allowSet === true && typeof self.set === 'function') {
            if (item.op === 'set') { self.set(item.path, item.value); }
          }
        } catch (_) {}
      }, { headers: s.headers });
    } finally {
      _ndjsonActive = false;
    }
  }

  return {
    name: 'http-remote',
    hooks: [{
      // Merge remote payload before compile (on boot / reload)
      async beforeCompile({ tree }) {
        try {
          if (s.type === 'pull') {
            await pullOnce({ tree });
          }
        } catch (_) {}
      },
      async afterCompile({ snapshot }, { options }) {
        // Start continuous modes once (non-blocking)
        const self = this; // expecting to be bound to config callable via use()
        if (s.type === 'pull') {
          if (_timer === null && s.intervalMs > 0) {
            _timer = setInterval(() => { pullOnce({ tree: self._service ? self._service.snapshot() : {} }).catch(() => {}); }, s.intervalMs);
          }
        } else if (s.type === 'sse') {
          if (!_closeSSE) { startSSE(self).catch(() => {}); }
        } else if (s.type === 'ndjson') {
          if (!_ndjsonActive) { runNDJSON(self).catch(() => {}); }
        }
      }
    }],
    // Called by host to cleanup (optional)
    close() {
      if (_timer !== null) { clearInterval(_timer); _timer = null; }
      if (_closeSSE) { try { _closeSSE(); } catch (_) {} _closeSSE = null; }
    }
  };
};


