'use strict';
import crypto from "crypto";

// moved import for crypto

class HttpRemoteConfigPlugin {
  constructor(opts = {}, manager) {
    this.manager = manager;
    this.http = opts.http;                     // instance of HttpService
    this.sources = Array.isArray(opts.sources) ? opts.sources : []; // [{ name, url, type, headers?, intervalMs? }]
    this._timers = new Map();
    this._etags = new Map();
    this._since = new Map();
    this._closed = false;
  }

  install(manager) {
    if (!this.http || typeof this.http.get !== 'function') return;

    // activate each source
    for (const s of this.sources) {
      if (!s || !s.type || !s.url) continue;
      if (s.type === 'pull') this._startPull(s);
      else if (s.type === 'sse' && typeof this.http.fetchSSE === 'function') this._startSSE(s);
      else if (s.type === 'ndjson' && typeof this.http.fetchNDJSON === 'function') this._startNDJSON(s);
      // webhook mode is usually a separate server; see below createWebhook() helper
    }

    // expose close
    manager.on('close', () => this.close());
  }

  async _startPull(spec) {
    const run = async () => {
      if (this._closed) return;
      const headers = Object.assign({}, spec.headers || {});
      const et = this._etags.get(spec.name);
      const ims = this._since.get(spec.name);
      if (et) headers['if-none-match'] = et;
      if (ims) headers['if-modified-since'] = ims;

      try {
        const res = await this.http.get(spec.url, { headers });
        if (!res || (res.status !== 200 && res.status !== 304)) return;
        if (res.status === 304) return; // noop

        const etag = res.headers && (res.headers.etag || res.headers['ETag']);
        const lastmod = res.headers && (res.headers['last-modified'] || res.headers['Last-Modified']);
        if (etag) this._etags.set(spec.name, String(etag));
        if (lastmod) this._since.set(spec.name, String(lastmod));

        // Try parse as JSONC — your HttpService has JSONC stripping in fetchJSON; reuse if desired
        const { value } = await this.http.fetchJSON(spec.url, { headers });
        if (value && typeof value === 'object') {
          this._applyMerge(value, { source: { kind: 'http', name: spec.name } });
        }
      } catch (_) {/* ignore */}
    };
    await run();
    const iv = setInterval(run, typeof spec.intervalMs === 'number' ? spec.intervalMs : 30000);
    this._timers.set(spec.name, iv);
  }

  async _startSSE(spec) {
    const ctrl = this.http.fetchSSE(spec.url, {
      onMessage: (evt) => {
        try {
          const rec = JSON.parse(evt.data);
          this._applyRecord(rec, { source: { kind: 'sse', name: spec.name, id: evt.id || null } });
        } catch (_) {}
      }
    }, { headers: spec.headers || {} });
    this._timers.set(spec.name, ctrl); // store controller to close later
  }

  async _startNDJSON(spec) {
    await this.http.fetchNDJSON(spec.url, (obj) => {
      this._applyRecord(obj, { source: { kind: 'ndjson', name: spec.name } });
    }, { headers: spec.headers || {} });
  }

  _applyRecord(rec, meta) {
    if (!rec || typeof rec !== 'object') return;
    if (rec.op === 'set' && typeof rec.path === 'string') {
      if (typeof this.manager.set === 'function') this.manager.set(rec.path, rec.value, { scope: 'runtime' });
    } else if (rec.op === 'merge' && rec.value && typeof this.manager.merge === 'function') {
      this.manager.merge(rec.value, { scope: 'runtime' });
    } else if (rec.op === 'delete' && typeof rec.path === 'string' && typeof this.manager.del === 'function') {
      this.manager.del(rec.path, { scope: 'runtime' });
    } else if (rec.value && typeof this.manager.merge === 'function') {
      // bare object -> treat as merge object
      this.manager.merge(rec.value, { scope: 'runtime' });
    }
  }

  _applyMerge(obj, meta) {
    if (obj && typeof obj === 'object' && typeof this.manager.merge === 'function') {
      this.manager.merge(obj, { scope: 'runtime' });
    }
  }

  createWebhook(serverOpts) {
    // If you need: return this.http.createWebhookServer({ ...serverOpts });
    // Handlers should validate HMAC/Ed25519 and call this._applyRecord(...)
    return this.http.createWebhookServer(serverOpts || {});
  }

  close() {
    this._closed = true;
    // stop pull intervals
    for (const id of this._timers.values()) {
      if (typeof id === 'object' && typeof id.close === 'function') { try { id.close(); } catch (_) {} }
      else { clearInterval(id); }
    }
    this._timers.clear();
  }
}

export default HttpRemoteConfigPlugin;


