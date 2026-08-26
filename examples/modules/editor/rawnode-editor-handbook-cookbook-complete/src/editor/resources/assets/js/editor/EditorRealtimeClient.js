'use strict';

import { createClientId } from './operations.js';

function defaultRealtimeUrl() {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${protocol}://${window.location.host}`;
}

function parseMessage(raw) {
  let value = raw;
  if (raw instanceof Blob) return raw.text().then(parseMessage);
  if (raw instanceof ArrayBuffer) value = new TextDecoder().decode(raw);
  if (typeof value === 'string') {
    try { value = JSON.parse(value); }
    catch { return null; }
  }
  if (Array.isArray(value)) return { event: value[0], payload: value[1] || {} };
  if (value && typeof value === 'object') {
    return {
      event: value.event || value.type || value.name,
      payload: value.payload || value.data || value,
    };
  }
  return null;
}

function encodedBytes(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return typeof TextEncoder === 'function' ? new TextEncoder().encode(text).byteLength : text.length * 2;
}

function jitter(value, ratio = 0.2) {
  const spread = value * ratio;
  return Math.max(0, Math.round(value - spread + Math.random() * spread * 2));
}

function errorFromPayload(payload, fallback = 'Editor realtime request failed.') {
  const source = payload?.error || payload || {};
  const error = new Error(source.message || fallback);
  error.name = source.name || 'EditorRealtimeError';
  error.code = source.code || 'EDITOR_REALTIME_ERROR';
  error.status = source.status || source.statusCode || 500;
  error.details = source.details || null;
  error.payload = payload;
  return error;
}

export class EditorRealtimeClient extends EventTarget {
  constructor(options = {}) {
    super();
    this.url = options.url || defaultRealtimeUrl();
    this.protocols = options.protocols || undefined;
    this.documentId = String(options.documentId || '');
    this.actorId = options.actorId ? String(options.actorId) : null;
    this.clientId = options.clientId || createClientId('client');
    this.knownVersion = Math.max(0, Number(options.version || options.knownVersion) || 0);

    this.onJoined = options.onJoined || null;
    this.onOperation = options.onOperation || null;
    this.onCursor = options.onCursor || null;
    this.onPresence = options.onPresence || null;
    this.onReplay = options.onReplay || null;
    this.onGap = options.onGap || null;
    this.onError = options.onError || null;
    this.onStatus = options.onStatus || null;
    this.logger = options.logger || console;

    this.reconnect = options.reconnect !== false;
    this.reconnectMinMs = Math.max(100, Number(options.reconnectMinMs) || 300);
    this.reconnectMaxMs = Math.max(this.reconnectMinMs, Number(options.reconnectMaxMs) || 15_000);
    this.reconnectFactor = Math.max(1.1, Number(options.reconnectFactor) || 1.8);
    this.requestTimeoutMs = Math.max(1_000, Number(options.requestTimeoutMs) || 20_000);
    this.maxQueuePackets = Math.max(1, Number(options.maxQueuePackets) || 1_000);
    this.maxQueueBytes = Math.max(1_024, Number(options.maxQueueBytes) || 2 * 1024 * 1024);
    this.maxBufferedBytes = Math.max(1_024, Number(options.maxBufferedBytes) || 1 * 1024 * 1024);

    this.socket = null;
    this.connected = false;
    this.joined = false;
    this.closed = false;
    this.connecting = false;
    this.reconnectAttempt = 0;
    this.reconnectTimer = null;
    this.queue = [];
    this.queueBytes = 0;
    this.requests = new Map();
    this.seenOperations = new Map();
    this.seenLimit = Math.max(100, Number(options.seenLimit) || 5_000);
    this._online = () => this._scheduleReconnect(0);
    this._offline = () => this._status('offline');
    window.addEventListener?.('online', this._online);
    window.addEventListener?.('offline', this._offline);
  }

  setDocument(documentId, version = 0) {
    const next = String(documentId || '');
    if (this.joined && this.documentId && next !== this.documentId) {
      this.send('editor:leave', { documentId: this.documentId }, { bypassJoin: true, droppable: true });
    }
    this.documentId = next;
    this.knownVersion = Math.max(0, Number(version) || 0);
    this.joined = false;
    if (this.connected && next) this.join();
    return this;
  }

