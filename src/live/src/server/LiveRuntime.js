// src/live/src/server/LiveRuntime.js
'use strict';

import { createHash, createHmac, randomUUID } from 'node:crypto';
import {
  signChecksum,
  verifyChecksum,
  createSnapshot,
  signSnapshot,
  verifySnapshot,
  normalizeKeyRing,
  assertLiveSecretConfigured,
} from '../security/checksum.js';
import { ComponentRegistry } from '../components/ComponentRegistry.js';
import { LiveComponent } from '../components/LiveComponent.js';
import { LivePropsResolver, livePropsRevision } from '../components/LiveProps.js';
import { LiveComponentTreeRegistry } from '../components/LiveComponentTreeRegistry.js';
import {
  assertPayloadLimit,
  assertSafeActionName,
  cloneJson,
  isPlainObject,
  parseBool,
  parseBytes,
  sanitizeRoomName,
  sanitizeUrlPath,
} from '../security/payload.js';
import {
  allowedActionNames,
  resolveLiveAction,
  runActionMiddleware,
  validateActionParams,
} from '../components/ActionPolicy.js';
import { LiveMetrics } from './LiveMetrics.js';
import { LiveRoomPolicy } from './LiveRoomPolicy.js';
import { LiveStateStore } from './LiveStateStore.js';
import {
  LIVE_CAPABILITY,
  LIVE_DELIVERY_STATE,
  LIVE_PACKET,
  LIVE_PROTOCOL_VERSION,
  negotiateLiveProtocol,
  protocolManifest,
} from '../protocol/LiveProtocol.js';
import { LiveOperationLedger } from '../vnext/delivery/LiveOperationLedger.js';
import { LiveActionScheduler } from '../vnext/delivery/LiveActionScheduler.js';
import { LiveResumeRegistry } from '../vnext/resume/LiveResumeRegistry.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

function cfgGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function defaultLimits(config = {}) {
  return {
    maxPacketBytes: parseBytes(config.maxPacketBytes, 512 * 1024),
    maxActionPayloadBytes: parseBytes(config.maxActionPayloadBytes, 256 * 1024),
    maxParams: boundedInteger(config.maxParams, 32, 1, 1_024),
    maxEvents: boundedInteger(config.maxEvents, 64, 0, 4_096),
    maxHtmlBytes: parseBytes(config.maxHtmlBytes, 2 * 1024 * 1024),
    snapshotTtlMs: boundedInteger(config.snapshotTtlMs, 30 * 60_000, 1_000, 24 * 60 * 60_000),
  };
}

function responseError(message, code = 'LIVE_ERROR', extra = {}) {
  return { event: 'spa:error', data: { message, code, ...extra } };
}

function publicError(error, production) {
  const code = String(error?.code || 'LIVE_ACTION_FAILED');
  const safeMessage = production && !isPublicCode(code)
    ? 'The Live action could not be completed.'
    : String(error?.message || 'Live action failed');
  return {
    name: String(error?.name || 'Error'),
    code,
    message: safeMessage,
    status: Number(error?.status || 500),
    retryable: error?.retryable === true,
  };
}

function isPublicCode(code) {
  return /^(LIVE_(ACTION|PROTOCOL|SNAPSHOT|REVISION|QUEUE|COMPONENT|ROOM|OPERATION|IDEMPOTENCY|CANCEL|RESUME|VIEW|MARKDOWN)|VALIDATION_)/.test(code);
}

export class LiveRuntime {
  constructor(app, options = {}) {
    this.app = app;
    this.config = safeResolve(app, 'config');
    this.logger = options.logger || safeResolve(app, 'logger', console) || console;

    const liveCfg = cfgGet(this.config, 'live', {}) || {};
    const envName = process.env.APP_ENV || process.env.NODE_ENV || cfgGet(this.config, 'app.env', 'production') || 'production';
    this.env = String(envName);
    this.production = this.env === 'production';
    this.trace = parseBool(options.trace ?? liveCfg.trace ?? process.env.LIVE_TRACE ?? process.env.RAWNODE_LIVE_TRACE, false);

    const keys = options.keys || liveCfg.keys || null;
    const secret = options.secret || liveCfg.secret || process.env.LIVE_SECRET || process.env.RAWNODE_LIVE_SECRET || process.env.APP_KEY || 'dev-secret-change-me';
    assertLiveSecretConfigured({ secret, keys, env: this.env });
    this.secret = secret;
    this.keys = normalizeKeyRing({ secret, keys });

    this.defaultRoom = options.defaultRoom || liveCfg.defaultRoom || 'general';
    this.spaTarget = options.spaTarget || liveCfg.spaTarget || '#app';
    this.registry = options.registry || new ComponentRegistry();
    this.onNavigate = options.onNavigate || null;
    this.viewRenderer = options.viewRenderer || safeResolve(app, 'live.viewRenderer');
    if (this.viewRenderer && typeof this.viewRenderer === 'object') this.viewRenderer.runtime = this;

    this.limits = { ...defaultLimits(liveCfg.limits || {}), ...(options.limits || {}) };
    this.navigationPolicy = { sameOrigin: true, ...(liveCfg.navigation || {}), ...(options.navigation || {}) };
    this.actionOptions = {
      explicit: parseBool(liveCfg.actions?.explicit ?? options.actions?.explicit, this.production),
      timeoutMs: boundedInteger(liveCfg.actions?.timeoutMs ?? options.actions?.timeoutMs, 30_000, 0, 10 * 60_000),
    };
    this.batchOptions = {
      enabled: parseBool(liveCfg.batching?.enabled ?? options.batching?.enabled, true),
      maxActions: boundedInteger(liveCfg.batching?.maxActions ?? options.batching?.maxActions, 64, 1, 1_000),
      maxBytes: parseBytes(liveCfg.batching?.maxBytes ?? options.batching?.maxBytes, this.limits.maxActionPayloadBytes),
      maxConcurrency: boundedInteger(liveCfg.batching?.maxConcurrency ?? options.batching?.maxConcurrency, 16, 1, 256),
    };
    this.securityOptions = {
      bindComponentInstance: parseBool(liveCfg.security?.bindComponentInstance ?? options.security?.bindComponentInstance, true),
      requireIdentityScope: parseBool(liveCfg.security?.requireIdentityScope ?? options.security?.requireIdentityScope, false),
      clockSkewMs: boundedInteger(liveCfg.security?.clockSkewMs ?? options.security?.clockSkewMs, 30_000, 0, 5 * 60_000),
    };

    this.metrics = options.metrics instanceof LiveMetrics ? options.metrics : new LiveMetrics(liveCfg.metrics || options.metrics || {});
    this.roomPolicy = options.roomPolicy || LiveRoomPolicy.fromConfig(liveCfg.rooms || liveCfg.roomPolicy || {});
    this.stateStore = options.stateStore || LiveStateStore.fromApp(app, liveCfg.state || {});
    this.propsResolver = options.propsResolver || new LivePropsResolver({
      ...(isPlainObject(liveCfg.props) ? liveCfg.props : {}),
      ...(isPlainObject(options.props) ? options.props : {}),
      production: this.production,
    });
    this.treeOptions = {
      enabled: parseBool(liveCfg.tree?.enabled ?? options.tree?.enabled, true),
      requireSignedChildren: parseBool(liveCfg.tree?.requireSignedChildren ?? options.tree?.requireSignedChildren, true),
      ...(isPlainObject(liveCfg.tree) ? liveCfg.tree : {}),
      ...(isPlainObject(options.tree) ? options.tree : {}),
    };
    this.treeRegistry = options.treeRegistry || new LiveComponentTreeRegistry({
      ...this.treeOptions,
      strictKeys: this.treeOptions.strictKeys ?? this.production,
      logger: this.logger,
      metrics: this.metrics,
    });
    this._ownsTreeRegistry = !options.treeRegistry;

    const delivery = { ...(liveCfg.delivery || {}), ...(options.delivery || {}) };
    this.operationLedger = options.operationLedger || new LiveOperationLedger({
      maxEntries: delivery.maxEntries ?? liveCfg.idempotency?.maxEntries ?? options.idempotency?.maxEntries,
      ttlMs: delivery.ttlMs,
      maxResultBytes: delivery.maxResultBytes ?? this.limits.maxHtmlBytes,
    });
    this.scheduler = options.scheduler || new LiveActionScheduler({
      ...(liveCfg.scheduler || {}),
      ...(options.schedulerOptions || {}),
      defaultTimeoutMs: this.actionOptions.timeoutMs,
    });
    this.resumeRegistry = options.resumeRegistry || new LiveResumeRegistry({
      secret: primarySecret(this.keys, this.secret),
      ...(liveCfg.resume || {}),
      ...(options.resume || {}),
    });
    this.identityResolver = typeof options.identityResolver === 'function'
      ? options.identityResolver
      : defaultIdentityResolver;

    this._idempotency = new Map();
    this._idempotencyMax = Number(liveCfg.idempotency?.maxEntries || options.idempotency?.maxEntries || 10_000);
    this._actionControllers = new Map();
    this._startedAt = Date.now();
    this._closed = false;
  }

