'use strict';

import { redact } from '../support/index.js';

export class StorageProgressBroadcaster {
  constructor(options = {}) { this.wsResolver = options.wsResolver || (() => options.ws || null); this.liveResolver = options.liveResolver || (() => options.live || null); this.roomPrefix = options.roomPrefix || 'storage:'; }
  room(type, id) { return `${this.roomPrefix}${type}:${String(id)}`; }
  async broadcast(type, id, event, payload = {}) {
    const room = this.room(type, id);
    const safe = redact({ event, type, id, timestamp: new Date().toISOString(), ...payload });
    const ws = this.wsResolver();
    if (ws?.to) { ws.to(room).emit(event, safe); return { ok: true, transport: 'ws', room }; }
    if (ws?.broadcast) { await ws.broadcast(room, event, safe); return { ok: true, transport: 'ws', room }; }
    const live = this.liveResolver();
    if (live?.broadcast) { await live.broadcast(room, event, safe); return { ok: true, transport: 'live', room }; }
    return { ok: false, transport: null, room, reason: 'realtime unavailable' };
  }
}

export default StorageProgressBroadcaster;
