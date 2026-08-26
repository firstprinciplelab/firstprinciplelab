'use strict';

// src/udp/skins/reliable/session-store.js

import { Peer } from './peer.js';
import { DEFAULTS } from '../../protocol/opcodes.js';

export class SessionStore {
  /**
   * @param {import('../../core/server.js').RawNodeServer} serverContext
   * @param {Object} options
   */
  constructor(serverContext, options = {}) {
    this.server = serverContext;
    this.sessions = new Map(); // Map<"IP:PORT", Peer>
    this.active = new Set();   // Set<Peer> requiring ticks

    this.options = {
      tickIntervalMs: Number.isInteger(options.tickIntervalMs) ? options.tickIntervalMs : 25,
      cleanupIntervalMs: Number.isInteger(options.cleanupIntervalMs) ? options.cleanupIntervalMs : 5000,
      idleTimeoutMs: Number.isInteger(options.idleTimeoutMs) ? options.idleTimeoutMs : DEFAULTS.sessionIdleTimeout,
      maxSessions: Number.isInteger(options.maxSessions) ? options.maxSessions : 100000,
      maxCleanupPerRun: Number.isInteger(options.maxCleanupPerRun) ? options.maxCleanupPerRun : 2000,
      peerOptions: options.peerOptions || {}
    };

    this._cleanupIter = null;

    this._tickTimer = setInterval(() => this._tick(), this.options.tickIntervalMs);
    this._cleanupTimer = setInterval(() => this._cleanup(), this.options.cleanupIntervalMs);

    this._tickTimer.unref?.();
    this._cleanupTimer.unref?.();
  }

   _makeKey(rinfo) {
    return `${rinfo.address}:${rinfo.port}`;
  }

  peek(rinfo) {
    const key = this._makeKey(rinfo);
    return this.sessions.get(key) || null;
  }

  /**
   * @param {object} rinfo
   * @param {object|boolean} [opts]
   *  - boolean: create? (back-compat)
   *  - { create?: boolean }
   */
  get(rinfo, opts = undefined) {
    const key = this._makeKey(rinfo);

    let create = true;
    if (typeof opts === 'boolean') create = opts;
    else if (opts && typeof opts === 'object') create = opts.create !== false;

    let peer = this.sessions.get(key);
    if (!peer) {
      if (!create) return null;

      // Session cap protection (evict oldest)
      if (this.sessions.size >= this.options.maxSessions) {
        const oldestKey = this.sessions.keys().next().value;
        if (oldestKey) {
          const oldest = this.sessions.get(oldestKey);
          if (oldest) {
            this.active.delete(oldest);
            oldest.destroy?.();
          }
          this.sessions.delete(oldestKey);
        }
      }

      peer = new Peer(
        rinfo.address,
        rinfo.port,
        (buf, port, address) => this.server.send(buf, port, address),
        {
          ...this.options.peerOptions,
          hooks: {
            onNeedTick: (p) => this.active.add(p)
          }
        }
      );

      this.sessions.set(key, peer);
    }

    peer.touch();
    return peer;
  }


  deletePeer(peer) {
    const key = `${peer.address}:${peer.port}`;
    this.active.delete(peer);
    this.sessions.delete(key);
    peer.destroy?.();
  }

  _tick() {
    const now = Date.now();
    for (const peer of this.active) {
      const stillActive = peer.flush(now);
      if (!stillActive) this.active.delete(peer);
    }
  }

  _cleanup() {
    const now = Date.now();
    const idleTimeoutMs = this.options.idleTimeoutMs;

    if (!this._cleanupIter) this._cleanupIter = this.sessions.values();

    let scanned = 0;
    while (scanned < this.options.maxCleanupPerRun) {
      const next = this._cleanupIter.next();
      if (next.done) {
        this._cleanupIter = null;
        break;
      }

      const peer = next.value;
      scanned++;

      if (now - (peer.lastSeen || 0) > idleTimeoutMs) {
        this.deletePeer(peer);
      }
    }
  }

  destroy() {
    clearInterval(this._tickTimer);
    clearInterval(this._cleanupTimer);

    for (const peer of this.sessions.values()) peer.destroy?.();

    this.active.clear();
    this.sessions.clear();
  }
}