  _trace(stage, meta) {
    if (!this.trace) return;
    let suffix = '';
    if (meta !== undefined) {
      try { suffix = ` ${JSON.stringify(meta)}`; }
      catch { suffix = ` ${String(meta)}`; }
    }
    const fn = this.logger?.debug || this.logger?.info || this.logger?.log || console.log;
    try { fn.call(this.logger, `[LiveTrace] ${stage}${suffix}`); } catch {}
  }

  register(name, ComponentClass) {
    this.registry.register(name, ComponentClass);
    return this;
  }

  manifest() {
    return {
      live: 'rawnode-live',
      generation: 5,
      env: this.env,
      uptimeMs: Date.now() - this._startedAt,
      protocol: protocolManifest({ limits: this.limits }),
      components: this.registry.list(),
      rooms: this.roomPolicy.snapshot(),
      delivery: this.operationLedger.snapshot(),
      scheduler: this.scheduler.snapshot(),
      batching: { ...this.batchOptions },
      resume: this.resumeRegistry.snapshot(),
      props: this.propsResolver.snapshot(),
      trees: this.treeRegistry.snapshot(),
      views: this.viewRenderer?.manifest?.() || null,
      metrics: this.metrics.snapshot(),
    };
  }

  health() {
    const secretConfigured = this.keys.some((entry) => String(entry.secret || '') !== 'dev-secret-change-me');
    const viewHealth = this.viewRenderer?.health?.() || null;
    return {
      ok: !this._closed && secretConfigured && !!this.registry && (!viewHealth || viewHealth.ok === true),
      env: this.env,
      closed: this._closed,
      secretConfigured,
      components: this.registry.list().length,
      rooms: this.roomPolicy.snapshot().rooms.length,
      limits: this.limits,
      protocolVersion: LIVE_PROTOCOL_VERSION,
      delivery: this.operationLedger.snapshot(),
      scheduler: this.scheduler.snapshot(),
      resume: this.resumeRegistry.snapshot(),
      props: this.propsResolver.snapshot(),
      trees: this.treeRegistry.snapshot(),
      views: viewHealth,
    };
  }

  async renderComponent(name, props = {}, ctx = {}) {
    return (await this.renderComponentResult(name, props, ctx)).html;
  }

  async renderComponentResult(name, props = {}, ctx = {}) {
    const started = this.metrics.start();
    try {
      if (!this.treeOptions.enabled) return await this._renderFlatComponent(name, props, ctx);
      const ComponentClass = this.registry.resolve(name);
      const identity = await this._resolveIdentity(ctx.connection || null, null, ctx);
      const resolvedProps = await this.propsResolver.resolve(ComponentClass, props, {
        runtime: this,
        componentName: name,
        identity,
        phase: 'initial-render',
      });
      const session = this.treeRegistry.beginRender({
        componentName: name,
        componentId: ctx.cid || null,
        treeId: ctx.treeId || null,
        rootId: ctx.rootId || null,
        identity,
      });
      try {
        const node = session.mountTarget({
          key: ctx.key || '@root',
          rootTag: ComponentClass.rootTag || 'div',
          parentId: ctx.parentId || null,
          path: ctx.treePath || '/',
          depth: ctx.depth || 0,
        });
        const component = await this._prepareTreeComponent(ComponentClass, node, resolvedProps, {
          ...ctx,
          ...identity,
          name,
          treeSession: session,
          initial: true,
        });
        return await this._renderTreeProjection(component, name, {
          session,
          node,
          identity,
          completeTree: true,
          protocolVersion: LIVE_PROTOCOL_VERSION,
        });
      } catch (error) {
        await session.abort('initial-render-failed').catch(() => {});
        throw error;
      }
    } finally {
      this.metrics.time('render_component_duration_ms', started, { component: metricLabel(name) });
      this.metrics.inc('render_component_total', 1, { component: metricLabel(name) });
    }
  }

  onConnect(connection) {
    this.metrics.inc('connections_total', 1, { transport: connection?.transport || 'unknown' });
    if (this.defaultRoom) this.handleJoin(connection, this.defaultRoom).catch(() => {});
  }

  async onDisconnect(connection) {
    const token = connection?.meta?.resumeToken;
    if (!token) return false;
    const connectionId = String(connection?.id?.() || '');
    const operations = Array.from(this._actionControllers.entries())
      .filter(([, record]) => !record?.connectionId || record.connectionId === connectionId)
      .slice(0, 512)
      .map(([operationId]) => operationId);
    this.resumeRegistry.refresh(token, {
      protocolVersion: connection?.meta?.protocolVersion || 1,
      capabilities: connection?.meta?.capabilities || [],
      rooms: connection?.rooms || [],
      lastClientSequence: connection?.clientSequence || 0,
      lastServerSequence: connection?.serverSequence || 0,
      operationIds: operations,
    });
    return true;
  }

  async handleHello(connection, payload = {}) {
    const request = isPlainObject(payload) ? payload : {};
    const negotiation = negotiateLiveProtocol(request);
    const identity = await this._resolveIdentity(connection, request);
    connection.meta.protocolVersion = negotiation.protocolVersion;
    connection.meta.capabilities = new Set(negotiation.capabilities);
    connection.meta.identity = identity;

    let recovered = false;
    let resumeRecord = null;
    const incomingToken = typeof request.resumeToken === 'string' ? request.resumeToken : null;
    if (incomingToken) {
      const resolution = this.resumeRegistry.resolve(incomingToken);
      if (resolution.ok && scopeMatches(resolution.record, identity)) {
        recovered = true;
        resumeRecord = resolution.record;
        await this._restoreRooms(connection, resolution.record.rooms);
      }
    }

    const issued = recovered
      ? this.resumeRegistry.refresh(incomingToken, {
          protocolVersion: negotiation.protocolVersion,
          capabilities: negotiation.capabilities,
          rooms: connection.rooms,
        })
      : this.resumeRegistry.issue(connection, {
          protocolVersion: negotiation.protocolVersion,
          capabilities: negotiation.capabilities,
          rooms: connection.rooms,
          identityHash: identity.userHash,
          tenantId: identity.tenantId,
        });

    connection.meta.resumeToken = issued.token;
    const pendingOperationIds = Array.isArray(request.pendingOperationIds)
      ? request.pendingOperationIds.slice(0, 64).map(String)
      : [];
    const operations = pendingOperationIds
      .map((operationId) => this.operationLedger.get(operationId))
      .filter((record) => record && operationVisible(record, identity, connection))
      .map((record) => operationSummary(record));
    connection.send(LIVE_PACKET.HELLO_ACK, {
      protocolVersion: negotiation.protocolVersion,
      capabilities: negotiation.capabilities,
      connectionId: connection.id(),
      resumeToken: issued.token,
      resumeExpiresAt: issued.record?.expiresAt || issued.expiresAt,
      recovered,
      rehydrate: !recovered && !!incomingToken,
      lastClientSequence: resumeRecord?.lastClientSequence || 0,
      lastServerSequence: resumeRecord?.lastServerSequence || 0,
      operations,
      protocol: protocolManifest({ limits: this.limits }),
    });
    this.metrics.inc('protocol_negotiations_total', 1, { version: String(negotiation.protocolVersion) });
    return negotiation;
  }

  async handleResume(connection, payload = {}) {
    const token = typeof payload?.resumeToken === 'string' ? payload.resumeToken : connection?.meta?.resumeToken;
    const identity = await this._resolveIdentity(connection, payload);
    const resolution = token ? this.resumeRegistry.resolve(token) : { ok: false, reason: 'missing', rehydrate: true };
    if (!resolution.ok || !scopeMatches(resolution.record, identity)) {
      connection.send(LIVE_PACKET.RESUME_RESULT, {
        ok: false,
        recovered: false,
        rehydrate: true,
        reason: resolution.reason || 'scope_mismatch',
      });
      return false;
    }

    await this._restoreRooms(connection, resolution.record.rooms);
    const requested = Array.isArray(payload.operationIds) ? payload.operationIds.slice(0, 64) : resolution.record.operationIds.slice(0, 64);
    const operations = requested
      .map((id) => this.operationLedger.get(id))
      .filter((record) => record && operationVisible(record, identity, connection))
      .map((record) => operationSummary(record));
    connection.send(LIVE_PACKET.RESUME_RESULT, {
      ok: true,
      recovered: true,
      rehydrate: false,
      rooms: Array.from(connection.rooms),
      operations,
      lastClientSequence: resolution.record.lastClientSequence,
      lastServerSequence: resolution.record.lastServerSequence,
    });
    return true;
  }