  connect() {
    if (this.closed || this.connecting || this.socket) return this;
    this.connecting = true;
    this._clearReconnect();
    this._status('connecting');

    let socket;
    try { socket = new WebSocket(this.url, this.protocols); }
    catch (error) {
      this.connecting = false;
      this._report(error);
      this._scheduleReconnect();
      return this;
    }

    this.socket = socket;
    socket.binaryType = 'arraybuffer';

    socket.addEventListener('open', () => {
      if (socket !== this.socket || this.closed) return;
      this.connecting = false;
      this.connected = true;
      this.joined = false;
      this.reconnectAttempt = 0;
      this._status('connected');
      this.join();
    });

    socket.addEventListener('message', async (event) => {
      try {
        const message = await parseMessage(event.data);
        if (message?.event) this.handle(message.event, message.payload || {});
      } catch (error) {
        this._report(error);
      }
    });

    socket.addEventListener('error', (event) => {
      this._report(event?.error || new Error('Editor realtime transport error.'));
    });

    socket.addEventListener('close', (event) => {
      if (socket !== this.socket) return;
      this.socket = null;
      this.connecting = false;
      this.connected = false;
      this.joined = false;
      this._status(this.closed ? 'closed' : 'disconnected', { code: event.code, reason: event.reason });
      if (!this.closed) this._scheduleReconnect();
    });

    return this;
  }

  join() {
    if (!this.connected || !this.documentId) return false;
    const requestId = createClientId('req');
    return this.send('editor:join', {
      requestId,
      documentId: this.documentId,
      knownVersion: this.knownVersion,
      version: this.knownVersion,
      clientId: this.clientId,
      actorId: this.actorId,
    }, { bypassJoin: true, priority: true });
  }

  handle(event, payload) {
    if (event === 'editor:joined') {
      this.joined = true;
      this.knownVersion = Math.max(this.knownVersion, Number(payload.version || payload.document?.version) || 0);
      this.onJoined?.(payload);
      this.dispatchEvent(new CustomEvent('joined', { detail: payload }));
      const replay = Array.isArray(payload.operations) ? payload.operations : [];
      if (replay.length) {
        this.onReplay?.(replay, payload);
        this.dispatchEvent(new CustomEvent('replay', { detail: { operations: replay, payload } }));
      }
      this.flush();
      this._status('ready');
      return;
    }

    if (event === 'editor:op:ack') {
      const requestId = payload.requestId || null;
      if (payload.operation?.id) this._remember(payload.operation.id, payload.version);
      this.knownVersion = Math.max(this.knownVersion, Number(payload.version) || 0);
      this._resolveRequest(requestId, payload);
      this.dispatchEvent(new CustomEvent('ack', { detail: payload }));
      return;
    }

    if (event === 'editor:op') {
      const operationId = payload.operation?.id || null;
      if (operationId && this.seenOperations.has(String(operationId))) return;
      const received = Number(payload.version || 0);
      if (received && this.knownVersion && received > this.knownVersion + 1) {
        const gap = { expected: this.knownVersion + 1, received, payload };
        this.onGap?.(gap);
        this.dispatchEvent(new CustomEvent('gap', { detail: gap }));
        this.joined = false;
        this.join();
        return;
      }
      if (operationId) this._remember(operationId, received);
      this.knownVersion = Math.max(this.knownVersion, received);
      this.onOperation?.(payload);
      this.dispatchEvent(new CustomEvent('operation', { detail: payload }));
      return;
    }

    if (event === 'editor:cursor') {
      this.onCursor?.(payload);
      this.dispatchEvent(new CustomEvent('cursor', { detail: payload }));
      return;
    }

    if (event.startsWith('editor:presence:')) {
      this.onPresence?.(event, payload);
      this.dispatchEvent(new CustomEvent('presence', { detail: { event, payload } }));
      return;
    }

    if (event.endsWith(':error') || event === 'editor:error') {
      const error = errorFromPayload(payload);
      this._rejectRequest(payload.requestId, error);
      this._report(error);
      this.dispatchEvent(new CustomEvent('requesterror', { detail: { event, payload, error } }));
      return;
    }

    this.dispatchEvent(new CustomEvent('message', { detail: { event, payload } }));
  }

