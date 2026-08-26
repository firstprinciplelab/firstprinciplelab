'use strict';

import { randomUUID } from 'node:crypto';
import TcpClient from './index.js';
import { TcpError, TcpTimeoutError } from '../errors/TcpError.js';

export class RpcClient extends TcpClient {
  constructor(host, port, options = {}) {
    super(host, port, options);
    this.rpcOptions = {
      timeoutMs: Math.max(0, Number(options.rpc?.timeoutMs ?? options.requestTimeoutMs) || 30_000),
      maxPending: Math.max(1, Number(options.rpc?.maxPending) || 10_000),
    };
    this._rpcPending = new Map();
    this.on('packet', (packet) => this._handleRpcPacket(packet));
    this.on('disconnect', () => this._rejectPending(new Error('TCP_RPC_DISCONNECTED')));
  }

  call(method, path, body = null, options = {}) {
    if (this._rpcPending.size >= this.rpcOptions.maxPending) return Promise.reject(new Error('TCP_RPC_CAPACITY'));
    const signal = options.signal || null;
    if (signal?.aborted) {
      return Promise.reject(signal.reason instanceof Error ? signal.reason : new TcpError('TCP RPC request aborted', { code: 'TCP_RPC_ABORTED', phase: 'rpc', delivery: 'not_admitted' }));
    }
    const id = String(options.id || randomUUID());
    const timeoutMs = Math.max(0, Number(options.timeoutMs ?? this.rpcOptions.timeoutMs));
    return new Promise((resolve, reject) => {
      let timer = null;
      let onAbort = null;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      };
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          if (!this._rpcPending.delete(id)) return;
          cleanup();
          reject(new TcpTimeoutError('TCP RPC request timed out', { code: 'TCP_RPC_TIMEOUT', phase: 'rpc', meta: { id, method, path, timeoutMs } }));
        }, timeoutMs);
        if (this.options.unrefTimers) timer.unref?.();
      }
      if (signal) {
        onAbort = () => {
          if (!this._rpcPending.delete(id)) return;
          cleanup();
          reject(signal.reason instanceof Error ? signal.reason : new TcpError('TCP RPC request aborted', { code: 'TCP_RPC_ABORTED', phase: 'rpc', delivery: 'not_admitted', meta: { id, method, path } }));
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
      this._rpcPending.set(id, { resolve, reject, timer, method, path, signal, onAbort, cleanup });
      this._sendPacketAsync({ id, method: String(method).toUpperCase(), path: String(path), headers: options.headers || {}, body, deadline: options.deadline }, options).catch((error) => {
        const pending = this._rpcPending.get(id);
        if (!pending) return;
        this._rpcPending.delete(id);
        pending.cleanup?.();
        reject(error);
      });
    });
  }

  get(path, options = {}) { return this.call('GET', path, null, options); }
  post(path, body, options = {}) { return this.call('POST', path, body, options); }
  put(path, body, options = {}) { return this.call('PUT', path, body, options); }
  patch(path, body, options = {}) { return this.call('PATCH', path, body, options); }
  delete(path, options = {}) { return this.call('DELETE', path, null, options); }

  _handleRpcPacket(packet) {
    const id = packet?.id ?? packet?.requestId;
    if (id == null) return;
    const pending = this._rpcPending.get(String(id));
    if (!pending) return;
    this._rpcPending.delete(String(id));
    pending.cleanup?.();
    pending.resolve(packet);
  }

  _rejectPending(error) {
    for (const pending of this._rpcPending.values()) {
      pending.cleanup?.();
      pending.reject(error);
    }
    this._rpcPending.clear();
  }

  async close(options = {}) {
    this._rejectPending(new Error('TCP_RPC_CLIENT_CLOSED'));
    return super.close(options);
  }
}

export default RpcClient;
