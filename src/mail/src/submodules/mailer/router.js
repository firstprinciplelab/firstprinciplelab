"use strict";

const EventEmitter = require("events");

/**
 * Router — health-aware, weighted router with pause/resume.
 * CommonJS, zero-dep. Produces a provider chain (primary → fallbacks).
 */
class Router extends EventEmitter {
  constructor(opts) {
    super();
    const o = opts || {};
    this._providers = Object.create(null); // name -> instance
    this._weights   = Object.assign(Object.create(null), o.weights || {}); // name -> weight (int)
    this._paused    = new Set(); // paused provider names
    this._health    = new Map(); // name -> { fails, openUntil }
    this._cooldown  = { baseMs: 250, maxMs: 30000 };
    this._routeFn   = null; // (ctx) => string | [string] | [{key,weight}]
    this._rr        = { arr: [], ix: 0 };
  }

  use(name, instance) {
    if (typeof name !== "string" || !name) return this;
    this._providers[name] = instance;
    if (this._weights[name] == null) this._weights[name] = 1;
    this._rebuildRing();
    return this;
  }
  has(name) { return !!this._providers[name]; }

  weights(map) {
    if (map && typeof map === "object") {
      for (const k of Object.keys(map)) this._weights[k] = Math.max(0, (map[k] | 0) || 0);
      this._rebuildRing();
    }
    return this;
  }

  pause(name) { this._paused.add(name); return this; }
  resume(name) { this._paused.delete(name); return this; }

  route(fn) { if (typeof fn === "function") this._routeFn = fn; return this; }

  isCooling(name) {
    const s = this._health.get(name);
    return !!(s && (s.openUntil | 0) > (Date.now() | 0));
  }
  cooldownMs(name) {
    const s = this._health.get(name);
    return Math.max(0, (s && s.openUntil ? s.openUntil - Date.now() : 0));
  }

  reportFailure(name) {
    const now = Date.now();
    const s = this._health.get(name) || { fails: 0, openUntil: 0 };
    s.fails = (s.fails | 0) + 1;
    const delay = Math.min(this._cooldown.maxMs | 0 || 30000, (this._cooldown.baseMs | 0 || 250) * Math.pow(2, s.fails - 1));
    s.openUntil = now + delay;
    this._health.set(name, s);
    this.emit("health", { name, state: "open", until: s.openUntil, fails: s.fails });
  }

  reportSuccess(name) {
    const s = this._health.get(name) || { fails: 0, openUntil: 0 };
    if (s.fails > 0 || s.openUntil > 0) {
      s.fails = 0; s.openUntil = 0;
      this._health.set(name, s);
      this.emit("health", { name, state: "closed" });
    }
  }

  resolveChain(ctx) {
    // Start from rule output, then fill with weighted RR + remaining by weight desc.
    const set = new Set();
    const add = (k) => { if (k && this._providers[k] && this._paused.has(k) === false) set.add(k); };

    const rule = typeof this._routeFn === "function" ? this._routeFn(ctx || {}) : null;
    if (typeof rule === "string") add(rule);
    else if (Array.isArray(rule)) {
      for (const it of rule) {
        if (typeof it === "string") add(it);
        else if (it && typeof it === "object" && it.key) {
          this._weights[it.key] = (it.weight | 0) || this._weights[it.key] || 1;
          add(it.key);
        }
      }
    }

    if (set.size === 0) {
      const pick = this._weightedNext();
      if (pick) add(pick);
    }

    const seen = new Set(set);
    // Fill remaining by weight (deterministic), skipping paused/cooling.
    const rest = Object.keys(this._providers)
      .filter((k) => seen.has(k) === false && this._paused.has(k) === false && this.isCooling(k) === false)
      .sort((a, b) => ((this._weights[b] | 0) - (this._weights[a] | 0)));
    for (const k of rest) add(k);

    // If top pick is cooling, rotate until a healthy one leads; still keep full chain for downstream try-fail.
    const chain = Array.from(set);
    for (let i = 0; i < chain.length; i++) {
      if (this.isCooling(chain[0]) === false) break;
      chain.push(chain.shift());
    }
    return chain;
  }

  snapshot() {
    const out = Object.create(null);
    for (const k of Object.keys(this._providers)) {
      out[k] = {
        weight: (this._weights[k] | 0) || 0,
        paused: this._paused.has(k) === true,
        coolingMs: this.cooldownMs(k),
      };
    }
    return out;
  }

  // ---- internals ----
  _rebuildRing() {
    const a = [];
    for (const k of Object.keys(this._providers)) {
      const w = (this._weights[k] | 0) || 0;
      for (let i = 0; i < w; i++) a.push(k);
    }
    this._rr = { arr: a, ix: 0 };
  }
  _weightedNext() {
    const a = this._rr.arr;
    if (!a || a.length === 0) return null;
    const start = this._rr.ix;
    for (;;) {
      const name = a[this._rr.ix];
      this._rr.ix = (this._rr.ix + 1) % a.length;
      if (this._paused.has(name) === false && this.isCooling(name) === false) return name;
      if (this._rr.ix === start) return null;
    }
  }
}

module.exports = Router;


