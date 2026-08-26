'use strict';

function withTimeout(work, timeoutMs, name) {
  const timeout = Number(timeoutMs || 0);
  if (!(timeout > 0)) return Promise.resolve(work);
  let timer;
  return Promise.race([
    Promise.resolve(work),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`Readiness check '${name}' exceeded ${timeout}ms.`);
        error.code = 'READINESS_TIMEOUT';
        reject(error);
      }, timeout);
      timer.unref?.();
    }),
  ]).finally(() => clearTimeout(timer));
}

export class ReadinessRegistry {
  constructor(options = {}) {
    this.checks = new Map();
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 64);
    this.history = [];
  }

  register(name, check, options = {}) {
    if (!name || typeof check !== 'function') throw new TypeError('ReadinessRegistry.register(name, check) requires a function.');
    this.checks.set(String(name), {
      name: String(name),
      check,
      critical: options.critical !== false,
      timeoutMs: Number(options.timeoutMs || 0),
      tags: Array.isArray(options.tags) ? options.tags.slice() : [],
      last: null,
    });
    return this;
  }

  unregister(name) {
    return this.checks.delete(String(name));
  }

  async check(name, context = {}) {
    const record = this.checks.get(String(name));
    if (!record) return null;
    const startedAt = Date.now();

    try {
      const output = await withTimeout(record.check(context), record.timeoutMs, record.name);
      const normalized = output && typeof output === 'object'
        ? { ok: output.ok !== false, ...output }
        : { ok: output !== false, value: output };
      record.last = {
        ...normalized,
        name: record.name,
        critical: record.critical,
        durationMs: Date.now() - startedAt,
        checkedAt: Date.now(),
      };
    } catch (error) {
      record.last = {
        ok: false,
        name: record.name,
        critical: record.critical,
        durationMs: Date.now() - startedAt,
        checkedAt: Date.now(),
        error: error?.message || String(error),
        code: error?.code || error?.name || 'READINESS_ERROR',
      };
    }

    this._remember(record.last);
    return { ...record.last };
  }

  async ready(context = {}) {
    const checks = await Promise.all(Array.from(this.checks.keys(), (name) => this.check(name, context)));
    const failed = checks.filter((entry) => entry && entry.ok === false);
    return {
      ok: !failed.some((entry) => entry.critical),
      checks,
      failed,
      checkedAt: Date.now(),
    };
  }

  async live(context = {}) {
    const checks = await Promise.all(
      Array.from(this.checks.values())
        .filter((record) => record.tags.includes('liveness'))
        .map((record) => this.check(record.name, context)),
    );
    return {
      ok: checks.every((entry) => entry?.ok !== false),
      checks,
      checkedAt: Date.now(),
    };
  }

  snapshot() {
    return {
      checks: Array.from(this.checks.values(), (record) => ({
        name: record.name,
        critical: record.critical,
        timeoutMs: record.timeoutMs,
        tags: record.tags.slice(),
        last: record.last ? { ...record.last } : null,
      })),
      history: this.history.slice(),
    };
  }

  _remember(entry) {
    if (!this.historyLimit) return;
    this.history.push({ ...entry });
    if (this.history.length > this.historyLimit) this.history.shift();
  }
}

export default ReadinessRegistry;