  async handleCancel(connection, payload = {}) {
    const operationId = String(payload?.operationId || payload?.actionId || '').trim();
    const identity = await this._resolveIdentity(connection, payload);
    const operation = operationId ? this.operationLedger.get(operationId) : null;
    if (!operation || !operationVisible(operation, identity, connection)) {
      connection.send(LIVE_PACKET.ACK, {
        operationId,
        status: 'rejected',
        deliveryState: LIVE_DELIVERY_STATE.OUTCOME_UNKNOWN,
        code: 'LIVE_OPERATION_NOT_CANCELLABLE',
      });
      return false;
    }

    const active = this._actionControllers.get(operationId);
    if (!active?.controller) {
      connection.send(LIVE_PACKET.ACK, {
        operationId,
        status: operation.state,
        deliveryState: operation.state,
        code: 'LIVE_OPERATION_NOT_ACTIVE',
      });
      return false;
    }

    active.controller.abort(Object.assign(new Error('Live action cancelled by client.'), {
      name: 'AbortError',
      code: 'LIVE_ACTION_CANCELLED',
    }));
    this.operationLedger.cancel(operationId);
    connection.send(LIVE_PACKET.ACK, {
      operationId,
      status: 'cancelled',
      deliveryState: LIVE_DELIVERY_STATE.CANCELLED,
    });
    return true;
  }

  async handleActionStatus(connection, payload = {}) {
    const operationId = String(payload?.operationId || payload?.actionId || '').trim();
    const identity = await this._resolveIdentity(connection, payload);
    const operation = operationId ? this.operationLedger.get(operationId) : null;
    const visible = operation && operationVisible(operation, identity, connection);
    connection.send(LIVE_PACKET.ACTION_STATUS, {
      operationId,
      found: !!visible,
      operation: visible ? operationSummary(operation, payload?.includeResult === true) : null,
    });
    return !!visible;
  }

  handlePing(connection, payload) {
    try { connection.send(LIVE_PACKET.PONG, { t: Date.now(), echo: payload ?? null }); } catch {}
  }

  async handleJoin(connection, room, payload = {}) {
    const clean = sanitizeRoomName(room, { required: true });
    const auth = await this.roomPolicy.join(connection, clean, { runtime: this, payload });
    if (!auth.ok) {
      connection.send(LIVE_PACKET.ACK, { error: auth.reason || 'room_denied', code: 'LIVE_ROOM_DENIED', room: clean, status: 'rejected' });
      this.metrics.inc('room_join_denied_total');
      return false;
    }
    connection.rooms?.add?.(clean);
    this.metrics.inc('room_join_total', 1, { room: metricRoom(clean) });
    return true;
  }

  async handleLeave(connection, room) {
    const clean = sanitizeRoomName(room, { fallback: null });
    if (!clean) return false;
    this.roomPolicy.leave(connection, clean);
    connection.rooms?.delete?.(clean);
    this.metrics.inc('room_leave_total', 1, { room: metricRoom(clean) });
    return true;
  }

  async handleDispatchSignal(connection, payload, broadcaster) {
    if (!isPlainObject(payload)) return false;
    assertPayloadLimit(payload, this.limits.maxPacketBytes, 'dispatch_signal');
    const room = sanitizeRoomName(payload.room || this.defaultRoom, { required: true });
    const event = String(payload.event || '').trim();
    if (!event) return false;
    const auth = await this.roomPolicy.authorize(room, { runtime: this, action: 'dispatch_signal', connection, payload });
    if (!auth.ok) {
      this.metrics.inc('signal_denied_total');
      return false;
    }
    broadcaster?.(room, event, { ...payload, room });
    this.metrics.inc('signals_total', 1, { event: metricLabel(event) });
    return true;
  }

  async handleNavigate(connection, payload) {
    const started = this.metrics.start();
    try {
      if (!isPlainObject(payload)) throw Object.assign(new Error('Bad navigate payload'), { code: 'LIVE_NAV_PAYLOAD_INVALID', status: 422 });
      assertPayloadLimit(payload, this.limits.maxPacketBytes, 'navigate');
      const url = sanitizeUrlPath(payload.url, this.navigationPolicy);
      if (!this.onNavigate) {
        connection.send(LIVE_PACKET.LIVE_RESPONSE, { renderId: null, events: [responseError('No server navigate handler configured', 'LIVE_NAV_HANDLER_MISSING', { url })] });
        return false;
      }

      const result = await this.onNavigate({
        url,
        cookie: payload.cookie || null,
        target: payload.target,
        morph: payload.morph,
        preserveScroll: payload.preserveScroll,
        titleStrategy: payload.titleStrategy,
        connection,
        app: this.app,
        runtime: this,
      });

      if (result?.redirect && typeof result.redirect === 'string') {
        connection.send(LIVE_PACKET.LIVE_RESPONSE, { renderId: null, events: [{ event: 'spa:redirect', data: { url: result.redirect.trim() } }] });
        return true;
      }

      const html = String(result?.html || '');
      assertPayloadLimit(html, this.limits.maxHtmlBytes, 'navigate html');
      const target = String(result?.target || this.spaTarget);
      const finalUrl = typeof result?.url === 'string' && result.url.trim() ? result.url.trim() : url;
      const events = [];
      if (finalUrl && finalUrl !== url) events.push({ event: 'spa:replace-url', data: { url: finalUrl } });
      const replaceData = { target, html };
      if (typeof result?.morph === 'boolean') replaceData.morph = result.morph;
      if (typeof result?.preserveScroll === 'boolean') replaceData.preserveScroll = result.preserveScroll;
      if (typeof result?.layout === 'string') replaceData.layout = result.layout;
      if (Array.isArray(result?.regions)) replaceData.regions = result.regions.map((entry) => String(entry).trim()).filter(Boolean);
      events.push({ event: 'dom:replace', data: replaceData });
      const titleStrategy = typeof result?.titleStrategy === 'string' ? result.titleStrategy : null;
      const title = result?.title ? String(result.title) : null;
      if ((titleStrategy === 'server' || !titleStrategy) && title) events.push({ event: 'dom:update-title', data: { title } });
      connection.send(LIVE_PACKET.LIVE_RESPONSE, { renderId: null, events });
      this.metrics.inc('navigate_total');
      return true;
    } catch (error) {
      this.logger?.error?.(`[rawnode-live] navigate error: ${error?.stack || error?.message || String(error)}`);
      connection.send(LIVE_PACKET.LIVE_RESPONSE, { renderId: null, events: [responseError(publicError(error, this.production).message, error?.code || 'LIVE_NAV_FAILED')] });
      this.metrics.inc('navigate_errors_total');
      return false;
    } finally {
      this.metrics.time('navigate_duration_ms', started);
    }
  }

  async handleLiveBatch(connection, payload = {}, broadcaster) {
    const started = this.metrics.start();
    const negotiatedVersion = Number(connection?.meta?.protocolVersion || 1);
    const capabilities = connection?.meta?.capabilities;
    const supportsBatch = capabilities instanceof Set
      ? capabilities.has(LIVE_CAPABILITY.ACTION_BATCHING)
      : Array.isArray(capabilities) && capabilities.includes(LIVE_CAPABILITY.ACTION_BATCHING);
    const batchId = String(payload?.batchId || `batch:${randomUUID()}`);

    try {
      if (!this.batchOptions.enabled || negotiatedVersion < 3 || !supportsBatch) {
        throw Object.assign(new Error('Live action batching was not negotiated.'), {
          code: 'LIVE_BATCH_CAPABILITY_REQUIRED',
          status: 426,
        });
      }
      if (!isPlainObject(payload) || !Array.isArray(payload.operations)) {
        throw Object.assign(new Error('Live batch payload must contain an operations array.'), {
          code: 'LIVE_BATCH_PAYLOAD_INVALID',
          status: 422,
        });
      }
      assertPayloadLimit(payload, this.batchOptions.maxBytes, 'live_batch');
      if (!payload.operations.length || payload.operations.length > this.batchOptions.maxActions) {
        throw Object.assign(new Error(`Live batch must contain between 1 and ${this.batchOptions.maxActions} operations.`), {
          code: 'LIVE_BATCH_ACTION_LIMIT',
          status: 413,
        });
      }

      const seen = new Set();
      const operations = payload.operations.map((raw, index) => {
        if (!isPlainObject(raw)) throw Object.assign(new Error(`Live batch operation ${index} is invalid.`), { code: 'LIVE_BATCH_OPERATION_INVALID', status: 422 });
        const operationId = String(raw.operationId || raw.actionId || `${batchId}:${index}`);
        if (seen.has(operationId)) throw Object.assign(new Error(`Duplicate operation ID in Live batch: ${operationId}`), { code: 'LIVE_BATCH_OPERATION_DUPLICATE', status: 409 });
        seen.add(operationId);
        return {
          ...raw,
          operationId,
          actionId: operationId,
          sequence: Number.isFinite(Number(raw.sequence)) ? Number(raw.sequence) : index + 1,
          batchId,
          batchIndex: index,
        };
      });

      connection.send(LIVE_PACKET.ACK, {
        protocolVersion: negotiatedVersion,
        batchId,
        status: 'queued',
        deliveryState: LIVE_DELIVERY_STATE.QUEUED,
        count: operations.length,
      });

      const results = await runPool(operations, this.batchOptions.maxConcurrency, async (operation) => ({
        operationId: operation.operationId,
        ok: await this.handleLiveAction(connection, operation, broadcaster),
      }));

      connection.send(LIVE_PACKET.ACK, {
        protocolVersion: negotiatedVersion,
        batchId,
        status: 'acknowledged',
        deliveryState: LIVE_DELIVERY_STATE.ACKNOWLEDGED,
        count: operations.length,
        results,
      });
      this.metrics.inc('live_batches_total');
      this.metrics.inc('live_batch_actions_total', operations.length);
      return true;
    } catch (error) {
      const safe = publicError(error, this.production);
      connection.send(LIVE_PACKET.ACK, {
        protocolVersion: negotiatedVersion,
        batchId,
        status: 'rejected',
        deliveryState: LIVE_DELIVERY_STATE.REJECTED,
        error: safe.message,
        code: safe.code,
      });
      this.metrics.inc('live_batch_errors_total');
      return false;
    } finally {
      this.metrics.time('live_batch_duration_ms', started);
    }
  }

