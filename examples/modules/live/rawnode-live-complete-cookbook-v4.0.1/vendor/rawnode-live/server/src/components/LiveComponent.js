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
    this.connection = ctx.connection || null;
    this.cookie = typeof ctx.cookie === 'string' ? ctx.cookie : null;
    this.room = typeof ctx.room === 'string' && ctx.room.trim() ? ctx.room.trim() : null;
    this.ctx = ctx;
    this.name = typeof ctx.name === 'string' && ctx.name ? ctx.name : this.constructor.key || null;
    this.cid = typeof ctx.cid === 'string' && ctx.cid ? ctx.cid : null;
    this.logger = ctx.logger || this.live?.logger || console;
    this.state = Object.create(null);
    this.props = Object.create(null);
    this._browserEvents = [];
    this._errors = Object.create(null);
    this._mounted = false;
  }

  async boot() {}

  async mount(props = {}) {
    this.props = cloneJson(props || {});
    this.state = { ...(props || {}) };
    await this.boot();
    await this._persistPull({ locked: true }).catch(() => {});
    this._mounted = true;
    return this;
  }

  hydrate(data) {
    this.state = data && typeof data === 'object' ? cloneJson(data) : Object.create(null);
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

  async beforeAction(_ctx) {}
  async afterAction(_ctx) {}
  async rendering(_ctx) {}
  async rendered(_ctx) {}
  async exception(_error, _ctx) { return false; }
  async destroy() {}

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
      if (!this.view) throw new Error('View engine not available on component.');
      return this.view.render(this.constructor.view, { ...this.state, $component: this, $errors: this.errors() });
    }
    throw new Error('Component must implement renderInner() or set static view.');
  }

  async renderRoot({ name, dataJson, checksum, listenersJson, snapshotJson = null, signature = null, cid = null }) {
    await this.rendering({ component: this, name });
    const inner = await this.renderInner();

    if (this.constructor.wrap === false) return inner;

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
      'data-listeners': listenersJson,
    };

    const html = `<${tag}${attrsToString(attrs)}>${inner}</${tag}>`;
    await this.rendered({ component: this, name, html });
    return html;
  }
}
