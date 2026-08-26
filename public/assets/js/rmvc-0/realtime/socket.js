'use strict';

import { RawSocketClient } from '#ws';
import { Project } from '#rmvc/models/Project.js';

export class RmvcRealtime {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.store = options.store;
    this.url = options.url || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;
    this.socket = null;
    this.state = this.enabled ? 'idle' : 'disabled';
    this.lastError = null;
    this.startedAt = 0;
  }

  start() {
    if (!this.enabled || this.socket) return this;
    this.startedAt = Date.now();
    this.state = 'connecting';

    const socket = new RawSocketClient(this.url, {
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 300,
      reconnectionDelayMax: 10_000,
      randomizationFactor: 0.25,
      timeout: 15_000,
      ackTimeout: 15_000,
      offlineQueue: true,
      maxQueueMessages: 1_000,
      maxQueueBytes: 2 * 1024 * 1024,
      queueOverflow: 'drop-oldest',
      heartbeat: true,
      auth: () => ({ csrf: document.querySelector('meta[name="csrf-token"]')?.content || null }),
    });

    socket.on('connect', () => { this.state = 'open'; });
    socket.on('open', () => { this.state = 'open'; });
    socket.on('disconnect', () => { this.state = 'closed'; });
    socket.on('close', () => { this.state = 'closed'; });
    socket.on('error', (error) => { this.lastError = error; });

    socket.on('project.created', (payload) => this._upsert(payload));
    socket.on('project.updated', (payload) => this._upsert(payload));
    socket.on('project.deleted', (payload) => this._delete(payload));

    this.socket = socket;
    socket.connect();
    return this;
  }

  _upsert(payload) {
    const project = Project.upsert(payload?.project || payload);
    if (project) this.store?.addNotification?.(`${project.name} changed in real time.`, 'info', 2_500);
  }

  _delete(payload) {
    const id = payload?.id || payload?.project?.id;
    if (id != null) Project.forgetIdentity?.(id);
  }

  emitWithAck(event, payload, options = {}) {
    if (!this.socket) return Promise.reject(new Error('RMVC realtime is disabled.'));
    return this.socket.timeout(options.timeoutMs || 10_000).emitWithAck(event, payload);
  }

  snapshot() {
    return {
      enabled: this.enabled,
      state: this.state,
      url: this.url,
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      socket: this.socket?.snapshot?.() || null,
      lastError: this.lastError ? {
        name: this.lastError.name,
        message: this.lastError.message,
        code: this.lastError.code || null,
      } : null,
    };
  }

  close() {
    this.socket?.destroy?.();
    this.socket = null;
    this.state = 'closed';
  }
}

export default RmvcRealtime;