  async handleLiveAction(connection, payload, broadcaster) {
    const started = this.metrics.start();
    const renderId = payload?.renderId ?? null;
    const operationId = String(payload?.operationId || payload?.actionId || renderId || '').trim();
    let admitted = false;
    let acceptedAckSent = false;
    let negotiatedVersion = Number(connection?.meta?.protocolVersion || 1);
    let name = '';
    let action = '';
    let treeSession = null;

    try {
      if (!isPlainObject(payload)) throw Object.assign(new Error('Bad live_action payload'), { code: 'LIVE_ACTION_PAYLOAD_INVALID', status: 422 });
      assertPayloadLimit(payload, this.limits.maxActionPayloadBytes, 'live_action');
      name = String(payload.name || payload.componentName || '').trim();
      action = assertSafeActionName(payload.action);
      if (!name) throw Object.assign(new Error('Missing component name'), { code: 'LIVE_COMPONENT_REQUIRED', status: 422 });
      if (Array.isArray(payload.params) && payload.params.length > this.limits.maxParams) {
        throw Object.assign(new Error('Too many action parameters'), { code: 'LIVE_ACTION_PARAMS_LIMIT', status: 413 });
      }

      const cid = payload.cid ? String(payload.cid) : payload.componentId ? String(payload.componentId) : null;
      const identity = await this._resolveIdentity(connection, payload);
      const fingerprintInput = {
        component: name,
        cid,
        action,
        params: payload.params || [],
        sync: payload.sync || null,
        snapshotNonce: payload.snapshot?.nonce || null,
        signature: payload.signature || null,
        baseRevision: payload.baseRevision ?? payload.rev ?? null,
        treeId: payload.treeId || payload.snapshot?.treeId || null,
        treeGeneration: payload.treeGeneration ?? payload.snapshot?.treeGeneration ?? null,
        componentRevision: payload.componentRevision ?? payload.snapshot?.componentRevision ?? null,
        propsRevision: payload.propsRevision ?? payload.snapshot?.propsRevision ?? null,
        childSnapshots: Array.isArray(payload.childSnapshots)
          ? payload.childSnapshots.slice(0, 512).map((entry) => ({ cid: entry?.snapshot?.cid || null, signature: entry?.signature || null }))
          : null,
        tenantId: identity.tenantId,
        userHash: identity.userHash,
      };
      const admission = this.operationLedger.admit({
        operationId,
        componentId: cid,
        componentName: name,
        action,
        requestSequence: payload.sequence,
        revision: payload.baseRevision ?? payload.rev,
        input: fingerprintInput,
        meta: {
          tenantId: identity.tenantId,
          userHash: identity.userHash,
          connectionId: String(connection?.id?.() || ''),
          resumeScope: resumeTokenScope(connection?.meta?.resumeToken),
        },
      });
      admitted = true;

      if (admission.duplicate) {
        const previous = admission.record;
        negotiatedVersion = Number(connection?.meta?.protocolVersion || 1);
        connection.send(LIVE_PACKET.ACK, negotiatedVersion >= 3 ? {
          operationId,
          actionId: operationId,
          renderId,
          duplicate: true,
          status: previous.state,
          deliveryState: previous.state,
        } : {
          renderId,
          duplicate: true,
        });
        if (previous.result) {
          connection.send(
            LIVE_PACKET.LIVE_RESPONSE,
            negotiatedVersion >= 3
              ? { ...previous.result, renderId, operationId, actionId: operationId, duplicate: true }
              : legacyActionResponse(previous.result, renderId),
          );
        }
        this.metrics.inc('live_action_idempotent_replay_total', 1, { component: metricLabel(name), action: metricLabel(action) });
        return true;
      }

      this._trace('live_action:recv', { renderId, operationId, name, action, transport: connection?.transport, cid });
      const ComponentClass = this.registry.resolve(name);
      const snapshot = await this._verifyIncomingSnapshot({ name, cid, payload, connection, identity });
      const baseRevision = finiteOrNull(payload.baseRevision ?? payload.rev);
      if (baseRevision != null && snapshot?.rev != null && Number(baseRevision) !== Number(snapshot.rev)) {
        throw Object.assign(new Error('The Live component revision is stale.'), {
          code: 'LIVE_REVISION_CONFLICT',
          status: 409,
          retryable: true,
          details: { expected: snapshot.rev, received: baseRevision },
        });
      }

      const room = sanitizeRoomName(payload.room || snapshot?.room || this.defaultRoom, { fallback: null });
      const cookie = typeof payload.cookie === 'string' ? payload.cookie : '';
      if (room) {
        const auth = await this.roomPolicy.authorize(room, { runtime: this, action: 'live_action', connection, payload, identity });
        if (!auth.ok) throw Object.assign(new Error('Room not allowed'), { code: 'LIVE_ROOM_DENIED', status: 403 });
        try { connection.join?.(room); } catch {}
      }

      let component;
      let treeNode = null;
      if (this.treeOptions.enabled && Number(snapshot?.v || 0) >= 3) {
        const childSnapshots = await this._verifyChildSnapshotBundle(payload, identity, snapshot);
        treeSession = this.treeRegistry.beginRender({
          componentName: name,
          componentId: cid || snapshot.cid,
          treeId: snapshot.treeId,
          rootId: snapshot.rootId,
          snapshot,
          signature: payload.signature,
          childSnapshots,
          identity,
        });
        treeNode = treeSession.mountTarget({
          parentId: snapshot.parentId,
          rootId: snapshot.rootId,
          key: snapshot.componentKey || '@root',
          path: snapshot.treePath || '/',
          depth: snapshot.depth || 0,
          rootTag: snapshot.rootTag || ComponentClass.rootTag || 'div',
        });
        const resolvedProps = await this._resolveSnapshotProps(ComponentClass, snapshot, treeNode, {
          runtime: this,
          componentName: name,
          componentId: treeNode.id,
          identity,
          phase: 'action-hydration',
        });
        component = await this._prepareTreeComponent(ComponentClass, treeNode, resolvedProps, {
          name,
          cid: treeNode.id,
          room,
          cookie,
          connection,
          snapshot,
          identity,
          ...identity,
          treeSession,
        });
      } else {
        component = await this._makeComponent(ComponentClass, {
          name,
          cid,
          room,
          cookie,
          connection,
          snapshot,
          ...identity,
        });
        component.hydrate(snapshot?.data ?? payload.data ?? null);
        await component.hydrated?.();
      }
      const resolved = resolveLiveAction(component, action, { strict: this.actionOptions.explicit });
      if (snapshot?.allowedActions && Array.isArray(snapshot.allowedActions) && !snapshot.allowedActions.includes(action)) {
        throw Object.assign(new Error(`Action not allowed by snapshot: ${action}`), { code: 'LIVE_ACTION_NOT_ALLOWED', status: 403 });
      }

      const params = Array.isArray(payload.params) ? payload.params.map(cloneJson) : [];
      const syncPayload = payload.sync && typeof payload.sync === 'object' ? payload.sync : null;
      const isolated = resolved.definition?.isolated === true || resolved.definition?.isolate === true;
      const schedulerKey = isolated
        ? `isolated:${operationId}`
        : `${identity.tenantId || 'global'}:${snapshot?.treeId || 'flat'}:${name}:${cid || snapshot?.cid || 'singleton'}`;
      const controller = new AbortController();
      this._actionControllers.set(operationId, {
        controller,
        connectionId: String(connection?.id?.() || ''),
        userHash: identity.userHash,
        tenantId: identity.tenantId,
      });
      negotiatedVersion = Number(connection?.meta?.protocolVersion || 1);
      this.operationLedger.transition(operationId, LIVE_DELIVERY_STATE.QUEUED);
      if (negotiatedVersion >= 3) {
        connection.send(LIVE_PACKET.ACK, {
          protocolVersion: negotiatedVersion,
          operationId,
          actionId: operationId,
          renderId,
          status: 'queued',
          deliveryState: LIVE_DELIVERY_STATE.QUEUED,
        });
      }

      const response = await this.scheduler.schedule(schedulerKey, async ({ signal }) => {
        this.operationLedger.transition(operationId, LIVE_DELIVERY_STATE.ACCEPTED);
        connection.send(LIVE_PACKET.ACK, negotiatedVersion >= 3 ? {
          protocolVersion: negotiatedVersion,
          operationId,
          actionId: operationId,
          renderId,
          status: 'accepted',
          deliveryState: LIVE_DELIVERY_STATE.ACCEPTED,
        } : {
          renderId,
          status: 'accepted',
        });
        acceptedAckSent = true;

        const actionContext = {
          app: this.app,
          runtime: this,
          component,
          connection,
          name,
          action,
          params,
          payload,
          room,
          cid,
          renderId,
          operationId,
          signal,
          identity,
          startedAt: Date.now(),
        };
        const runAction = async () => {
          throwIfAborted(signal);
          if (syncPayload) component.applySync(syncPayload);
          await runActionMiddleware(component, resolved.definition, actionContext);
          throwIfAborted(signal);
          await validateActionParams(resolved.definition, params, actionContext);
          await component.beforeAction?.(actionContext);
          throwIfAborted(signal);
          const result = await resolved.handler(...params);
          actionContext.result = result;
          throwIfAborted(signal);
          await component.afterAction?.(actionContext);
          return result;
        };
        if (typeof component._persistRun === 'function') await component._persistRun(runAction);
        else await runAction();

        const rendered = await this._renderActionResponse(component, name, {
          cid,
          renderId,
          operationId,
          identity,
          protocolVersion: Number(connection?.meta?.protocolVersion || 1),
          responseSequence: Number(connection?.serverSequence || 0) + 1,
        });
        connection.send(
          LIVE_PACKET.LIVE_RESPONSE,
          negotiatedVersion >= 3 ? rendered : legacyActionResponse(rendered, renderId),
        );
        await this._broadcastIfNeeded({ component, name, response: rendered, room, broadcaster, renderId });
        return rendered;
      }, {
        signal: controller.signal,
        timeoutMs: this.actionOptions.timeoutMs,
      });

      this.operationLedger.commit(operationId, { ...response, renderId: null }, {
        revision: response.revision,
        responseSequence: response.responseSequence,
      });
      this.metrics.inc('live_actions_total', 1, { component: metricLabel(name), action: metricLabel(action) });
      this.metrics.observe('live_patch_bytes', typeof response.html === 'string' ? response.html.length : 0, { component: metricLabel(name) });
      this._trace('live_action:live_response', { renderId, operationId, name, action, durationMs: Math.round(this.metrics.start() - started) });
      return true;
    } catch (error) {
      if (treeSession) await treeSession.abort('action-render-failed').catch(() => {});
      const safe = publicError(error, this.production);
      this.logger?.warn?.(`[rawnode-live] action failed: ${error?.message || error}`);
      if (admitted) {
        try { this.operationLedger.reject(operationId, error); } catch {}
      }
      try {
        if (negotiatedVersion >= 3) {
          connection.send(LIVE_PACKET.ACK, {
            protocolVersion: negotiatedVersion,
            operationId,
            actionId: operationId,
            renderId,
            status: 'rejected',
            deliveryState: error?.code === 'LIVE_ACTION_CANCELLED' ? LIVE_DELIVERY_STATE.CANCELLED : LIVE_DELIVERY_STATE.REJECTED,
            error: safe.message,
            code: safe.code,
            retryable: safe.retryable,
          });
        } else if (!acceptedAckSent) {
          connection.send(LIVE_PACKET.ACK, { renderId, error: safe.message, code: safe.code });
        }
      } catch {}
      try {
        connection.send(LIVE_PACKET.LIVE_RESPONSE, negotiatedVersion >= 3 ? {
          protocolVersion: negotiatedVersion,
          operationId,
          actionId: operationId,
          renderId,
          status: 'rejected',
          errors: [safe],
          events: [responseError(safe.message, safe.code)],
        } : {
          renderId,
          events: [responseError(safe.message, safe.code)],
        });
      } catch {}
      this.metrics.inc('live_action_errors_total', 1, { component: metricLabel(name || 'unknown') });
      return false;
    } finally {
      if (operationId) this._actionControllers.delete(operationId);
      this.metrics.time('live_action_duration_ms', started);
    }
  }

