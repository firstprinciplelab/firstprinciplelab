// src/live/src/component/LiveComponent.js
'use strict';

import { deepSetSafe, sanitizeSync, cloneJson } from '../security/payload.js';

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function attrsToString(attrs) {
  let out = '';
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === false || value == null) continue;
    if (value === true || value === '') out += ` ${key}`;
    else out += ` ${key}="${escapeAttr(value)}"`;
  }
  return out;
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key); } catch { return null; }
}

function parseCookies(header) {
  const out = Object.create(null);
  if (typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

export class LiveComponent {
  static key = null;
  static view = null;
  static rootTag = 'div';
  static wrap = true;
  static listeners = null;

  /** Optional formal prop contract. Legacy components may leave this null. */
  static props = null;

  /** Explicit action exposure. Array: ['save']; Object: { save: action().auth() }. */
  static actions = null;
  static explicitActions = false;

  /** Sync controls for rn-model / form fields. */
  static syncAllow = null;
  static syncDeny = ['__proto__', 'prototype', 'constructor'];
  static syncMaxFields = 128;
  static syncMaxDepth = 16;
  static syncMaxValueBytes = 32 * 1024;

  /** Optional: persistence + broadcast. */
  static shouldPersist = false;
  static persistKey = null;
  static persistScope = 'global';
  static persistRoom = null;
  static persistUserCookie = null;
  static persistUserKey = null;
  static persistFields = null;
  static persistRevField = 'rev';
  static persistLock = true;
  static persistLockTtlMs = 15_000;
  static persistLockWaitMs = 10_000;

  static shouldBroadcast = false;
  static broadcastRoom = null;
  static broadcastFields = null;

  constructor(ctx = {}) {
    this.app = ctx.app || null;
    this.view = ctx.view || safeResolve(this.app, 'view');
    this.live = ctx.live || null;
    this.viewRenderer = ctx.viewRenderer || this.live?.viewRenderer || safeResolve(this.app, 'live.viewRenderer');
    this.connection = ctx.connection || null;
    this.cookie = typeof ctx.cookie === 'string' ? ctx.cookie : null;
    this.room = typeof ctx.room === 'string' && ctx.room.trim() ? ctx.room.trim() : null;
    this.ctx = ctx;
    this.name = typeof ctx.name === 'string' && ctx.name ? ctx.name : this.constructor.key || null;
    this.cid = typeof ctx.cid === 'string' && ctx.cid ? ctx.cid : null;
    this.logger = ctx.logger || this.live?.logger || console;
    this.userHash = stringOrNull(ctx.userHash || ctx.identity?.userHash || ctx.snapshot?.userHash);
    this.tenantId = stringOrNull(ctx.tenantId || ctx.identity?.tenantId || ctx.snapshot?.tenantId);
    this.treeId = stringOrNull(ctx.treeId || ctx.snapshot?.treeId);
    this.rootId = stringOrNull(ctx.rootId || ctx.snapshot?.rootId || this.cid);
    this.parentId = stringOrNull(ctx.parentId || ctx.snapshot?.parentId);
    this.componentKey = stringOrNull(ctx.componentKey || ctx.key || ctx.snapshot?.componentKey);
    this.treePath = stringOrNull(ctx.treePath || ctx.path || ctx.snapshot?.treePath) || '/';
    this.treeDepth = finiteInteger(ctx.depth ?? ctx.snapshot?.depth, this.parentId ? 1 : 0);
    this.treeGeneration = finiteInteger(ctx.treeGeneration ?? ctx.snapshot?.treeGeneration, 1);
    this.componentRevision = finiteInteger(ctx.componentRevision ?? ctx.snapshot?.componentRevision, 0);
    this.propsRevision = stringOrNull(ctx.propsRevision || ctx.snapshot?.propsRevision);
    this.publicPropsRevision = stringOrNull(ctx.publicPropsRevision || ctx.snapshot?.publicPropsRevision);
    this.stateRevision = stringOrNull(ctx.stateRevision || ctx.snapshot?.stateRevision);
    this.renderRevision = finiteInteger(ctx.renderRevision ?? ctx.snapshot?.renderRevision, 0);
    this.state = Object.create(null);
    this.props = Object.create(null);
    this.publicProps = Object.create(null);
    this.protectedProps = Object.create(null);
    this.sensitiveProps = [];
    this._propsResolution = null;
    this._treeSession = ctx.treeSession || null;
    this._treeNode = ctx.treeNode || null;
    this._browserEvents = [];
    this._errors = Object.create(null);
    this._cleanups = new Set();
    this._mounted = false;
    this._disposed = false;
  }

  async boot() {}

  async mount(state = {}) {
    const resolution = this._propsResolution;
    const componentProps = resolution?.props || state || {};
    this.props = cloneJson(componentProps);
    this.publicProps = cloneJson(resolution?.publicProps || componentProps);
    this.protectedProps = cloneJson(resolution?.protectedProps || {});
    this.sensitiveProps = Array.from(resolution?.sensitive || []);
    this.state = cloneJson(state && typeof state === 'object' ? state : {});
    await this.boot();
    await this._persistPull({ locked: true }).catch(() => {});
    this._mounted = true;
    return this;
  }

  hydrate(data) {
    this.state = data && typeof data === 'object' ? cloneJson(data) : Object.create(null);
    return this;
  }

  _setResolvedProps(resolution) {
    if (!resolution || typeof resolution !== 'object') return this;
    this._propsResolution = resolution;
    this.props = cloneJson(resolution.props || {});
    this.publicProps = cloneJson(resolution.publicProps || {});
    this.protectedProps = cloneJson(resolution.protectedProps || {});
    this.sensitiveProps = Array.from(resolution.sensitive || []);
    this.propsRevision = resolution.revision || this.propsRevision;
    this.publicPropsRevision = resolution.publicRevision || this.publicPropsRevision;
    return this;
  }

  _setTreeContext(node, session = null) {
    if (!node) return this;
    this._treeNode = node;
    this._treeSession = session || this._treeSession;
    this.cid = node.id || this.cid;
    this.treeId = node.treeId || this.treeId;
    this.rootId = node.rootId || this.rootId || this.cid;
    this.parentId = node.parentId ?? this.parentId;
    this.componentKey = node.key || this.componentKey;
    this.treePath = node.path || this.treePath || '/';
    this.treeDepth = finiteInteger(node.depth, this.treeDepth);
    this.treeGeneration = finiteInteger(node.generation, this.treeGeneration);
    this.componentRevision = finiteInteger(node.componentRevision, this.componentRevision);
    this.propsRevision = node.propsRevision || this.propsRevision;
    this.publicPropsRevision = node.publicPropsRevision || this.publicPropsRevision;
    this.stateRevision = node.stateRevision || this.stateRevision;
    this.renderRevision = finiteInteger(node.renderRevision, this.renderRevision);
    return this;
  }

  async hydrated() {}
  async dehydrateHook(_state) {}

  applySync(sync) {
    const C = this.constructor || {};
    const clean = sanitizeSync(sync, {
      allow: C.syncAllow,
      deny: C.syncDeny,
      maxFields: C.syncMaxFields,
      maxDepth: C.syncMaxDepth,
      maxValueBytes: C.syncMaxValueBytes,
    });
    for (const [path, value] of Object.entries(clean)) deepSetSafe(this.state, path, value, { maxSegments: C.syncMaxDepth });
    return this;
  }

  dehydrate() {
    return this.state;
  }

  getListeners() {
    const map = this.constructor.listeners;
    return map && typeof map === 'object' ? map : Object.create(null);
  }

  dispatchBrowserEvent(event, data = {}) {
    this._browserEvents.push({ event: String(event), data });
    return this;
  }

  emit(event, data = {}) { return this.dispatchBrowserEvent(event, data); }

  takeBrowserEvents() {
    const events = this._browserEvents;
    this._browserEvents = [];
    return events;
  }

  error(field, message) {
    this._errors[String(field)] = String(message);
    return this;
  }

  errors() { return { ...this._errors }; }
  clearErrors() { this._errors = Object.create(null); return this; }

  async propsUpdating(_changes, _ctx) {}
  async propsUpdated(_changes, _ctx) {}
  async beforeAction(_ctx) {}
  async afterAction(_ctx) {}
  async beforeRender(_ctx) {}
  async rendering(_ctx) {}
  async rendered(_ctx) {}
  async exception(_error, _ctx) { return false; }
  async unmount(_ctx) {}
  async destroy() {}

  async child(name, props = {}, options = {}) {
    if (!this.live || typeof this.live.renderChild !== 'function') {
      throw Object.assign(new Error('Nested Live rendering requires the canonical LiveRuntime.'), {
        code: 'LIVE_CHILD_RUNTIME_REQUIRED',
      });
    }
    return await this.live.renderChild(this, name, props, options);
  }

  onDispose(callback) {
    if (typeof callback !== 'function') throw new TypeError('Live component cleanup must be a function.');
    if (this._disposed) {
      Promise.resolve().then(() => callback({ reason: 'already-disposed', component: this })).catch(() => {});
      return () => false;
    }
    this._cleanups.add(callback);
    return () => this._cleanups.delete(callback);
  }

  async dispose(context = {}) {
    if (this._disposed) return false;
    this._disposed = true;
    const cleanups = Array.from(this._cleanups).reverse();
    this._cleanups.clear();
    for (const cleanup of cleanups) {
      try { await cleanup({ ...context, component: this }); }
      catch (error) { this.logger?.warn?.('[RawNode Live] component cleanup failed:', error?.message || error); }
    }
    await this.destroy(context);
    return true;
  }

  /* ---------------- persistence (optional) ---------------- */

  _persistEnabled() {
    const C = this.constructor || {};
    return !!(C.shouldPersist || C.shouldPersists || C.persist === true || (C.persist && typeof C.persist === 'object' && C.persist.enabled !== false));
  }

  _persistCfg() {
    const C = this.constructor || {};
    const p = C.persist && typeof C.persist === 'object' ? C.persist : {};
    const scopeRaw = p.scope || C.persistScope || 'global';
    const scope = String(scopeRaw).toLowerCase() === 'room' ? 'room' : String(scopeRaw).toLowerCase() === 'user' ? 'user' : 'global';

    return {
      key: p.key || C.persistKey || null,
      scope,
      room: p.room || C.persistRoom || null,
      userCookie: p.userCookie || C.persistUserCookie || null,
      userKey: p.userKey ?? C.persistUserKey ?? null,
      fields: Array.isArray(p.fields) ? p.fields : Array.isArray(C.persistFields) ? C.persistFields : null,
      revField: p.revField || C.persistRevField || 'rev',
      lock: p.lock !== undefined ? !!p.lock : C.persistLock !== undefined ? !!C.persistLock : true,
      ttlMs: Number.isFinite(Number(p.lockTtlMs ?? C.persistLockTtlMs)) ? Number(p.lockTtlMs ?? C.persistLockTtlMs) : 15_000,
      waitMs: Number.isFinite(Number(p.lockWaitMs ?? C.persistLockWaitMs)) ? Number(p.lockWaitMs ?? C.persistLockWaitMs) : 10_000,
    };
  }

  _persistEncodeKeySeg(value) {
    const s = String(value ?? '').trim();
    if (!s) return 'unknown';
    return s.replace(/[^a-zA-Z0-9._:-]/g, '_').slice(0, 160);
  }

  _persistCookieHeader() {
    if (typeof this.cookie === 'string' && this.cookie) return this.cookie;
    const sock = this.connection?.socket;
    const header = sock?.handshake?.headers?.cookie || sock?.request?.headers?.cookie || sock?.conn?.request?.headers?.cookie || null;
    return typeof header === 'string' ? header : null;
  }

  _persistResolveRoom(cfg) {
    if (cfg?.room) return cfg.room;
    if (this.room) return this.room;
    const C = this.constructor || {};
    if (typeof C.broadcastRoom === 'string' && C.broadcastRoom.trim()) return C.broadcastRoom.trim();
    const rooms = this.connection?.socket?.rooms;
    if (rooms && typeof rooms[Symbol.iterator] === 'function') {
      for (const room of rooms) {
        if (!room) continue;
        if (this.connection?.socket?.id && room === this.connection.socket.id) continue;
        return String(room);
      }
    }
    return this.live?.defaultRoom || 'general';
  }

  _persistResolveUser(cfg) {
    const userKey = cfg?.userKey;
    if (typeof userKey === 'function') {
      try {
        const value = userKey({ component: this, app: this.app, live: this.live, connection: this.connection, cookie: this._persistCookieHeader(), room: this.room });
        if (value != null && String(value).trim()) return String(value).trim();
      } catch {}
    } else if (typeof userKey === 'string' && userKey.trim()) {
      return userKey.trim();
    }

    const sock = this.connection?.socket;
    const auth = sock?.handshake?.auth || sock?.handshake?.data || null;
    const authId = auth?.userId ?? auth?.uid ?? auth?.id ?? null;
    if (authId != null && String(authId).trim()) return String(authId).trim();

    const cookies = parseCookies(this._persistCookieHeader());
    if (cfg?.userCookie && cookies[cfg.userCookie]) return String(cookies[cfg.userCookie]).trim();
    for (const key of ['userId', 'uid', 'sid', 'sessionId', 'session_id', 'session', 'rawnode_uid', 'rawnode_sid', 'rawnode_session']) {
      if (cookies[key]) return String(cookies[key]).trim();
    }

    try {
      const id = typeof this.connection?.id === 'function' ? this.connection.id() : sock?.id;
      if (id) return String(id);
    } catch {}
    return 'anon';
  }

  _persistBaseKey() {
    const cfg = this._persistCfg();
    const n = this.name || this.constructor?.key || this.constructor?.name || 'component';
    const base = cfg.key || `rawnode:live:component:${n}`;
    if (cfg.scope === 'room') return `${base}:room:${this._persistEncodeKeySeg(this._persistResolveRoom(cfg))}`;
    if (cfg.scope === 'user') return `${base}:user:${this._persistEncodeKeySeg(this._persistResolveUser(cfg))}`;
    return base;
  }

  _stateStore() {
    return this.live?.stateStore || null;
  }

  async _persistPull() {
    if (!this._persistEnabled()) return;
    const cfg = this._persistCfg();
    const store = this._stateStore();
    if (!store) return;

    const rec = await store.get(this._persistBaseKey());
    if (!rec) {
      const snapshot = this._persistSnapshot(cfg);
      const saved = await store.put(this._persistBaseKey(), snapshot, { rev: Number(this.state?.[cfg.revField] || 0) });
      this.state[cfg.revField] = saved.rev || 0;
      return;
    }

    if (rec.state && typeof rec.state === 'object') Object.assign(this.state, rec.state);
    this.state[cfg.revField] = rec.rev || 0;
  }

  async _persistPush() {
    if (!this._persistEnabled()) return;
    const cfg = this._persistCfg();
    const store = this._stateStore();
    if (!store) return;
    const saved = await store.put(this._persistBaseKey(), this._persistSnapshot(cfg));
    this.state[cfg.revField] = saved.rev || 0;
  }

  async _persistRun(fn) {
    if (!this._persistEnabled()) return await fn();
    const cfg = this._persistCfg();
    const store = this._stateStore();
    if (!store) return await fn();

    return await store.lock(this._persistBaseKey(), async () => {
      await this._persistPull({ locked: true });
      const out = await fn();
      await this._persistPush({ locked: true });
      return out;
    }, { ttlMs: cfg.ttlMs, waitMs: cfg.waitMs });
  }

  _persistSnapshot(cfg) {
    const revField = cfg.revField;
    const snapshot = Object.create(null);
    if (Array.isArray(cfg.fields) && cfg.fields.length) {
      for (const field of cfg.fields) snapshot[field] = cloneJson(this.state?.[field]);
    } else {
      Object.assign(snapshot, cloneJson(this.state || {}));
      delete snapshot[revField];
    }
    return snapshot;
  }

  getBroadcastRoom(defaultRoom = null) {
    const C = this.constructor || {};
    const enabled = !!(C.shouldBroadcast || C.shouldBroadcasts || C.broadcast === true || (typeof C.broadcastRoom === 'string' && C.broadcastRoom));
    if (!enabled) return null;
    return (typeof C.broadcastRoom === 'string' && C.broadcastRoom.trim()) || this.room || defaultRoom || null;
  }

  async renderInner() {
    if (this.constructor.view) {
      const renderer = this.viewRenderer || this.live?.viewRenderer || safeResolve(this.app, 'live.viewRenderer');
      if (renderer && typeof renderer.renderHtml === 'function') {
        return await renderer.renderHtml(this);
      }

      // Compatibility fallback for applications that instantiate LiveComponent
      // without the upgraded provider. String views retain the exact historical
      // RNV data contract; descriptor views require the unified renderer.
      if (typeof this.constructor.view !== 'string') {
        throw Object.assign(new Error('Live view descriptors require live.viewRenderer.'), {
          code: 'LIVE_VIEW_ENGINE_REQUIRED',
        });
      }
      if (!this.view) throw new Error('View engine not available on component.');
      const publicProps = this.publicProps && typeof this.publicProps === 'object' ? this.publicProps : Object.create(null);
      return this.view.render(this.constructor.view, {
        // Preserve the legacy Live contract: component state is the mutable
        // render authority. Route/parent props seed state during mount, but may
        // not shadow later action mutations. Formal props remain available via
        // `$props`, while `$state` makes the distinction explicit.
        ...publicProps,
        ...this.state,
        $props: publicProps,
        $state: this.state,
        $component: this,
        $errors: this.errors(),
      });
    }
    throw new Error('Component must implement renderInner() or set static view.');
  }

  async renderContent(context = {}) {
    const renderContext = {
      component: this,
      name: context.name || this.name,
      treeId: this.treeId,
      componentId: context.cid || this.cid,
      parentId: this.parentId,
      componentKey: this.componentKey,
      ...context,
    };
    await this.beforeRender(renderContext);
    await this.rendering(renderContext);
    const inner = await this.renderInner();
    return { inner: String(inner ?? ''), context: renderContext };
  }

  async wrapContent(inner, { name, dataJson, checksum, listenersJson, snapshotJson = null, signature = null, cid = null, renderContext = null } = {}) {
    const context = renderContext || { component: this, name, treeId: this.treeId, componentId: cid || this.cid };
    if (this.constructor.wrap === false) {
      const html = String(inner ?? '');
      await this.rendered({ ...context, html });
      return html;
    }

    const tag = this.constructor.rootTag || 'div';
    const room = this.room || this.live?.defaultRoom || null;
    const attrs = {
      'raw-live': '',
      'raw-name': name,
      'raw-room': room,
      'raw-data': dataJson,
      'raw-checksum': checksum,
      'raw-snapshot': snapshotJson,
      'raw-signature': signature,
      'data-rn-cid': cid || this.cid || null,
      'data-rn-component-id': cid || this.cid || null,
      'data-rn-component': name,
      'data-rn-owner': 'live',
      'data-rn-tree-id': this.treeId,
      'data-rn-root-id': this.rootId || cid || this.cid || null,
      'data-rn-parent-id': this.parentId,
      'data-rn-component-key': this.componentKey,
      'data-rn-key': this.componentKey,
      'data-rn-tree-path': this.treePath,
      'data-rn-tree-depth': this.treeDepth,
      'data-rn-tree-generation': this.treeGeneration,
      'data-rn-revision': this.componentRevision,
      'data-rn-component-revision': this.componentRevision,
      'data-rn-props-revision': this.propsRevision,
      'data-rn-public-props-revision': this.publicPropsRevision,
      'data-rn-state-revision': this.stateRevision,
      'data-rn-render-revision': this.renderRevision,
      'data-rn-child-ids': this._treeNode ? JSON.stringify(Array.from(this._treeNode.childIds || [])) : null,
      'data-listeners': listenersJson,
    };

    const html = `<${tag}${attrsToString(attrs)}>${inner}</${tag}>`;
    await this.rendered({ ...context, html });
    return html;
  }

  async renderRoot(options = {}) {
    const rendered = await this.renderContent({ name: options.name, cid: options.cid });
    return await this.wrapContent(rendered.inner, { ...options, renderContext: rendered.context });
  }
}

function stringOrNull(value) {
  return value == null || value === '' ? null : String(value);
}

function finiteInteger(value, fallback = 0) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
}

