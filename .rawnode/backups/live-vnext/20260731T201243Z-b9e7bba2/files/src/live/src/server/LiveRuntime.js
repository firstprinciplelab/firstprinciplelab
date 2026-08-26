// src/live/src/server/LiveRuntime.js
'use strict';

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
import { allowedActionNames, resolveLiveAction, runActionMiddleware, validateActionParams } from '../components/ActionPolicy.js';
import { LiveMetrics } from './LiveMetrics.js';
import { LiveRoomPolicy } from './LiveRoomPolicy.js';
import { LiveStateStore } from './LiveStateStore.js';
import { protocolManifest } from '../protocol/LiveProtocol.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key); } catch { return fallback; }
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
    maxParams: Number(config.maxParams ?? 32),
    maxEvents: Number(config.maxEvents ?? 64),
    maxHtmlBytes: parseBytes(config.maxHtmlBytes, 2 * 1024 * 1024),
    snapshotTtlMs: Number(config.snapshotTtlMs ?? 30 * 60_000),
  };
}

function responseError(message, code = 'LIVE_ERROR', extra = {}) {
  return { event: 'spa:error', data: { message, code, ...extra } };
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

    this.limits = { ...defaultLimits(liveCfg.limits || {}), ...(options.limits || {}) };
    this.navigationPolicy = { sameOrigin: true, ...(liveCfg.navigation || {}), ...(options.navigation || {}) };
    this.actionOptions = { explicit: parseBool(liveCfg.actions?.explicit ?? options.actions?.explicit, this.production) };

    this.metrics = options.metrics instanceof LiveMetrics ? options.metrics : new LiveMetrics(liveCfg.metrics || options.metrics || {});
    this.roomPolicy = options.roomPolicy || LiveRoomPolicy.fromConfig(liveCfg.rooms || liveCfg.roomPolicy || {});
    this.stateStore = options.stateStore || LiveStateStore.fromApp(app, liveCfg.state || {});

    this._idempotency = new Map();
    this._idempotencyMax = Number(liveCfg.idempotency?.maxEntries || options.idempotency?.maxEntries || 10_000);
    this._startedAt = Date.now();
  }

  _trace(stage, meta) {
    if (!this.trace) return;
    let suffix = '';
    if (meta !== undefined) {
      try { suffix = ' ' + JSON.stringify(meta); }
      catch { suffix = ' ' + String(meta); }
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
      env: this.env,
      uptimeMs: Date.now() - this._startedAt,
      protocol: protocolManifest({ limits: this.limits }),
      components: this.registry.list(),
      rooms: this.roomPolicy.snapshot(),
      metrics: this.metrics.snapshot(),
    };
  }

  health() {
    const secretConfigured = this.keys.some((entry) => String(entry.secret || '') !== 'dev-secret-change-me');
    return {
      ok: secretConfigured && !!this.registry,
      env: this.env,
      secretConfigured,
      components: this.registry.list().length,
      rooms: this.roomPolicy.snapshot().rooms.length,
      limits: this.limits,
    };
  }

  async renderComponent(name, props = {}, ctx = {}) {
    const started = this.metrics.start();
    const ComponentClass = this.registry.resolve(name);
    const comp = await this._makeComponent(ComponentClass, { ...ctx, name });

    if (!(comp instanceof LiveComponent)) this.logger?.warn?.('[rawnode-live] Component does not extend LiveComponent:', name);

    await comp.mount(props);
    const html = await this._renderSignedComponent(comp, name, { cid: ctx.cid || null, props });
    this.metrics.time('render_component_duration_ms', started, { component: name });
    this.metrics.inc('render_component_total', 1, { component: name });
    return html;
  }

  onConnect(connection) {
    this.metrics.inc('connections_total', 1, { transport: connection?.transport || 'unknown' });
    if (this.defaultRoom) {
      this.handleJoin(connection, this.defaultRoom).catch(() => {});
    }
  }

  handlePing(connection, payload) {
    try { connection.send('pong', { t: Date.now(), echo: payload ?? null }); } catch {}
  }

  async handleJoin(connection, room, payload = {}) {
    const clean = sanitizeRoomName(room, { required: true });
    const auth = await this.roomPolicy.join(connection, clean, { runtime: this, payload });
    if (!auth.ok) {
      connection.send('ack', { error: auth.reason || 'room_denied', room: clean });
      this.metrics.inc('room_join_denied_total');
      return false;
    }
    this.metrics.inc('room_join_total', 1, { room: clean });
    return true;
  }

  async handleLeave(connection, room) {
    const clean = sanitizeRoomName(room, { fallback: null });
    if (!clean) return false;
    this.roomPolicy.leave(connection, clean);
    this.metrics.inc('room_leave_total', 1, { room: clean });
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

    const out = { ...payload, room };
    broadcaster?.(room, event, out);
    this.metrics.inc('signals_total', 1, { event });
    return true;
  }

  async handleNavigate(connection, payload) {
    const started = this.metrics.start();
    try {
      if (!isPlainObject(payload)) throw new Error('Bad navigate payload');
      assertPayloadLimit(payload, this.limits.maxPacketBytes, 'navigate');

      const url = sanitizeUrlPath(payload.url, this.navigationPolicy);
      if (!this.onNavigate) {
        connection.send('live_response', { renderId: null, events: [responseError('No server navigate handler configured', 'LIVE_NAV_HANDLER_MISSING', { url })] });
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
        connection.send('live_response', { renderId: null, events: [{ event: 'spa:redirect', data: { url: result.redirect.trim() } }] });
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
      if (Array.isArray(result?.regions)) replaceData.regions = result.regions.map((s) => String(s).trim()).filter(Boolean);

      events.push({ event: 'dom:replace', data: replaceData });

      const titleStrategy = typeof result?.titleStrategy === 'string' ? result.titleStrategy : null;
      const title = result?.title ? String(result.title) : null;
      if ((titleStrategy === 'server' || !titleStrategy) && title) events.push({ event: 'dom:update-title', data: { title } });

      connection.send('live_response', { renderId: null, events });
      this.metrics.inc('navigate_total');
      return true;
    } catch (error) {
      this.logger?.error?.(`[rawnode-live] navigate error: ${error?.stack || error?.message || String(error)}`);
      connection.send('live_response', { renderId: null, events: [responseError(error?.message || 'Navigate failed', error?.code || 'LIVE_NAV_FAILED')] });
      this.metrics.inc('navigate_errors_total');
      return false;
    } finally {
      this.metrics.time('navigate_duration_ms', started);
    }
  }

  async handleLiveAction(connection, payload, broadcaster) {
    const started = this.metrics.start();
    const renderId = payload?.renderId ?? null;
    let acked = false;

    try {
      if (!isPlainObject(payload)) throw new Error('Bad live_action payload');
      assertPayloadLimit(payload, this.limits.maxActionPayloadBytes, 'live_action');

      const name = String(payload.name || '').trim();
      const action = assertSafeActionName(payload.action);
      if (!name) throw new Error('Missing component name');
      if (Array.isArray(payload.params) && payload.params.length > this.limits.maxParams) throw new Error('Too many action parameters');

      const cid = payload.cid ? String(payload.cid) : null;
      const idempotencyKey = this._idempotencyKey(name, cid, payload.actionId || renderId || null);
      if (idempotencyKey && this._idempotency.has(idempotencyKey)) {
        const previous = this._idempotency.get(idempotencyKey);
        connection.send('ack', { renderId, duplicate: true });
        connection.send('live_response', { ...previous, renderId });
        this.metrics.inc('live_action_idempotent_replay_total', 1, { component: name, action });
        return true;
      }

      this._trace('live_action:recv', { renderId, name, action, transport: connection?.transport, cid });

      const ComponentClass = this.registry.resolve(name);
      const snap = this._verifyIncomingSnapshot({ name, payload });
      const room = sanitizeRoomName(payload.room || snap?.room || this.defaultRoom, { fallback: null });
      const cookie = typeof payload.cookie === 'string' ? payload.cookie : '';

      if (room) {
        const auth = await this.roomPolicy.authorize(room, { runtime: this, action: 'live_action', connection, payload });
        if (!auth.ok) throw new Error('Room not allowed');
        try { connection.join?.(room); } catch {}
      }

      const comp = await this._makeComponent(ComponentClass, { name, cid, room, cookie, connection, snapshot: snap });
      comp.hydrate(snap?.data ?? payload.data ?? null);
      await comp.hydrated?.();

      const resolved = resolveLiveAction(comp, action, { strict: this.actionOptions.explicit });

      if (snap?.allowedActions && Array.isArray(snap.allowedActions) && !snap.allowedActions.includes(action)) {
        throw new Error(`Action not allowed by snapshot: ${action}`);
      }

      const params = Array.isArray(payload.params) ? payload.params.map(cloneJson) : [];
      const syncPayload = payload.sync && typeof payload.sync === 'object' ? payload.sync : null;

      connection.send('ack', { renderId, status: 'accepted' });
      acked = true;

      const actionCtx = {
        app: this.app,
        runtime: this,
        component: comp,
        connection,
        name,
        action,
        params,
        payload,
        room,
        cid,
        renderId,
        startedAt: Date.now(),
      };

      const runAction = async () => {
        if (syncPayload) comp.applySync(syncPayload);
        await runActionMiddleware(comp, resolved.definition, actionCtx);
        await validateActionParams(resolved.definition, params, actionCtx);
        await comp.beforeAction?.(actionCtx);
        const result = await resolved.handler(...params);
        actionCtx.result = result;
        await comp.afterAction?.(actionCtx);
        return result;
      };

      if (typeof comp._persistRun === 'function') await comp._persistRun(runAction);
      else await runAction();

      const response = await this._renderActionResponse(comp, name, { cid, renderId });
      connection.send('live_response', response);

      if (idempotencyKey) this._rememberIdempotent(idempotencyKey, { ...response, renderId: null });

      await this._broadcastIfNeeded({ comp, ComponentClass, name, response, room, broadcaster, renderId });

      this.metrics.inc('live_actions_total', 1, { component: name, action });
      this.metrics.observe('live_patch_bytes', typeof response.html === 'string' ? response.html.length : 0, { component: name });
      this._trace('live_action:live_response', { renderId, name, action, durationMs: Math.round(this.metrics.start() - started) });
      return true;
    } catch (error) {
      const message = error?.message || 'Live action failed';
      this.logger?.warn?.(`[rawnode-live] action failed: ${message}`);
      if (!acked) {
        try { connection.send('ack', { renderId, error: message, code: error?.code || 'LIVE_ACTION_FAILED' }); } catch {}
      }
      try {
        connection.send('live_response', { renderId, html: '', events: [responseError(message, error?.code || 'LIVE_ACTION_FAILED')] });
      } catch {}
      this.metrics.inc('live_action_errors_total');
      return false;
    } finally {
      this.metrics.time('live_action_duration_ms', started);
    }
  }

  async _makeComponent(ComponentClass, ctx = {}) {
    const view = safeResolve(this.app, 'view');
    return new ComponentClass({ app: this.app, view, live: this, logger: this.logger, ...ctx });
  }

  _verifyIncomingSnapshot({ name, payload }) {
    if (payload.snapshot && payload.signature) {
      const res = verifySnapshot({ keys: this.keys, snapshot: payload.snapshot, signature: payload.signature, componentName: name });
      if (!res.ok) throw new Error(`Snapshot verification failed: ${res.reason}`);
      return res.snapshot;
    }

    const legacyData = payload.data ?? null;
    const ok = verifyChecksum({ secret: this.secret, componentName: name, data: legacyData, checksum: payload.checksum });
    if (!ok) throw new Error('Checksum mismatch');
    return { v: 1, component: name, data: legacyData, allowedActions: null, rev: legacyData?.rev ?? null };
  }

  async _renderSignedComponent(comp, name, { cid = null, props = null } = {}) {
    const data = comp.dehydrate();
    await comp.dehydrateHook?.(data);
    const checksum = signChecksum({ secret: this.secret, componentName: name, data });
    const snapshot = createSnapshot({
      componentName: name,
      data,
      props,
      cid,
      ttlMs: this.limits.snapshotTtlMs,
      allowedActions: allowedActionNames(comp.constructor),
      rev: data?.[comp.constructor.persistRevField || 'rev'] ?? data?.rev ?? null,
    });
    const signature = signSnapshot({ keys: this.keys, snapshot });

    return await comp.renderRoot({
      name,
      dataJson: JSON.stringify(data ?? null),
      checksum,
      listenersJson: JSON.stringify(comp.getListeners?.() ?? Object.create(null)),
      snapshotJson: JSON.stringify(snapshot),
      signature,
      cid,
    });
  }

  async _renderActionResponse(comp, name, { cid = null, renderId = null } = {}) {
    const started = this.metrics.start();
    const html = await this._renderSignedComponent(comp, name, { cid });
    assertPayloadLimit(html, this.limits.maxHtmlBytes, 'component html');

    const data = comp.dehydrate();
    const checksum = signChecksum({ secret: this.secret, componentName: name, data });
    const snapshot = createSnapshot({
      componentName: name,
      data,
      cid,
      ttlMs: this.limits.snapshotTtlMs,
      allowedActions: allowedActionNames(comp.constructor),
      rev: data?.[comp.constructor.persistRevField || 'rev'] ?? data?.rev ?? null,
    });
    const signature = signSnapshot({ keys: this.keys, snapshot });

    const events = comp.takeBrowserEvents ? comp.takeBrowserEvents() : [];
    if (events.length > this.limits.maxEvents) throw new Error('Too many browser events emitted');

    this.metrics.time('live_render_duration_ms', started, { component: name });
    return {
      renderId,
      html,
      data,
      checksum,
      snapshot,
      signature,
      events: events.length ? events : undefined,
    };
  }

  async _broadcastIfNeeded({ comp, name, response, room, broadcaster, renderId }) {
    if (typeof broadcaster !== 'function') return;
    const broadcastRoom = comp.getBroadcastRoom?.(this.defaultRoom) || room || null;
    if (!broadcastRoom) return;
    const auth = await this.roomPolicy.authorize(broadcastRoom, { runtime: this, action: 'broadcast', component: comp });
    if (!auth.ok) return;
    broadcaster(broadcastRoom, 'live:update', {
      name,
      room: broadcastRoom,
      html: response.html,
      data: response.data,
      checksum: response.checksum,
      snapshot: response.snapshot,
      signature: response.signature,
    });
    this.metrics.inc('live_broadcasts_total', 1, { component: name });
    this._trace('live_action:broadcast', { renderId, room: broadcastRoom, name });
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
}
