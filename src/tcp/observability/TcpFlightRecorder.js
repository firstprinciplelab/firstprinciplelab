'use strict';

export class TcpFlightRecorder {
  constructor(options = {}) {
    this.limit = Math.max(1, Number(options.limit) || 256);
    this.maxMetaBytes = Math.max(128, Number(options.maxMetaBytes) || 16 * 1024);
    this.records = new Array(this.limit);
    this.cursor = 0; this.size = 0;
  }
  record(type, meta = null) {
    let safe = meta ?? null;
    try {
      const encoded = JSON.stringify(meta ?? null);
      const bytes = Buffer.byteLength(encoded);
      safe = bytes <= this.maxMetaBytes ? JSON.parse(encoded) : { truncated: true, bytes };
    } catch { safe = { unserializable: true }; }
    this.records[this.cursor] = { ts: Date.now(), type: String(type), meta: safe };
    this.cursor = (this.cursor + 1) % this.limit; this.size = Math.min(this.limit, this.size + 1);
  }
  snapshot() {
    const out = [];
    const start = (this.cursor - this.size + this.limit) % this.limit;
    for (let i = 0; i < this.size; i++) out.push(this.records[(start + i) % this.limit]);
    return out;
  }
  clear() { this.records.fill(undefined); this.cursor = 0; this.size = 0; }
}
export default TcpFlightRecorder;
