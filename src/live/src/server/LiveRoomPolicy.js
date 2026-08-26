// src/rawnode-live/src/server/LiveRoomPolicy.js
'use strict';

import { sanitizeRoomName } from '../security/payload.js';

function escapeRe(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function patternToRegExp(pattern) {
  const source = String(pattern || '*').trim();
  if (source === '*' || source === '**') return /^.*$/;

  let re = '^';
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '*') {
      if (source[i + 1] === '*') { re += '.*'; i++; }
      else re += '[^:./-]+';
      continue;
    }
    if (ch === '{') {
      const end = source.indexOf('}', i + 1);
      if (end !== -1) {
        const key = source.slice(i + 1, end).trim() || 'param';
        re += `(?<${key}>[^:./-]+)`;
        i = end;
        continue;
      }
    }
    re += escapeRe(ch);
  }
  re += '$';
  return new RegExp(re);
}

class RoomDefinition {
  constructor(policy, pattern) {
    this.policy = policy;
    this.pattern = pattern;
    this.re = patternToRegExp(pattern);
    this.authorization = null;
    this.presenceEnabled = false;
    this.encryptedFlag = false;
    this.rate = null;
  }

  authorize(fn) { this.authorization = typeof fn === 'function' ? fn : null; return this; }
  presence(enabled = true) { this.presenceEnabled = enabled !== false; return this; }
  encrypted(enabled = true) { this.encryptedFlag = enabled !== false; return this; }
  rateLimit(spec) { this.rate = spec; return this; }

  match(room) {
    const m = this.re.exec(String(room || ''));
    return m ? { params: m.groups || Object.create(null) } : null;
  }
}

export class LiveRoomPolicy {
  constructor(options = {}) {
    this.defaultAllow = options.defaultAllow !== false;
    this.definitions = [];
    this.presence = new Map(); // room -> Map<connectionId, meta>
  }

  room(pattern) {
    const def = new RoomDefinition(this, pattern);
    this.definitions.push(def);
    return def;
  }

  allow(pattern, fn = null) { return this.room(pattern).authorize(fn || (() => true)); }
  deny(pattern) { return this.room(pattern).authorize(() => false); }

  find(room) {
    for (const def of this.definitions) {
      const match = def.match(room);
      if (match) return { def, ...match };
    }
    return null;
  }

  async authorize(room, context = {}) {
    const cleanRoom = sanitizeRoomName(room, { required: true });
    const found = this.find(cleanRoom);
    if (!found) return { ok: this.defaultAllow, room: cleanRoom, params: Object.create(null), reason: this.defaultAllow ? null : 'room_denied' };

    if (!found.def.authorization) return { ok: true, room: cleanRoom, params: found.params };

    const ok = await found.def.authorization({ ...context, room: cleanRoom, params: found.params, policy: this });
    return { ok: !!ok, room: cleanRoom, params: found.params, reason: ok ? null : 'room_denied' };
  }

  async join(connection, room, context = {}) {
    const auth = await this.authorize(room, { ...context, action: 'join', connection });
    if (!auth.ok) return auth;

    connection.join(auth.room);

    const found = this.find(auth.room);
    if (found?.def?.presenceEnabled) {
      const id = this._connectionId(connection);
      if (!this.presence.has(auth.room)) this.presence.set(auth.room, new Map());
      this.presence.get(auth.room).set(id, {
        id,
        joinedAt: Date.now(),
        transport: connection?.transport || null,
        userId: context.userId || null,
      });
    }

    return auth;
  }

  leave(connection, room) {
    const cleanRoom = sanitizeRoomName(room, { fallback: null });
    if (!cleanRoom) return;
    connection.leave(cleanRoom);
    const id = this._connectionId(connection);
    this.presence.get(cleanRoom)?.delete(id);
  }

  snapshot() {
    const presence = {};
    for (const [room, entries] of this.presence) presence[room] = Array.from(entries.values());
    return {
      defaultAllow: this.defaultAllow,
      rooms: this.definitions.map((d) => ({ pattern: d.pattern, presence: d.presenceEnabled, encrypted: d.encryptedFlag, rate: d.rate })),
      presence,
    };
  }

  _connectionId(connection) {
    try {
      const id = typeof connection?.id === 'function' ? connection.id() : null;
      if (id) return String(id);
    } catch {}
    return `conn:${Math.random().toString(36).slice(2)}`;
  }

  static fromConfig(config = {}) {
    const policy = new LiveRoomPolicy({ defaultAllow: config.defaultAllow !== false });
    const rooms = config.rooms && typeof config.rooms === 'object' ? config.rooms : {};
    for (const [pattern, opts] of Object.entries(rooms)) {
      const def = policy.room(pattern);
      if (opts?.presence) def.presence(true);
      if (opts?.encrypted) def.encrypted(true);
      if (opts?.rateLimit) def.rateLimit(opts.rateLimit);
      if (opts?.allow === false) def.authorize(() => false);
    }
    return policy;
  }
}
