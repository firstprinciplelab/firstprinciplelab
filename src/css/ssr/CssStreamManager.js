'use strict';

import { once } from 'node:events';

function escapeAttr(value){return String(value??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');}
function styleTag(entry, options = {}) { const nonce=options.nonce?` nonce="${escapeAttr(options.nonce)}"`:''; const media=entry.media?` media="${escapeAttr(entry.media)}"`:''; return `<style data-rn-css="${escapeAttr(entry.id)}" data-rn-css-hash="${escapeAttr(entry.hash||'')}"${media}${nonce}>${String(entry.cssText||'').replace(/<\/style/gi,'<\\/style')}</style>`; }

export class CssStreamManager {
  constructor(options = {}) { this.collector = options.collector; this.planner = options.planner || null; this.flushed = new Set(); this.metrics = options.metrics || null; }
  async flush(writer, options = {}) {
    if (!writer || typeof writer.write !== 'function') throw new TypeError('CSS streaming requires a writable response/stream.');
    const entries = options.roots && this.planner ? this.planner.plan(options.roots, options).sheets : this.collector?.list?.({ critical: options.critical });
    let count = 0, bytes = 0;
    for (const entry of entries || []) {
      if (!entry || this.flushed.has(entry.id)) continue;
      const chunk = styleTag(entry, options); const accepted = writer.write(chunk); this.flushed.add(entry.id); count++; bytes += Buffer.byteLength(chunk);
      if (accepted === false && typeof writer.once === 'function') await once(writer, 'drain');
    }
    this.metrics?.inc?.('stream_flush_total'); this.metrics?.observe?.('stream_bytes', bytes); return Object.freeze({ count, bytes, flushed: this.flushed.size });
  }
  async flushCritical(writer, options = {}) { return this.flush(writer, { ...options, critical: true }); }
  reset() { this.flushed.clear(); return this; }
  snapshot() { return Object.freeze({ flushed: this.flushed.size, ids: Object.freeze([...this.flushed]) }); }
}

export default CssStreamManager;
