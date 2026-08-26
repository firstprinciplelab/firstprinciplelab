'use strict';

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { normalizeTcpOptions } from '../config/TcpConfiguration.js';
import { MemoryBudget } from '../flow/MemoryBudget.js';
import { TcpStateError } from '../errors/TcpError.js';

function isDuplex(stream) {
  return stream && typeof stream.on === 'function' && typeof stream.write === 'function';
}

/**
 * Adapts an already-accepted bidirectional Node stream to a RawNode TCP skin.
 * This is useful for edge runtimes, serverless socket handoff, test harnesses,
 * tunnels, and process supervisors that own the listener themselves.
 */
export class DuplexStreamAdapter extends EventEmitter {
  constructor(skin, options = {}) {
    super();
    if (!skin || typeof skin.onConnection !== 'function' || typeof skin.onData !== 'function') {
      throw new TypeError('DuplexStreamAdapter requires a RawNode TCP skin');
    }

    this.skin = skin;
    this.options = normalizeTcpOptions(options);
    this.state = 'ready';
    this.records = new Map();
    this.memoryBudget = options.memoryBudget || new MemoryBudget({
      maxBytes: this.options.flow.maxGlobalBufferedBytes,
      name: 'tcp-duplex-adapter',
    });
    this._closePromise = null;

    this.skin.attachServerResources?.({ server: this, memoryBudget: this.memoryBudget });
  }

  async attach(stream, context = {}) {
    if (!isDuplex(stream)) throw new TypeError('attach() requires a Duplex-compatible stream');
    if (this.state === 'closing' || this.state === 'closed') {
      throw new TcpStateError('TCP duplex adapter is closed', { code: 'TCP_ADAPTER_CLOSED' });
    }
    if (this.records.has(stream)) return this.records.get(stream).context;

    stream.pause?.();
    const now = Date.now();
    const connection = {
      id: String(context.id || randomUUID()),
      connectedAt: context.connectedAt || now,
      lastActiveAt: context.lastActiveAt || now,
      bytesIn: Number(context.bytesIn) || 0,
      bytesOut: Number(context.bytesOut) || 0,
      remoteAddress: context.remoteAddress || stream.remoteAddress || null,
      remotePort: context.remotePort || stream.remotePort || null,
      localAddress: context.localAddress || stream.localAddress || null,
      localPort: context.localPort || stream.localPort || null,
      transport: context.transport || 'duplex',
      ...context,
    };

    const record = { stream, context: connection, detached: false, listeners: null };
    const onData = (chunk) => {
      const bytes = chunk?.byteLength ?? chunk?.length ?? 0;
      connection.bytesIn += bytes;
      connection.lastActiveAt = Date.now();
      try {
        const result = this.skin.onData(stream, chunk, connection);
        if (result && typeof result.then === 'function') result.catch((error) => this._emitError(error, connection));
      } catch (error) {
        this._emitError(error, connection);
      }
    };
    const onEnd = () => { void this.detach(stream, 'end'); };
    const onClose = () => { void this.detach(stream, 'close'); };
    const onError = (error) => this._emitError(error, connection);
    record.listeners = { onData, onEnd, onClose, onError };
    this.records.set(stream, record);

    stream.on('data', onData);
    stream.once('end', onEnd);
    stream.once('close', onClose);
    stream.on('error', onError);

    try {
      await this.skin.onConnection(stream, this, connection);
      stream.resume?.();
      this.emit('connection', stream, connection);
      return connection;
    } catch (error) {
      await this.detach(stream, 'setup_failed');
      try { stream.destroy?.(error); } catch {}
      throw error;
    }
  }

  async detach(stream, reason = 'detached') {
    const record = this.records.get(stream);
    if (!record || record.detached) return false;
    record.detached = true;
    this.records.delete(stream);

    const { listeners, context } = record;
    stream.off?.('data', listeners.onData);
    stream.off?.('end', listeners.onEnd);
    stream.off?.('close', listeners.onClose);
    stream.off?.('error', listeners.onError);

    try { await this.skin.onDisconnect?.(stream, this, context); }
    catch (error) { this._emitError(error, context); }
    this.emit('disconnect', stream, context, reason);
    return true;
  }

  get connections() { return this.records.size; }
  getConnectionContext(stream) { return this.records.get(stream)?.context || null; }
  getConnectionById(id) {
    for (const record of this.records.values()) if (record.context.id === String(id)) return { socket: record.stream, context: record.context };
    return null;
  }
  _trackBytesOut(stream, bytes) {
    const context = this.getConnectionContext(stream);
    if (!context) return;
    context.bytesOut += Math.max(0, Number(bytes) || 0);
    context.lastActiveAt = Date.now();
  }
  _emitError(error, context = null) {
    if (this.listenerCount('error') > 0) this.emit('error', error, context);
    else this.emit('adapterError', error, context);
  }

  pressure() {
    const skin = this.skin.pressure?.() || null;
    return {
      connections: this.records.size,
      memoryBudget: this.memoryBudget.snapshot(),
      skin,
      saturated: !!skin?.saturated || (this.memoryBudget.maxBytes > 0 && this.memoryBudget.usedBytes >= this.memoryBudget.maxBytes),
    };
  }
  health() {
    const pressure = this.pressure();
    return { ok: this.state === 'ready' && !pressure.saturated, state: this.state, pressure };
  }
  snapshot() {
    return {
      state: this.state,
      connections: Array.from(this.records.values(), ({ context }) => ({
        id: context.id,
        transport: context.transport,
        remoteAddress: context.remoteAddress,
        connectedAt: context.connectedAt,
        lastActiveAt: context.lastActiveAt,
        bytesIn: context.bytesIn,
        bytesOut: context.bytesOut,
      })),
      pressure: this.pressure(),
    };
  }
  ref() { for (const { stream } of this.records.values()) stream.ref?.(); this.skin.ref?.(); return this; }
  unref() { for (const { stream } of this.records.values()) stream.unref?.(); this.skin.unref?.(); return this; }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      this.state = 'closing';
      this.skin.beginDrain?.(options);
      if (options.graceful !== false) await this.skin.waitForIdle?.();

      const records = Array.from(this.records.values());
      for (const { stream } of records) {
        try { stream.end?.(); } catch {}
        await this.detach(stream, 'adapter_close');
        if (!stream.destroyed) {
          try { stream.destroy?.(); } catch {}
        }
      }
      await this.skin.close?.(options);
      this.memoryBudget.close?.();
      this.state = 'closed';
      this.removeAllListeners();
    })();
    return this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default DuplexStreamAdapter;
