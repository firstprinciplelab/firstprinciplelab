'use strict';

import { createSocket } from 'node:dgram';
import { EventEmitter } from 'node:events';
import { readHeader } from '../protocol/header.js';
import { HEADER_SIZE } from '../protocol/opcodes.js';

function safeEmit(emitter, event, ...args) {
  if (event === 'error' && emitter.listenerCount('error') === 0) {
    emitter.emit('serverError', ...args);
    return false;
  }
  return emitter.emit(event, ...args);
}

export class RawNodeServer extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = {
      type: options.type || 'udp4',
      reuseAddr: options.reuseAddr !== false,
      maxPacketSize: Number.isInteger(options.maxPacketSize) ? options.maxPacketSize : 8192,
      recvBufferSize: options.recvBufferSize,
      sendBufferSize: options.sendBufferSize,
      logger: typeof options.logger === 'function' ? options.logger : null,
    };
    this.stats = {
      packetsIn: 0,
      bytesIn: 0,
      packetsOut: 0,
      bytesOut: 0,
      invalidPackets: 0,
      oversizedPackets: 0,
      sendErrors: 0,
      socketErrors: 0,
      bindAttempts: 0,
      bindFailures: 0,
      closes: 0,
    };
    this.state = 'idle';
    this.startedAt = 0;
    this.lastError = null;
    this._bindPromise = null;
    this._closePromise = null;
    this.socket = createSocket({ type: this.options.type, reuseAddr: this.options.reuseAddr });
    try {
      if (Number.isInteger(this.options.recvBufferSize)) this.socket.setRecvBufferSize(this.options.recvBufferSize);
      if (Number.isInteger(this.options.sendBufferSize)) this.socket.setSendBufferSize(this.options.sendBufferSize);
    } catch {}
    this._attachListeners();
  }

  bind(port, address = '0.0.0.0') {
    if (this.state === 'listening') return Promise.resolve(this.address());
    if (this._bindPromise) return this._bindPromise;
    if (this.state === 'closed' || this.state === 'closing') {
      return Promise.reject(Object.assign(new Error('UDP server is closed'), { code: 'UDP_SERVER_CLOSED' }));
    }
    this.state = 'binding';
    this.stats.bindAttempts++;
    this._bindPromise = new Promise((resolve, reject) => {
      const cleanup = () => {
        this.socket.off('error', onError);
        this.socket.off('listening', onListening);
      };
      const onError = (error) => {
        cleanup();
        this._bindPromise = null;
        this.state = 'idle';
        this.stats.bindFailures++;
        this.lastError = { at: Date.now(), code: error?.code || null, message: error?.message || String(error) };
        reject(error);
      };
      const onListening = () => {
        cleanup();
        this._bindPromise = null;
        this.state = 'listening';
        this.startedAt ||= Date.now();
        const addr = this.address();
        this.options.logger?.(`RawNode UDP Engine running on ${addr.address}:${addr.port}`);
        this.emit('listening', addr);
        resolve(addr);
      };
      this.socket.once('error', onError);
      this.socket.once('listening', onListening);
      try { this.socket.bind(port, address); }
      catch (error) { onError(error); }
    });
    return this._bindPromise;
  }

  address() {
    try {
      const address = this.socket.address();
      return address && address.port > 0 ? address : null;
    } catch { return null; }
  }

  _attachListeners() {
    this.socket.on('message', (msg, rinfo) => {
      this.stats.packetsIn++;
      this.stats.bytesIn += msg.length;
      if (msg.length < HEADER_SIZE || msg.length > this.options.maxPacketSize) {
        if (msg.length > this.options.maxPacketSize) this.stats.oversizedPackets++;
        else this.stats.invalidPackets++;
        if (this.listenerCount('raw') > 0) this.emit('raw', msg, rinfo);
        return;
      }
      const packet = readHeader(msg);
      if (!packet) {
        this.stats.invalidPackets++;
        if (this.listenerCount('raw') > 0) this.emit('raw', msg, rinfo);
        return;
      }
      packet.bytes = msg.length;
      this.emit('packet', packet, rinfo);
    });
    this.socket.on('error', (error) => {
      this.stats.socketErrors++;
      this.lastError = { at: Date.now(), code: error?.code || null, message: error?.message || String(error) };
      safeEmit(this, 'error', error);
    });
    this.socket.on('close', () => {
      this.state = 'closed';
      this.emit('close');
    });
  }

  send(buffer, port, address, callback = null) {
    if (this.state !== 'listening') {
      const error = Object.assign(new Error('UDP socket is not listening'), { code: 'UDP_SOCKET_NOT_LISTENING' });
      this.stats.sendErrors++;
      safeEmit(this, 'sendError', error);
      callback?.(error);
      return false;
    }
    const payload = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    try {
      this.socket.send(payload, port, address, (error) => {
        if (error) {
          this.stats.sendErrors++;
          safeEmit(this, 'sendError', error);
          callback?.(error);
          return;
        }
        this.stats.packetsOut++;
        this.stats.bytesOut += payload.length;
        callback?.(null);
      });
      return true;
    } catch (error) {
      this.stats.sendErrors++;
      safeEmit(this, 'sendError', error);
      callback?.(error);
      return false;
    }
  }

  sendRaw(buffer, port, address, callback = null) {
    return this.send(buffer, port, address, callback);
  }

  getStats() { return { ...this.stats }; }
  health() {
    return {
      ok: this.state !== 'closed',
      live: this.state !== 'closed',
      ready: this.state === 'listening',
      state: this.state,
      address: this.address(),
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      stats: this.getStats(),
      lastError: this.lastError,
    };
  }
  diagnostics() { return { ...this.health(), options: { ...this.options, logger: !!this.options.logger } }; }
  ref() { this.socket.ref?.(); return this; }
  unref() { this.socket.unref?.(); return this; }

  close() {
    if (this._closePromise) return this._closePromise;
    if (this.state === 'closed') return Promise.resolve(this.health());
    this.state = 'closing';
    this._closePromise = new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.stats.closes++;
        this.state = 'closed';
        resolve(this.health());
      };
      try { this.socket.close(finish); }
      catch (error) {
        if (error?.code !== 'ERR_SOCKET_DGRAM_NOT_RUNNING') this.lastError = { at: Date.now(), code: error?.code || null, message: error?.message || String(error) };
        finish();
      }
    });
    return this._closePromise;
  }
}