  async _makeComponent(ComponentClass, context = {}) {
    const view = safeResolve(this.app, 'view');
    return new ComponentClass({
      app: this.app,
      view,
      viewRenderer: this.viewRenderer,
      live: this,
      logger: this.logger,
      ...context,
    });
  }

  async _renderFlatComponent(name, props = {}, ctx = {}) {
    const ComponentClass = this.registry.resolve(name);
    const identity = await this._resolveIdentity(ctx.connection || null, null, ctx);
    const resolvedProps = await this.propsResolver.resolve(ComponentClass, props, {
      runtime: this,
      componentName: name,
      identity,
      phase: 'flat-initial-render',
    });
    const component = await this._makeComponent(ComponentClass, { ...ctx, ...identity, name });
    if (!(component instanceof LiveComponent)) this.logger?.warn?.('[rawnode-live] Component does not extend LiveComponent:', name);
    component._setResolvedProps?.(resolvedProps);

    // Legacy components without a formal schema receive the same values they
    // always received. Declared sensitive props remain available through
    // `this.protectedProps`, but are never implicitly copied into public state.
    await component.mount(resolvedProps.publicProps);
    const html = await this._renderSignedComponent(component, name, {
      cid: ctx.cid || null,
      props: resolvedProps.publicProps,
      identity,
    });
    return {
      html,
      view: publicLiveViewProjection(component._lastLiveViewRender),
    };
  }

  _applyNodeProps(node, resolution) {
    if (!node || !resolution) return node;
    node.props = cloneJson(resolution.props || {});
    node.publicProps = cloneJson(resolution.publicProps || {});
    node.protectedProps = cloneJson(resolution.protectedProps || {});
    node.sensitiveProps = Array.from(resolution.sensitive || []);
    node.propsRevision = resolution.revision || null;
    node.publicPropsRevision = resolution.publicRevision || null;
    return node;
  }

  async _prepareTreeComponent(ComponentClass, node, resolvedProps, context = {}) {
    const previousProps = cloneJson(node.props || {});
    const previousRevision = node.propsRevision || null;
    const existing = node.instance instanceof ComponentClass ? node.instance : null;
    const component = existing || await this._makeComponent(ComponentClass, {
      ...context,
      cid: node.id,
      treeId: node.treeId,
      rootId: node.rootId,
      parentId: node.parentId,
      componentKey: node.key,
      treePath: node.path,
      depth: node.depth,
      treeGeneration: node.generation,
      componentRevision: node.componentRevision,
      propsRevision: node.propsRevision,
      publicPropsRevision: node.publicPropsRevision,
      stateRevision: node.stateRevision,
      renderRevision: node.renderRevision,
      treeNode: node,
    });

    if (!(component instanceof LiveComponent)) {
      this.logger?.warn?.('[rawnode-live] Component does not extend LiveComponent:', node.name);
    }

    let reconciliation = null;
    if (previousRevision && previousRevision !== resolvedProps.revision) {
      reconciliation = await this.propsResolver.reconcile(ComponentClass, previousProps, resolvedProps.props, {
        runtime: this,
        component,
        componentId: node.id,
        treeId: node.treeId,
        identity: context.identity || { userHash: context.userHash, tenantId: context.tenantId },
        phase: 'prop-reconciliation',
      });
      if (reconciliation.changed) {
        await component.propsUpdating?.(reconciliation.changes, {
          runtime: this,
          component,
          node,
          previous: reconciliation.before,
          next: reconciliation.after,
        });
      }
    }

    this._applyNodeProps(node, resolvedProps);
    component._setResolvedProps?.(resolvedProps);
    component._setTreeContext?.(node, context.treeSession || null);
    node.instance = component;

    const snapshot = context.snapshot && typeof context.snapshot === 'object' ? context.snapshot : null;
    if (snapshot) {
      component.hydrate(snapshot.data ?? null);
      component._mounted = true;
      await component.hydrated?.();
    } else if (!existing || component._mounted !== true) {
      // Preserve legacy mount semantics for components without a prop schema,
      // while ensuring sensitive declared props are not copied into the
      // browser-visible state by the base LiveComponent.mount() implementation.
      await component.mount(resolvedProps.publicProps);
    }

    if (reconciliation?.changed) {
      await component.propsUpdated?.(reconciliation.changes, {
        runtime: this,
        component,
        node,
        previous: reconciliation.before,
        next: reconciliation.after,
      });
    }

    return component;
  }

