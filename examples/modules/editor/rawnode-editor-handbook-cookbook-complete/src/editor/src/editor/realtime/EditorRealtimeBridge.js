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
    this.io = null;
    this.attached = false;
    this.registry = options.registry || new ConnectionRegistry();
    this._cleanup = [];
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
    this.io = io;
    this.attached = true;
    this._cleanup.push(safeOn(io, 'connection', this._onConnection));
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
    let context;
    try { context = contextFromSocket(socket, this.config); }
    catch (error) {
      safeEmit(socket, 'editor:error', asEditorError(error).toJSON());
      try { socket.close?.(1008, 'Editor authentication failed'); } catch {}
      return;
    }

    const entry = this.registry.add(socket, context);
    const on = (event, listener) => entry.handlers.push(safeOn(socket, event, listener));

    on('editor:join', async (payload = {}) => {
      try {
        this._assertPacket(payload);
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
      } catch (error) {
        this._error(socket, 'editor:join:error', error, payload);
      }
    });

    on('editor:leave', (payload = {}) => {
      const documentId = String(payload.documentId || '').trim();
      if (!documentId) return;
      this._leave(entry, documentId);
    });

    on('editor:op', async (payload = {}) => {
      try {
        this._assertPacket(payload);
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
      } catch (error) {
        this._error(socket, 'editor:op:error', error, payload);
      }
    });

    on('editor:cursor', (payload = {}) => {
      try {
        this._assertPacket(payload);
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
      } catch (error) {
        this._error(socket, 'editor:cursor:error', error, payload);
      }
    });

    const disconnect = () => this._disconnect(entry);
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
    return { attached: this.attached, roomPrefix: this.roomPrefix, ...this.registry.snapshot() };
  }

  async close() {
    if (!this.attached && !this.io) return;
    for (const cleanup of this._cleanup.splice(0)) {
      try { cleanup(); } catch {}
    }
    for (const entry of this.registry.clear()) {
      for (const cleanup of entry.handlers.splice(0)) {
        try { cleanup(); } catch {}
      }
      try { entry.socket?.close?.(1001, 'Editor service shutting down'); } catch {}
    }
    this.attached = false;
    this.io = null;
  }
}
