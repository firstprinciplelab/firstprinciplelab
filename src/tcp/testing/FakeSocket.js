'use strict';

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';

/** Deterministic socket double for parser, queue, and lifecycle tests. */
export class FakeSocket extends EventEmitter {
  constructor(options = {}) {
    super();
    this.destroyed = false;
    this.writable = true;
    this.readable = true;
    this.writableLength = 0;
    this.remoteAddress = options.remoteAddress || '127.0.0.1';
    this.remotePort = options.remotePort || 50_000;
    this.localAddress = options.localAddress || '127.0.0.1';
    this.localPort = options.localPort || 7070;
    this.chunks = [];
    this.blocked = options.blocked === true;
    this.paused = false;
  }
  write(value) {
    if (this.destroyed) throw new Error('FAKE_SOCKET_DESTROYED');
    const chunk = Buffer.from(value);
    this.chunks.push(chunk);
    this.writableLength += chunk.length;
    return !this.blocked;
  }
  cork() {}
  uncork() {}
  pause() { this.paused = true; return this; }
  resume() { this.paused = false; return this; }
  setNoDelay() { return this; }
  setKeepAlive() { return this; }
  setTimeout() { return this; }
  ref() { return this; }
  unref() { return this; }
  release() { this.blocked = false; this.writableLength = 0; this.emit('drain'); }
  block() { this.blocked = true; }
  receive(chunk) { if (!this.paused && !this.destroyed) this.emit('data', Buffer.from(chunk)); }
  end() { if (this.destroyed) return; this.writable = false; this.emit('end'); this.destroy(); }
  destroy(error) { if (this.destroyed) return this; this.destroyed = true; this.writable = false; this.readable = false; if (error) this.emit('error', error); this.emit('close', !!error); return this; }
  output() { return Buffer.concat(this.chunks); }
}
export default FakeSocket;