  async renderChild(parent, name, props = {}, options = {}) {
    if (!this.treeOptions.enabled) {
      return await this.renderComponent(name, props, {
        ...options,
        connection: parent?.connection || null,
        room: parent?.room || null,
      });
    }
    const session = parent?._treeSession;
    const parentNode = parent?._treeNode;
    if (!session || !parentNode) {
      throw Object.assign(new Error('Nested Live rendering requires an active server component tree session.'), {
        code: 'LIVE_CHILD_TREE_SESSION_REQUIRED',
        status: 409,
      });
    }

    const ComponentClass = this.registry.resolve(name);
    const identity = Object.freeze({
      userHash: parent.userHash == null ? null : String(parent.userHash),
      tenantId: parent.tenantId == null ? null : String(parent.tenantId),
    });
    const resolvedProps = await this.propsResolver.resolve(ComponentClass, props, {
      runtime: this,
      parent,
      componentName: name,
      identity,
      phase: 'child-render',
      unknown: options.unknownProps,
    });
    const relationship = session.resolveChild(parentNode, name, resolvedProps, {
      ...options,
      rootTag: options.rootTag || ComponentClass.rootTag || 'div',
      deferProps: true,
    });

    let reconciliation = null;
    if (!relationship.created && relationship.previousPropsRevision && relationship.previousPropsRevision !== resolvedProps.revision) {
      reconciliation = await this.propsResolver.reconcile(ComponentClass, relationship.previousProps, resolvedProps.props, {
        runtime: this,
        parent,
        componentName: name,
        componentId: relationship.node.id,
        identity,
        phase: 'child-prop-reconciliation',
      });
    }
    if (relationship.canReuseHtml && !reconciliation?.changed) {
      session.commitChildProps(relationship, resolvedProps);
      return session.reuseChild(relationship.node);
    }

    const component = await this._prepareTreeComponent(ComponentClass, relationship.node, resolvedProps, {
      app: this.app,
      live: this,
      name,
      room: options.room || parent.room || null,
      cookie: parent.cookie || null,
      connection: parent.connection || null,
      userHash: identity.userHash,
      tenantId: identity.tenantId,
      identity,
      treeSession: session,
      snapshot: relationship.snapshot || null,
      parent,
    });
    session.commitChildProps(relationship, resolvedProps);
    const projection = await this._renderTreeProjection(component, name, {
      session,
      node: relationship.node,
      identity,
      completeTree: false,
      targeted: !relationship.created && (relationship.propsChanged || options.refresh === true),
      protocolVersion: LIVE_PROTOCOL_VERSION,
    });
    return projection.html;
  }

  async _renderTreeProjection(component, name, options = {}) {
    const session = options.session || component?._treeSession;
    const node = options.node || component?._treeNode;
    if (!session || !node) throw Object.assign(new Error('Live tree render projection requires an active node and session.'), { code: 'LIVE_TREE_RENDER_CONTEXT_REQUIRED', status: 500 });

    component._setTreeContext?.(node, session);
    const rendered = await component.renderContent({
      name,
      cid: node.id,
      treeId: node.treeId,
      parentId: node.parentId,
      componentKey: node.key,
    });
    if (options.completeTree === true) await session.complete();

    const data = component.dehydrate();
    await component.dehydrateHook?.(data);
    const stateRevision = livePropsRevision(data ?? null);
    session.markRendered(node, {
      state: data,
      instance: component,
      rootTag: component.constructor.rootTag || node.rootTag || 'div',
      stateRevision,
    });
    component._setTreeContext?.(node, session);

    const treeResult = session.result();
    const checksum = signChecksum({ secret: this.secret, componentName: name, data });
    const trustedIdentity = options.identity || { userHash: component.userHash ?? null, tenantId: component.tenantId ?? null };
    const revision = data?.[component.constructor.persistRevField || 'rev'] ?? data?.rev ?? null;
    const children = treeChildManifest(this.treeRegistry, node);
    const snapshot = createSnapshot({
      version: 3,
      componentName: name,
      data,
      props: cloneJson(node.publicProps || component.publicProps || {}),
      cid: node.id,
      userHash: trustedIdentity.userHash,
      tenantId: trustedIdentity.tenantId,
      ttlMs: this.limits.snapshotTtlMs,
      allowedActions: allowedActionNames(component.constructor),
      rev: revision,
      treeId: node.treeId,
      rootId: node.rootId,
      parentId: node.parentId,
      componentKey: node.key,
      treePath: node.path,
      depth: node.depth,
      treeGeneration: treeResult.treeGeneration,
      componentRevision: node.componentRevision,
      propsRevision: node.propsRevision,
      publicPropsRevision: node.publicPropsRevision,
      stateRevision: node.stateRevision,
      renderRevision: node.renderRevision,
      rootTag: node.rootTag,
      children,
    });
    const signature = signSnapshot({ keys: this.keys, snapshot });
    const html = await component.wrapContent(rendered.inner, {
      name,
      dataJson: JSON.stringify(data ?? null),
      checksum,
      listenersJson: JSON.stringify(component.getListeners?.() ?? Object.create(null)),
      snapshotJson: JSON.stringify(snapshot),
      signature,
      cid: node.id,
      renderContext: rendered.context,
    });
    assertPayloadLimit(html, this.limits.maxHtmlBytes, 'component html');
    session.markRendered(node, {
      html,
      snapshot,
      signature,
      checksum,
      instance: component,
    }, {
      finalizeOnly: true,
      targeted: options.targeted === true,
    });
    component._setTreeContext?.(node, session);

    return {
      html,
      data,
      state: data,
      checksum,
      snapshot,
      signature,
      revision,
      treeId: node.treeId,
      rootId: node.rootId,
      parentId: node.parentId,
      componentKey: node.key,
      treeGeneration: treeResult.treeGeneration,
      componentRevision: node.componentRevision,
      propsRevision: node.propsRevision,
      publicPropsRevision: node.publicPropsRevision,
      stateRevision: node.stateRevision,
      renderRevision: node.renderRevision,
      view: publicLiveViewProjection(component._lastLiveViewRender),
      childOperations: options.completeTree === true ? treeResult.childOperations : undefined,
      tree: options.completeTree === true ? treeResult.manifest : undefined,
    };
  }

  async _verifyChildSnapshotBundle(payload, identity, rootSnapshot) {
    if (!this.treeOptions.enabled || Number(rootSnapshot?.v || 0) < 3) return [];
    const entries = Array.isArray(payload?.childSnapshots) ? payload.childSnapshots : [];
    if (!entries.length) return [];
    if (entries.length > this.treeRegistry.maxSnapshotNodes) {
      throw Object.assign(new Error('Live child snapshot count exceeds the configured limit.'), {
        code: 'LIVE_TREE_SNAPSHOT_NODE_LIMIT',
        status: 413,
        details: { count: entries.length, max: this.treeRegistry.maxSnapshotNodes },
      });
    }
    assertPayloadLimit(entries, this.treeRegistry.maxSnapshotBytes, 'Live child snapshot bundle');
    const verified = [];
    const seen = new Set();
    for (const entry of entries) {
      if (!isPlainObject(entry) || !isPlainObject(entry.snapshot)) {
        throw Object.assign(new Error('Live child snapshot bundle is invalid.'), { code: 'LIVE_TREE_SNAPSHOT_BUNDLE_INVALID', status: 422 });
      }
      if (this.treeOptions.requireSignedChildren && typeof entry.signature !== 'string') {
        throw Object.assign(new Error('Live child snapshot signature is required.'), { code: 'LIVE_TREE_SNAPSHOT_SIGNATURE_REQUIRED', status: 419 });
      }
      const child = entry.snapshot;
      const id = String(child.cid || '');
      if (!id || seen.has(id)) {
        throw Object.assign(new Error('Live child snapshot identity is missing or duplicated.'), { code: 'LIVE_TREE_SNAPSHOT_DUPLICATE', status: 409 });
      }
      seen.add(id);
      const result = verifySnapshot({
        keys: this.keys,
        snapshot: child,
        signature: entry.signature,
        componentName: child.component,
        cid: id,
        userHash: identity.userHash,
        tenantId: identity.tenantId,
        treeId: rootSnapshot.treeId,
        rootId: rootSnapshot.rootId,
        requireScope: this.securityOptions.requireIdentityScope,
        clockSkewMs: this.securityOptions.clockSkewMs,
      });
      if (!result.ok || Number(result.snapshot?.v || 0) < 3 || result.snapshot.parentId == null) {
        throw Object.assign(new Error(`Child snapshot verification failed: ${result.reason || 'invalid_tree_snapshot'}`), {
          code: `LIVE_TREE_SNAPSHOT_${String(result.reason || 'INVALID').toUpperCase()}`,
          status: 419,
        });
      }
      verified.push({ snapshot: result.snapshot, signature: entry.signature });
    }
    validateChildSnapshotTopology(rootSnapshot, verified.map((entry) => entry.snapshot));
    return verified;
  }