  operation(operation, options = {}) {
    const requestId = options.requestId || createClientId('req');
    const payload = {
      requestId,
      documentId: this.documentId || operation.documentId,
      clientId: this.clientId,
      operation: {
        ...operation,
        documentId: this.documentId || operation.documentId,
        clientId: operation.clientId || this.clientId,
      },
    };

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.requests.delete(requestId);
        const error = new Error('Editor realtime operation acknowledgement timed out.');
        error.code = 'EDITOR_REALTIME_ACK_TIMEOUT';
        reject(error);
      }, Math.max(1_000, Number(options.timeoutMs) || this.requestTimeoutMs));

      this.requests.set(requestId, { resolve, reject, timer, operationId: operation.id });
      try {
        this.send('editor:op', payload, { operation: true });
      } catch (error) {
        clearTimeout(timer);
        this.requests.delete(requestId);
        reject(error);
      }
    });
  }

  cursor(cursor) {
    return this.send('editor:cursor', {
      documentId: this.documentId,
      actorId: this.actorId,
      clientId: this.clientId,
      cursor,
    }, { droppable: true, coalesceKey: `cursor:${this.documentId}` });
  }

  send(event, payload = {}, options = {}) {
    const frame = JSON.stringify([event, payload]);
    const packet = {
      event,
      frame,
      bytes: encodedBytes(frame),
      operation: options.operation === true,
      droppable: options.droppable === true,
      coalesceKey: options.coalesceKey || null,
      queuedAt: Date.now(),
    };

    const ready = this.socket?.readyState === WebSocket.OPEN
      && (options.bypassJoin === true || event === 'editor:join' || this.joined)
      && Number(this.socket.bufferedAmount || 0) <= this.maxBufferedBytes;

    if (ready) {
      this.socket.send(frame);
      return true;
    }

    this._enqueue(packet, options);
    if (!this.socket && !this.closed) this.connect();
    return false;
  }

  flush() {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN || !this.joined) return 0;
    let sent = 0;

    while (this.queue.length && Number(this.socket.bufferedAmount || 0) <= this.maxBufferedBytes) {
      const packet = this.queue.shift();
      this.queueBytes = Math.max(0, this.queueBytes - packet.bytes);
      this.socket.send(packet.frame);
      sent += 1;
    }

    if (this.queue.length) setTimeout(() => this.flush(), 16);
    return sent;
  }

  _enqueue(packet, options = {}) {
    if (packet.coalesceKey) {
      const index = this.queue.findIndex((entry) => entry.coalesceKey === packet.coalesceKey);
      if (index !== -1) {
        this.queueBytes -= this.queue[index].bytes;
        this.queue[index] = packet;
        this.queueBytes += packet.bytes;
        return;
      }
    }

    if (options.priority) this.queue.unshift(packet);
    else this.queue.push(packet);
    this.queueBytes += packet.bytes;

    while (this.queue.length > this.maxQueuePackets || this.queueBytes > this.maxQueueBytes) {
      const index = this.queue.findIndex((entry) => entry.droppable && !entry.operation);
      if (index === -1) {
        this.queue.pop();
        this.queueBytes = Math.max(0, this.queueBytes - packet.bytes);
        const error = new Error('Editor realtime outbound queue is full.');
        error.code = 'EDITOR_REALTIME_QUEUE_FULL';
        throw error;
      }
      const [removed] = this.queue.splice(index, 1);
      this.queueBytes = Math.max(0, this.queueBytes - removed.bytes);
    }
  }

  _resolveRequest(requestId, payload) {
    if (!requestId) return false;
    const request = this.requests.get(String(requestId));
    if (!request) return false;
    this.requests.delete(String(requestId));
    clearTimeout(request.timer);
    request.resolve(payload);
    return true;
  }

  _rejectRequest(requestId, error) {
    if (!requestId) return false;
    const request = this.requests.get(String(requestId));
    if (!request) return false;
    this.requests.delete(String(requestId));
    clearTimeout(request.timer);
    request.reject(error);
    return true;
  }

  _remember(operationId, version) {
    const id = String(operationId || '');
    if (!id) return;
    this.seenOperations.delete(id);
    this.seenOperations.set(id, { version, at: Date.now() });
    while (this.seenOperations.size > this.seenLimit) {
      const first = this.seenOperations.keys().next().value;
      this.seenOperations.delete(first);
    }
  }

  _scheduleReconnect(delay = null) {
    if (!this.reconnect || this.closed || this.reconnectTimer || navigator.onLine === false) return;
    const base = delay == null
      ? Math.min(this.reconnectMaxMs, this.reconnectMinMs * (this.reconnectFactor ** this.reconnectAttempt++))
      : Math.max(0, Number(delay) || 0);
    this._status('reconnecting', { delayMs: base, attempt: this.reconnectAttempt });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, jitter(base));
  }

  _clearReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  _status(status, details = null) {
    const payload = { status, details, at: Date.now() };
    this.onStatus?.(payload);
    this.dispatchEvent(new CustomEvent('status', { detail: payload }));
  }

  _report(error) {
    this.onError?.(error);
    this.dispatchEvent(new CustomEvent('error', { detail: error }));
  }

  close(options = {}) {
    this.closed = true;
    this._clearReconnect();
    window.removeEventListener?.('online', this._online);
    window.removeEventListener?.('offline', this._offline);

    if (this.joined && this.socket?.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify(['editor:leave', { documentId: this.documentId, clientId: this.clientId }]));
      } catch {}
    }

    try { this.socket?.close?.(1000, options.reason || 'Editor client closed'); } catch {}
    this.socket = null;
    this.connected = false;
    this.joined = false;
    this.queue.length = 0;
    this.queueBytes = 0;

    const error = new Error('Editor realtime client was closed.');
    error.code = 'EDITOR_REALTIME_CLOSED';
    for (const request of this.requests.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    this.requests.clear();
    this._status('closed');
  }
}
