'use strict';

// src/submodules/tcp/utils/WriteQueue.js
import { EventEmitter } from 'node:events';

export class WriteQueue extends EventEmitter {
  constructor(socket, options = {}) {
    super();
    this.socket = socket;

    this.maxQueueBytes = Number.isFinite(options.maxQueueBytes)
      ? options.maxQueueBytes
      : 16 * 1024 * 1024; // 16MB default per socket

    this.destroyOnOverflow = options.destroyOnOverflow !== false;

    this._queue = []; // [{h:Buffer,b:Buffer}]
    this._queueBytes = 0;
    this._backpressured = false;
    this._closed = false;

    this._onDrain = this._onDrain.bind(this);
    this._onClose = this._onClose.bind(this);

    socket.on('drain', this._onDrain);
    socket.on('close', this._onClose);
    socket.on('error', this._onClose);
  }

  get queuedBytes() {
    return this._queueBytes;
  }

  get backpressured() {
    return this._backpressured;
  }

  write(header, body) {
    if (this._closed || this.socket.destroyed) return false;

    if (this._backpressured) {
      return this._enqueue(header, body);
    }

    this.socket.cork();
    const ok1 = this.socket.write(header);
    const ok2 = this.socket.write(body);
    this.socket.uncork();

    const ok = ok1 && ok2;
    if (!ok) this._backpressured = true;
    return ok;
  }

  _enqueue(header, body) {
    const bytes = header.length + body.length;
    this._queue.push({ h: header, b: body });
    this._queueBytes += bytes;

    if (this._queueBytes > this.maxQueueBytes) {
      if (this.destroyOnOverflow) {
        try { this.socket.destroy(); } catch {}
      }
      return false;
    }
    return false;
  }

  _onDrain() {
    if (this._closed || this.socket.destroyed) return;

    this._backpressured = false;

    while (this._queue.length > 0) {
      const item = this._queue[0];

      this.socket.cork();
      const ok1 = this.socket.write(item.h);
      const ok2 = this.socket.write(item.b);
      this.socket.uncork();

      this._queue.shift();
      this._queueBytes -= (item.h.length + item.b.length);

      const ok = ok1 && ok2;
      if (!ok) {
        this._backpressured = true;
        return;
      }
    }

    this.emit('flushed');
  }

  _onClose() {
    if (this._closed) return;
    this._closed = true;

    try { this.socket.off('drain', this._onDrain); } catch {}
    try { this.socket.off('close', this._onClose); } catch {}
    try { this.socket.off('error', this._onClose); } catch {}

    this._queue.length = 0;
    this._queueBytes = 0;
  }
}
