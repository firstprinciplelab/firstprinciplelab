'use strict';
import { EventEmitter } from 'node:events';
import { TcpCapacityError } from '../../errors/TcpError.js';

export class StreamRegistry extends EventEmitter {
  constructor(options = {}) { super(); this.maxStreams = Math.max(1, Number(options.maxStreams) || 1024); this.streams = new Map(); this._seq = 0; }
  nextId() { do { this._seq = (this._seq + 1) >>> 0 || 1; } while (this.streams.has(this._seq)); return this._seq; }
  open(meta = {}) {
    if (this.streams.size >= this.maxStreams) throw new TcpCapacityError('Maximum V3 streams exceeded', { code: 'TCP_STREAM_CAPACITY' });
    const id = meta.id || this.nextId();
    const stream = { id, createdAt: Date.now(), state: 'open', meta: { ...meta } };
    this.streams.set(id, stream); this.emit('open', stream); return stream;
  }
  get(id) { return this.streams.get(Number(id)) || null; }
  close(id, reason = null) { const stream = this.streams.get(Number(id)); if (!stream) return false; stream.state = 'closed'; stream.closedAt = Date.now(); stream.reason = reason; this.streams.delete(Number(id)); this.emit('close', stream); return true; }
  cancel(id, reason = 'cancelled') { const stream = this.get(id); if (!stream) return false; stream.state = 'cancelled'; return this.close(id, reason); }
  closeAll(reason = 'registry_closed') { for (const id of Array.from(this.streams.keys())) this.close(id, reason); }
  snapshot() { return { active: this.streams.size, maxStreams: this.maxStreams, streams: Array.from(this.streams.values(), (s) => ({ ...s, meta: undefined })) }; }
}
export default StreamRegistry;
