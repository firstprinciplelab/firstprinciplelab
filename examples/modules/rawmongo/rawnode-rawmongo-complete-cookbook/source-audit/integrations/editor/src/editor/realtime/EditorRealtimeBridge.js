'use strict';

import { EditorNotFoundError, asEditorError } from '../core/EditorError.js';
import { EDITOR_ACTIONS } from '../security/EditorAuthorizer.js';
import { createEditorContext } from '../application/EditorContext.js';
import { jsonBytes } from '../core/Limits.js';
import { ConnectionRegistry } from './ConnectionRegistry.js';

function safeOn(target, event, listener) {
  if (!target || typeof target.on !== 'function') return () => {};
  target.on(event, listener);
  return () => {
    try {
      if (typeof target.off === 'function') target.off(event, listener);
      else if (typeof target.removeListener === 'function') target.removeListener(event, listener);
    } catch {}
  };
}

function bufferedAmount(socket) {
  const values = [socket?.bufferedAmount, socket?.raw?.bufferedAmount, socket?._socket?.bufferSize];
  for (const value of values) if (Number.isFinite(Number(value))) return Number(value);
  return 0;
}

function safeEmit(socket, event, payload, options = {}) {
  if (!socket) return false;
  if (options.maxBufferedBytes && bufferedAmount(socket) > options.maxBufferedBytes) {
    if (options.dropIfBackpressured) return false;
    try { socket.close?.(1013, 'Editor backpressure'); } catch {}
    return false;
  }
  if (typeof socket.emit === 'function') {
    socket.emit(event, payload);
    return true;
  }
  if (typeof socket.send === 'function') {
    socket.send(JSON.stringify([event, payload]));
    return true;
  }
  return false;
}

function safeJoin(socket, room) {
  try { return socket?.join?.(room); } catch { return undefined; }
}

function safeLeave(socket, room) {
  try { return socket?.leave?.(room); } catch { return undefined; }
}

function identity(value) {
  if (value == null) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return String(value);
  return value.id != null ? String(value.id) : (value._id != null ? String(value._id) : (value.sub != null ? String(value.sub) : null));
}

function contextFromSocket(socket, config) {
  const actor = socket?.user || socket?.auth?.user || socket?.auth || null;
  const tenant = socket?.tenant || socket?.context?.tenant || socket?.handshake?.tenant || null;
  const workspace = socket?.workspace || socket?.team || socket?.context?.workspace || null;
  return createEditorContext({
    actor,
    user: actor,
    actorId: identity(actor),
    tenantId: identity(tenant),
    workspaceId: identity(workspace),
    sessionId: identity(socket?.session?.id),
    requestId: identity(socket?.requestId),
    traceId: identity(socket?.traceId),
    transport: 'websocket',
    ip: socket?.ip || socket?.request?.socket?.remoteAddress || null,
    userAgent: socket?.request?.headers?.['user-agent'] || null,
  }, {
    requireAuthentication: config.security.requireAuthentication,
    tenancyRequired: config.security.tenancy.enabled && config.security.tenancy.required,
  });
}

function normalizeNamespace(value) {
  if (value == null) return '';
  const normalized = String(value).trim();
  if (!normalized || normalized === '/') return '';
  return `/${normalized.replace(/^\/+|\/+$/g, '')}`;
}

function resolveRealtimeTarget(io, namespace) {
  if (!io || !namespace) return io;
  if (typeof io.of === 'function') return io.of(namespace);
  if (typeof io.nsp === 'function') return io.nsp(namespace);
  return io;
}