  async _resolveSnapshotProps(ComponentClass, snapshot, node, context = {}) {
    if (!snapshot || Number(snapshot.v || 0) < 3) {
      return await this.propsResolver.resolve(ComponentClass, snapshot?.props || {}, context);
    }
    const fullProps = node?.propsRevision === snapshot.propsRevision && node?.props
      ? cloneJson(node.props)
      : { ...(isPlainObject(snapshot.props) ? cloneJson(snapshot.props) : {}), ...(isPlainObject(node?.protectedProps) ? cloneJson(node.protectedProps) : {}) };
    const result = await this.propsResolver.resolve(ComponentClass, fullProps, context);
    if (snapshot.publicPropsRevision && result.publicRevision !== snapshot.publicPropsRevision) {
      throw Object.assign(new Error('Signed Live public props revision does not match the resolved prop contract.'), { code: 'LIVE_PROP_PUBLIC_REVISION_MISMATCH', status: 419 });
    }
    if (snapshot.propsRevision && result.revision !== snapshot.propsRevision) {
      throw Object.assign(new Error('Protected Live props are unavailable or the prop contract has changed.'), {
        code: 'LIVE_PROTECTED_PROPS_UNAVAILABLE',
        status: 409,
        retryable: true,
      });
    }
    return result;
  }

  async _verifyIncomingSnapshot({ name, cid, payload, connection, identity = null }) {
    if (payload.snapshot && payload.signature) {
      const trustedIdentity = identity || await this._resolveIdentity(connection, payload);
      const bindCid = this.securityOptions.bindComponentInstance && payload.snapshot?.cid != null ? cid : undefined;
      const result = verifySnapshot({
        keys: this.keys,
        snapshot: payload.snapshot,
        signature: payload.signature,
        componentName: name,
        cid: bindCid,
        userHash: trustedIdentity.userHash,
        tenantId: trustedIdentity.tenantId,
        requireScope: this.securityOptions.requireIdentityScope,
        clockSkewMs: this.securityOptions.clockSkewMs,
      });
      if (!result.ok) {
        throw Object.assign(new Error(`Snapshot verification failed: ${result.reason}`), {
          code: `LIVE_SNAPSHOT_${String(result.reason || 'INVALID').toUpperCase()}`,
          status: 419,
        });
      }
      return result.snapshot;
    }

    const legacyData = payload.data ?? null;
    const ok = verifyChecksum({ secret: this.secret, componentName: name, data: legacyData, checksum: payload.checksum });
    if (!ok) throw Object.assign(new Error('Checksum mismatch'), { code: 'LIVE_CHECKSUM_MISMATCH', status: 419 });
    return { v: 1, component: name, cid, data: legacyData, allowedActions: null, rev: legacyData?.rev ?? null };
  }

  async _renderSignedComponent(component, name, { cid = null, props = null, identity = null } = {}) {
    const data = component.dehydrate();
    await component.dehydrateHook?.(data);
    const checksum = signChecksum({ secret: this.secret, componentName: name, data });
    const trustedIdentity = identity || { userHash: component.userHash ?? null, tenantId: component.tenantId ?? null };
    const snapshot = createSnapshot({
      componentName: name,
      data,
      props,
      cid,
      userHash: trustedIdentity.userHash,
      tenantId: trustedIdentity.tenantId,
      ttlMs: this.limits.snapshotTtlMs,
      allowedActions: allowedActionNames(component.constructor),
      rev: data?.[component.constructor.persistRevField || 'rev'] ?? data?.rev ?? null,
    });
    const signature = signSnapshot({ keys: this.keys, snapshot });

    return await component.renderRoot({
      name,
      dataJson: JSON.stringify(data ?? null),
      checksum,
      listenersJson: JSON.stringify(component.getListeners?.() ?? Object.create(null)),
      snapshotJson: JSON.stringify(snapshot),
      signature,
      cid,
    });
  }

  async _renderActionResponse(component, name, options = {}) {
    const started = this.metrics.start();
    let projection;

    if (this.treeOptions.enabled && component?._treeSession && component?._treeNode) {
      projection = await this._renderTreeProjection(component, name, {
        session: component._treeSession,
        node: component._treeNode,
        identity: options.identity || null,
        completeTree: true,
        protocolVersion: options.protocolVersion || 1,
      });
    } else {
      const html = await this._renderSignedComponent(component, name, {
        cid: options.cid || null,
        identity: options.identity || null,
      });
      assertPayloadLimit(html, this.limits.maxHtmlBytes, 'component html');

      const data = component.dehydrate();
      const checksum = signChecksum({ secret: this.secret, componentName: name, data });
      const identity = options.identity || { userHash: component.userHash ?? null, tenantId: component.tenantId ?? null };
      const revision = data?.[component.constructor.persistRevField || 'rev'] ?? data?.rev ?? null;
      const snapshot = createSnapshot({
        componentName: name,
        data,
        cid: options.cid || null,
        userHash: identity.userHash,
        tenantId: identity.tenantId,
        ttlMs: this.limits.snapshotTtlMs,
        allowedActions: allowedActionNames(component.constructor),
        rev: revision,
      });
      const signature = signSnapshot({ keys: this.keys, snapshot });
      projection = {
        html,
        data,
        state: data,
        checksum,
        snapshot,
        signature,
        revision,
        view: publicLiveViewProjection(component._lastLiveViewRender),
      };
    }

    const events = component.takeBrowserEvents ? component.takeBrowserEvents() : [];
    if (events.length > this.limits.maxEvents) throw Object.assign(new Error('Too many browser events emitted'), { code: 'LIVE_EVENT_LIMIT', status: 413 });

    this.metrics.time('live_render_duration_ms', started, { component: metricLabel(name) });
    return {
      protocolVersion: options.protocolVersion || 1,
      operationId: options.operationId || null,
      actionId: options.operationId || null,
      renderId: options.renderId ?? null,
      componentId: options.cid || component?.cid || null,
      componentName: name,
      status: 'acknowledged',
      deliveryState: LIVE_DELIVERY_STATE.ACKNOWLEDGED,
      responseSequence: options.responseSequence ?? null,
      ...projection,
      events: events.length ? events : undefined,
    };
  }

  async _broadcastIfNeeded({ component, name, response, room, broadcaster, renderId }) {
    if (typeof broadcaster !== 'function') return;
    const broadcastRoom = component.getBroadcastRoom?.(this.defaultRoom) || room || null;
    if (!broadcastRoom) return;
    const auth = await this.roomPolicy.authorize(broadcastRoom, { runtime: this, action: 'broadcast', component });
    if (!auth.ok) return;
    broadcaster(broadcastRoom, 'live:update', {
      name,
      room: broadcastRoom,
      html: response.html,
      data: response.data,
      checksum: response.checksum,
      snapshot: response.snapshot,
      signature: response.signature,
      revision: response.revision,
    });
    this.metrics.inc('live_broadcasts_total', 1, { component: metricLabel(name) });
    this._trace('live_action:broadcast', { renderId, room: broadcastRoom, name });
  }

  async _resolveIdentity(connection, payload = null, context = null) {
    const raw = await this.identityResolver({
      app: this.app,
      runtime: this,
      connection,
      socket: connection?.socket || null,
      payload,
      context,
    });
    const userId = raw?.userId ?? raw?.user?.id ?? raw?.user?._id ?? null;
    const userHash = raw?.userHash ?? (userId == null ? null : createHmac('sha256', primarySecret(this.keys, this.secret)).update(String(userId)).digest('base64url'));
    const tenantId = raw?.tenantId ?? raw?.tenant?.id ?? raw?.tenant?._id ?? null;
    return Object.freeze({
      userHash: userHash == null ? null : String(userHash),
      tenantId: tenantId == null ? null : String(tenantId),
    });
  }

  async _restoreRooms(connection, rooms = []) {
    const restored = [];
    for (const room of Array.isArray(rooms) ? rooms.slice(0, 256) : []) {
      const clean = sanitizeRoomName(room, { fallback: null });
      if (!clean) continue;
      const authorization = await this.roomPolicy.authorize(clean, { runtime: this, action: 'resume', connection });
      if (!authorization.ok) continue;
      try { connection.join(clean); restored.push(clean); } catch {}
    }
    return restored;
  }

  _idempotencyKey(name, cid, actionId) {
    if (!actionId) return null;
    return `${name}:${cid || 'none'}:${String(actionId).slice(0, 160)}`;
  }

