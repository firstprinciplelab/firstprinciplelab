'use strict';

import { HttpConfigurationError } from '../errors/index.js';

const PHASES = Object.freeze(['request', 'attempt', 'redirect', 'response', 'error', 'cache']);

export class InterceptorManager {
  constructor(options = {}) {
    this.errorPolicy = options.errorPolicy || 'propagate';
    this.frozen = false;
    this.sequence = 0;
    this.phases = Object.fromEntries(PHASES.map((phase) => [phase, []]));
  }

  use(phase, handler, options = {}) {
    const name = normalizePhase(phase);
    if (this.frozen) throw new HttpConfigurationError('Interceptor registry is frozen.', { code: 'HTTP_INTERCEPTORS_FROZEN' });
    if (typeof handler !== 'function') throw new TypeError('Interceptor handler must be a function.');
    const entry = {
      id: options.id || `${name}:${++this.sequence}`,
      handler,
      priority: Number(options.priority) || 0,
      order: this.sequence,
      once: options.once === true,
      owner: options.owner || null,
      tags: new Set(Array.isArray(options.tags) ? options.tags.map(String) : options.tags ? [String(options.tags)] : []),
      match: typeof options.match === 'function' ? options.match : null,
      active: true,
    };
    this.phases[name].push(entry);
    this.phases[name].sort((left, right) => right.priority - left.priority || left.order - right.order);
    return entry.id;
  }

  request(handler, options) { return this.use('request', handler, options); }
  attempt(handler, options) { return this.use('attempt', handler, options); }
  redirect(handler, options) { return this.use('redirect', handler, options); }
  response(handler, options) { return this.use('response', handler, options); }
  error(handler, options) { return this.use('error', handler, options); }
  cache(handler, options) { return this.use('cache', handler, options); }

  eject(id) {
    for (const entries of Object.values(this.phases)) {
      const entry = entries.find((candidate) => candidate.id === id);
      if (entry) { entry.active = false; return true; }
    }
    return false;
  }

  clear(phase = null) {
    if (this.frozen) throw new HttpConfigurationError('Interceptor registry is frozen.', { code: 'HTTP_INTERCEPTORS_FROZEN' });
    if (phase) this.phases[normalizePhase(phase)] = [];
    else for (const name of PHASES) this.phases[name] = [];
    return this;
  }

  freeze() { this.frozen = true; return this; }

  async run(phase, value, context = {}) {
    const name = normalizePhase(phase);
    let current = value;
    for (const entry of this.phases[name]) {
      if (!entry.active || (entry.match && !await entry.match(current, context))) continue;
      try {
        const result = await entry.handler(current, context);
        if (result !== undefined) current = result;
        if (entry.once) entry.active = false;
      } catch (error) {
        if (this.errorPolicy === 'isolate') {
          context.onInterceptorError?.(error, entry, name);
          continue;
        }
        throw error;
      }
    }
    return current;
  }

  async recover(error, context = {}) {
    let current = error;
    for (const entry of this.phases.error) {
      if (!entry.active || (entry.match && !await entry.match(current, context))) continue;
      try {
        const result = await entry.handler(current, context);
        if (entry.once) entry.active = false;
        if (result !== undefined) return { recovered: true, value: result };
      } catch (next) {
        current = next;
      }
    }
    return { recovered: false, error: current };
  }

  list(phase = null) {
    const serialize = (entry) => ({ id: entry.id, priority: entry.priority, once: entry.once, owner: entry.owner, tags: [...entry.tags], active: entry.active });
    if (phase) return this.phases[normalizePhase(phase)].map(serialize);
    return Object.fromEntries(PHASES.map((name) => [name, this.phases[name].map(serialize)]));
  }
}

function normalizePhase(phase) {
  const value = String(phase || '').toLowerCase();
  if (!PHASES.includes(value)) throw new HttpConfigurationError(`Unsupported interceptor phase '${value}'.`, { code: 'HTTP_INTERCEPTOR_PHASE_INVALID' });
  return value;
}