function sanitizeCursor(cursor) {
  if (!cursor || typeof cursor !== 'object') return null;
  const out = Object.create(null);
  for (const key of ['blockId', 'anchor', 'focus', 'from', 'to', 'direction', 'color', 'name']) {
    const value = cursor[key];
    if (value == null) continue;
    if (typeof value === 'string') out[key] = value.slice(0, 1_024);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

export class EditorRealtimeBridge {
  constructor(options = {}) {
    if (!options.engine) throw new Error('[editor.realtime] engine is required');
    this.engine = options.engine;
    this.events = options.events || null;
    this.logger = options.logger || console;
    this.config = options.config || this.engine.config;
    this.roomPrefix = options.roomPrefix || this.config.realtime.roomPrefix || 'editor:';
    this.namespace = normalizeNamespace(options.namespace ?? this.config.realtime.namespace);
    this.rootIo = null;
    this.io = null;
    this.attached = false;
    this.registry = options.registry || new ConnectionRegistry();
    this._cleanup = [];
    this._connections = new Set();
    this._onConnection = this._onConnection.bind(this);
    this._onDocumentUpdated = this._onDocumentUpdated.bind(this);
  }

  room(documentId, context = {}) {
    const tenant = context.tenantId ? `tenant:${context.tenantId}:` : '';
    const workspace = context.workspaceId ? `workspace:${context.workspaceId}:` : '';
    return `${this.roomPrefix}${tenant}${workspace}${documentId}`;
  }

  attach(io) {
    if (!io || this.attached) return this;
    this.rootIo = io;
    this.io = resolveRealtimeTarget(io, this.namespace);
    this.attached = true;
    this._cleanup.push(safeOn(this.io, 'connection', this._onConnection));
    if (this.events) this._cleanup.push(safeOn(this.events, 'editor:document:updated', this._onDocumentUpdated));
    return this;
  }

  _assertPacket(payload) {
    const bytes = jsonBytes(payload || {});
    if (bytes > this.config.realtime.maxPacketBytes) {
      const error = new Error('Realtime editor packet exceeds the configured limit.');
      error.code = 'EDITOR_REALTIME_PACKET_TOO_LARGE';
      error.statusCode = 413;
      throw error;
    }
  }

  _onConnection(socket) {
    // The RawNode WebSocket endpoint is shared by Live, Editor, chat, and
    // application protocols. Merely opening a physical socket is therefore not
    // proof of Editor intent. Claim the connection lazily on the first
    // editor:* packet and never close another module's socket during Editor
    // authentication or teardown.
    const connection = {
      socket,
      entry: null,
      handlers: [],
      closed: false,
    };
    this._connections.add(connection);

    const on = (event, listener) => {
      const cleanup = safeOn(socket, event, listener);
      connection.handlers.push(cleanup);
      if (connection.entry) connection.entry.handlers.push(cleanup);
      return cleanup;
    };

    const claim = () => {
      if (connection.closed) {
        const error = new Error('Editor realtime connection is already closed.');
        error.code = 'EDITOR_REALTIME_CONNECTION_CLOSED';
        error.statusCode = 410;
        throw error;
      }
      if (connection.entry) return connection.entry;

      // Authentication and tenant validation happen only after an Editor packet
      // arrives. A plain Live connection remains completely untouched.
      const context = contextFromSocket(socket, this.config);
      const entry = this.registry.add(socket, context);
      connection.entry = entry;
      entry.handlers.push(...connection.handlers);
      return entry;
    };

    const editorEvent = (event, errorEvent, handler) => on(event, async (payload = {}) => {
      try {
        this._assertPacket(payload);
        const entry = claim();
        return await handler(entry, entry.context, payload);
      } catch (error) {
        this._error(socket, errorEvent, error, payload);
        return undefined;
      }
    });

    editorEvent('editor:join', 'editor:join:error', async (entry, context, payload) => {
      const documentId = String(payload.documentId || '').trim();
      if (!documentId) return;
      await this.engine.authorizer.authorize(EDITOR_ACTIONS.COLLABORATION_JOIN, { id: documentId }, context);
      const document = await this.engine.get(documentId, {
        context,
        create: this.config.realtime.joinCreatesDocument,
        bypassCache: false,
      });
      if (!document) throw new EditorNotFoundError('Editor document was not found.');

      const room = this.room(documentId, context);
      await safeJoin(socket, room);
      this.registry.join(entry, room, documentId);
      const knownVersion = Number(payload.version || payload.knownVersion || 0);
      const operations = knownVersion < document.version
        ? await this.engine.operationsSince(documentId, knownVersion, { context, limit: this.config.realtime.replayLimit })
        : [];

      safeEmit(socket, 'editor:joined', {
        requestId: payload.requestId || null,
        documentId,
        version: document.version,
        document,
        operations,
        presence: this.config.realtime.presence ? this._presence(room) : [],
      }, { maxBufferedBytes: this.config.realtime.maxQueueBytes });

      if (this.config.realtime.presence) {
        this.broadcast(documentId, 'editor:presence:joined', {
          documentId,
          actorId: context.actorId,
          connectionId: entry.id,
        }, context, { except: socket });
      }
    });

    editorEvent('editor:leave', 'editor:leave:error', async (entry, _context, payload) => {
      const documentId = String(payload.documentId || '').trim();
      if (!documentId) return;
      this._leave(entry, documentId);
    });

    editorEvent('editor:op', 'editor:op:error', async (entry, context, payload) => {
      const documentId = String(payload.documentId || payload.operation?.documentId || '').trim();
      if (!documentId) return;
      const room = this.room(documentId, context);
      if (this.config.realtime.requireMembershipForMutations && !this.registry.has(entry, room)) {
        const error = new Error('Join the editor document before submitting operations.');
        error.code = 'EDITOR_REALTIME_NOT_JOINED';
        error.statusCode = 403;
        throw error;
      }
      const result = await this.engine.apply(documentId, payload.operation || payload, context);
      safeEmit(socket, 'editor:op:ack', {
        requestId: payload.requestId || null,
        documentId,
        version: result.document.version,
        operation: result.operation,
        duplicate: result.duplicate === true,
        warnings: result.warnings || [],
      }, { maxBufferedBytes: this.config.realtime.maxQueueBytes });
    });

    editorEvent('editor:cursor', 'editor:cursor:error', async (entry, context, payload) => {
      const documentId = String(payload.documentId || '').trim();
      if (!documentId) return;
      const room = this.room(documentId, context);
      if (!this.registry.has(entry, room)) return;
      const now = Date.now();
      const last = entry.cursorAt.get(room) || 0;
      if (now - last < this.config.realtime.cursorThrottleMs) return;
      entry.cursorAt.set(room, now);
      this.broadcast(documentId, 'editor:cursor', {
        documentId,
        actorId: context.actorId,
        connectionId: entry.id,
        cursor: sanitizeCursor(payload.cursor),
      }, context, { except: socket, dropIfBackpressured: true });
    });

    const disconnect = () => {
      if (connection.closed) return;
      connection.closed = true;
      this._connections.delete(connection);

      if (connection.entry) {
        this._disconnect(connection.entry);
        connection.entry = null;
      } else {
        for (const cleanup of connection.handlers.splice(0)) {
          try { cleanup(); } catch {}
        }
      }
    };

    on('disconnect', disconnect);
    on('close', disconnect);
  }

  _presence(room) {
    return this.registry.members(room).map((entry) => ({
      actorId: entry.context.actorId,
      connectionId: entry.id,
      connectedAt: entry.connectedAt,
    }));
  }

  _leave(entry, documentId) {
    const room = this.room(documentId, entry.context);
    if (!this.registry.has(entry, room)) return;
    safeLeave(entry.socket, room);
    this.registry.leave(entry, room);
    if (this.config.realtime.presence) {
      this.broadcast(documentId, 'editor:presence:left', {
        documentId,
        actorId: entry.context.actorId,
        connectionId: entry.id,
      }, entry.context, { except: entry.socket });
    }
  }

  _disconnect(entry) {
    if (!this.registry.get(entry.id)) return;
    for (const room of [...entry.rooms]) {
      const documentId = entry.documents?.get(room);
      if (documentId) this._leave(entry, documentId);
      else {
        safeLeave(entry.socket, room);
        this.registry.leave(entry, room);
      }
    }
    for (const cleanup of entry.handlers.splice(0)) {
      try { cleanup(); } catch {}
    }
    this.registry.remove(entry.id);
  }

  _error(socket, event, error, payload = {}) {
    const normalized = asEditorError(error);
    safeEmit(socket, event, {
      requestId: payload.requestId || null,
      ...normalized.toJSON({ includeDetails: true }),
    }, { maxBufferedBytes: this.config.realtime.maxQueueBytes });
  }

  _onDocumentUpdated(payload) {
    if (!payload?.documentId) return;
    this.broadcast(payload.documentId, 'editor:op', {
      documentId: payload.documentId,
      version: payload.version,
      operation: payload.operation,
      actorId: payload.actorId || null,
      tenantId: payload.tenantId || null,
      workspaceId: payload.workspaceId || null,
      duplicate: payload.duplicate === true,
    }, payload);
  }

  broadcast(documentId, event, payload, context = {}, options = {}) {
    const room = this.room(documentId, context);
    const maxBufferedBytes = this.config.realtime.maxQueueBytes;

    if (this.io?.to && typeof this.io.to(room)?.emit === 'function') {
      this.io.to(room).emit(event, payload);
      return true;
    }

    let sent = 0;
    for (const entry of this.registry.members(room)) {
      if (options.except && entry.socket === options.except) continue;
      if (safeEmit(entry.socket, event, payload, {
        maxBufferedBytes,
        dropIfBackpressured: options.dropIfBackpressured === true,
      })) sent++;
    }
    return sent > 0;
  }

  snapshot() {
    return {
      attached: this.attached,
      namespace: this.namespace || '/',
      roomPrefix: this.roomPrefix,
      observedConnections: this._connections.size,
      ...this.registry.snapshot(),
    };
  }

  async close() {
    if (!this.attached && !this.io && !this._connections.size) return;
    for (const cleanup of this._cleanup.splice(0)) {
      try { cleanup(); } catch {}
    }

    // Detach Editor-owned listeners and rooms, but never close the shared
    // physical WebSocket. Live/chat/other protocol owners may still be using it.
    for (const connection of [...this._connections]) {
      connection.closed = true;
      if (connection.entry) {
        this._disconnect(connection.entry);
        connection.entry = null;
      } else {
        for (const cleanup of connection.handlers.splice(0)) {
          try { cleanup(); } catch {}
        }
      }
      this._connections.delete(connection);
    }

    // Defensive cleanup for custom registries that may contain entries not
    // represented in the local connection set.
    for (const entry of this.registry.clear()) {
      for (const room of [...entry.rooms]) {
        try { safeLeave(entry.socket, room); } catch {}
      }
      for (const cleanup of entry.handlers.splice(0)) {
        try { cleanup(); } catch {}
      }
    }

    this.attached = false;
    this.rootIo = null;
    this.io = null;
  }
}