  _rememberIdempotent(key, response) {
    this._idempotency.set(key, response);
    if (this._idempotency.size > this._idempotencyMax) {
      const first = this._idempotency.keys().next().value;
      if (first) this._idempotency.delete(first);
    }
  }

  async close() {
    if (this._closed) return;
    this._closed = true;
    for (const record of this._actionControllers.values()) {
      try { record?.controller?.abort(Object.assign(new Error('RawNode Live is shutting down.'), { code: 'LIVE_SHUTDOWN' })); } catch {}
    }
    this._actionControllers.clear();
    this.scheduler.close();
    this.operationLedger.close();
    this.resumeRegistry.close();
    await this.treeRegistry?.close?.();
  }
}

function treeChildManifest(registry, node) {
  if (!registry || !node?.childIds) return [];
  const output = [];
  for (const id of node.childIds) {
    const child = registry.getNode(id, node.treeId);
    if (!child) continue;
    output.push({
      id: child.id,
      name: child.name,
      key: child.key,
      parentId: child.parentId,
      componentRevision: child.componentRevision,
      propsRevision: child.propsRevision,
      stateRevision: child.stateRevision,
      renderRevision: child.renderRevision,
    });
  }
  return output.sort((left, right) => left.id.localeCompare(right.id));
}

function legacyActionResponse(response, renderId) {
  return {
    renderId: renderId ?? null,
    html: response?.html || '',
    data: response?.data ?? null,
    checksum: response?.checksum ?? null,
    snapshot: response?.snapshot ?? null,
    signature: response?.signature ?? null,
    events: response?.events,
  };
}

function resumeTokenScope(token) {
  if (!token) return null;
  return createHash('sha256').update(String(token)).digest('base64url');
}

function operationVisible(record, identity, connection) {
  if (!record) return false;
  const meta = record.meta || {};
  if (meta.userHash != null && meta.userHash !== identity.userHash) return false;
  if (meta.tenantId != null && meta.tenantId !== identity.tenantId) return false;

  // Authenticated/tenant-scoped operations are fully scoped above. Anonymous
  // operations additionally require the same signed resume session or the same
  // physical connection so an operation ID alone is never an authorization key.
  if (meta.userHash == null && meta.tenantId == null) {
    const resumeScope = resumeTokenScope(connection?.meta?.resumeToken);
    const connectionId = String(connection?.id?.() || '');
    if (meta.resumeScope && resumeScope === meta.resumeScope) return true;
    if (meta.connectionId && connectionId === meta.connectionId) return true;
    return false;
  }
  return true;
}

function operationSummary(record, includeResult = false) {
  if (!record) return null;
  return Object.freeze({
    operationId: record.operationId,
    state: record.state,
    componentId: record.componentId,
    componentName: record.componentName,
    action: record.action,
    requestSequence: record.requestSequence,
    responseSequence: record.responseSequence,
    revision: record.revision,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    expiresAt: record.expiresAt,
    duplicates: record.duplicates,
    error: record.error || null,
    result: includeResult ? record.result || null : undefined,
  });
}

async function defaultIdentityResolver({ connection, context }) {
  const socket = connection?.socket;
  const request = socket?.request || socket?.req || socket?.handshake?.request || context?.request || context?.req || null;

  // Identity must come from server-established request/socket context. The
  // RawSocketClient authentication payload is intentionally excluded: a client
  // may present credentials there, but only Auth/Session/Access middleware may
  // turn those credentials into a trusted principal or tenant.
  const user = request?.user
    || socket?.user
    || socket?.context?.user
    || socket?.handshake?.user
    || connection?.meta?.authenticatedUser
    || context?.user
    || null;
  const tenant = request?.tenant
    || socket?.tenant
    || socket?.context?.tenant
    || socket?.handshake?.tenant
    || connection?.meta?.authenticatedTenant
    || context?.tenant
    || null;
  return {
    userId: user?.id ?? user?._id ?? request?.auth?.userId ?? null,
    tenantId: tenant?.id ?? tenant?._id ?? request?.auth?.tenantId ?? null,
  };
}

function scopeMatches(record, identity) {
  if (!record) return false;
  if (record.identityHash != null && record.identityHash !== identity.userHash) return false;
  if (record.tenantId != null && record.tenantId !== identity.tenantId) return false;
  return true;
}

function primarySecret(keys, fallback) {
  return keys.find((entry) => entry.primary)?.secret || keys[0]?.secret || fallback;
}

function validateChildSnapshotTopology(target, descendants) {
  const targetId = String(target?.cid || '');
  const treeId = String(target?.treeId || '');
  const rootId = String(target?.rootId || targetId);
  const generation = Number(target?.treeGeneration || 0);
  const targetDepth = Number(target?.depth || 0);
  const byId = new Map();

  for (const snapshot of descendants) {
    const id = String(snapshot?.cid || '');
    if (!id || id === targetId) {
      throw Object.assign(new Error('Live child snapshot bundle contains an invalid target identity.'), {
        code: 'LIVE_TREE_SNAPSHOT_TARGET_INVALID',
        status: 419,
      });
    }
    if (String(snapshot.treeId || '') !== treeId || String(snapshot.rootId || '') !== rootId) {
      throw Object.assign(new Error('Live child snapshot belongs to another component tree.'), {
        code: 'LIVE_TREE_SNAPSHOT_SCOPE_MISMATCH',
        status: 419,
      });
    }
    if (Number(snapshot.treeGeneration || 0) !== generation) {
      throw Object.assign(new Error('Live child snapshot generation is stale or inconsistent.'), {
        code: 'LIVE_TREE_SNAPSHOT_GENERATION_MISMATCH',
        status: 409,
        retryable: true,
      });
    }
    if (Number(snapshot.depth || 0) <= targetDepth) {
      throw Object.assign(new Error('Live child snapshot depth is outside the target subtree.'), {
        code: 'LIVE_TREE_SNAPSHOT_DEPTH_INVALID',
        status: 419,
      });
    }
    byId.set(id, snapshot);
  }

  for (const snapshot of descendants) {
    const visited = new Set([String(snapshot.cid)]);
    let current = snapshot;
    let expectedDepth = Number(snapshot.depth || 0);

    while (String(current.parentId || '') !== targetId) {
      const parentId = String(current.parentId || '');
      if (!parentId || visited.has(parentId)) {
        throw Object.assign(new Error('Live child snapshot bundle contains a cycle or orphan.'), {
          code: 'LIVE_TREE_SNAPSHOT_TOPOLOGY_INVALID',
          status: 419,
        });
      }
      const parent = byId.get(parentId);
      if (!parent || Number(parent.depth || 0) !== expectedDepth - 1) {
        throw Object.assign(new Error('Live child snapshot bundle is missing an authenticated ancestor.'), {
          code: 'LIVE_TREE_SNAPSHOT_ANCESTOR_MISSING',
          status: 419,
        });
      }
      visited.add(parentId);
      current = parent;
      expectedDepth = Number(parent.depth || 0);
    }

    if (expectedDepth !== targetDepth + 1) {
      throw Object.assign(new Error('Live child snapshot parent depth is inconsistent with the target component.'), {
        code: 'LIVE_TREE_SNAPSHOT_PARENT_DEPTH_INVALID',
        status: 419,
      });
    }
  }
}

function publicLiveViewProjection(value) {
  if (!value || typeof value !== 'object') return null;
  return Object.freeze({
    format: value.format ? String(value.format) : null,
    view: value.view ? String(value.view) : null,
    trust: value.trust ? String(value.trust) : null,
    title: typeof value.title === 'string' ? value.title : null,
    toc: Array.isArray(value.toc) ? cloneJson(value.toc) : [],
    layout: value.layout ? String(value.layout) : null,
    pageModules: Array.isArray(value.pageModules) ? value.pageModules.map(String) : [],
    sdspaRegions: Array.isArray(value.sdspaRegions) ? value.sdspaRegions.map(String) : [],
    morph: value.morph == null ? null : value.morph !== false,
    sourceBytes: Number(value.sourceBytes || 0),
    htmlBytes: Number(value.htmlBytes || 0),
  });
}

function metricLabel(value) {
  const text = String(value || 'unknown').replace(/[^A-Za-z0-9_.:-]/g, '_');
  return text.length > 96 ? `${text.slice(0, 80)}_${createHmac('sha256', 'rawnode-live-metric').update(text).digest('hex').slice(0, 12)}` : text;
}

function metricRoom(room) {
  const value = String(room || 'none');
  const category = value.split(/[.:/-]/, 1)[0] || 'room';
  return metricLabel(category);
}

function finiteOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}


function boundedInteger(value, fallback, minimum, maximum) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}

function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw Object.assign(new Error('Live action was cancelled.'), { name: 'AbortError', code: 'LIVE_ACTION_CANCELLED' });
}
