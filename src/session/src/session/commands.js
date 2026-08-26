'use strict';

import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { SessionDoctorCommand } from './doctor.js';
import { validateSessionSecrets } from './crypto.js';

class SessionCommand {
  constructor(appOrManager) {
    this.app = appOrManager?.resolve ? appOrManager : null;
    this.manager = appOrManager?.getSession ? appOrManager : null;
  }
  resolveManager() {
    if (this.manager) return this.manager;
    for (const key of ['session', 'session.manager']) {
      try { const value = this.app?.resolve?.(key); if (value) return value; } catch {}
    }
    throw new Error('Session manager could not be resolved.');
  }
  output(value, options = {}) {
    if (options.return === true) return value;
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
    return value?.ok === false ? 1 : 0;
  }
}

export class SessionStatsCommand extends SessionCommand {
  constructor(app) { super(app); this.signature = 'session:stats'; this.description = 'Display session runtime, store, registry, queue, and metrics statistics.'; }
  async handle(options = {}) { const manager = this.resolveManager(); return this.output({ ok: true, generatedAt: new Date().toISOString(), health: await manager.health(), stats: manager.stats() }, options); }
}

export class SessionStoreProbeCommand extends SessionCommand {
  constructor(app) { super(app); this.signature = 'session:store:probe'; this.description = 'Run a reversible write/read/CAS/touch/destroy probe against the configured session store.'; }
  async handle(options = {}) {
    const manager = this.resolveManager();
    if (!manager.store) return this.output({ ok: true, stateful: false, message: 'Stateless sessions do not use a server-side store.' }, options);
    const id = `__rawnode_session_probe__:${randomUUID()}`;
    const started = performance.now();
    const checks = [];
    try {
      const created = await manager.store.compareAndSwap?.(id, { probe: 1 }, 10_000, 0, {})
        || await manager.store.set(id, { probe: 1 }, 10_000);
      checks.push({ name: 'write', ok: created?.ok !== false, result: created });
      const read = await (manager.store.getWithMeta?.(id) || manager.store.get(id));
      checks.push({ name: 'read', ok: !!read, version: read?.version ?? null });
      if (typeof manager.store.compareAndSwap === 'function' && read?.version != null) {
        const cas = await manager.store.compareAndSwap(id, { probe: 2 }, 10_000, read.version, {});
        checks.push({ name: 'cas', ok: cas?.ok === true, result: cas });
      }
      if (typeof manager.store.touch === 'function') checks.push({ name: 'touch', ok: await manager.store.touch(id, 10_000) !== false });
    } finally {
      checks.push({ name: 'destroy', ok: await manager.store.destroy(id) !== false });
    }
    return this.output({ ok: checks.every((item) => item.ok), driver: manager.store.name, elapsedMs: performance.now() - started, checks }, options);
  }
}

export class SessionPruneCommand extends SessionCommand {
  constructor(app) { super(app); this.signature = 'session:prune'; this.description = 'Prune expired process-local session and registry entries within configured budgets.'; }
  async handle(options = {}) {
    const manager = this.resolveManager();
    const store = typeof manager.store?.pruneExpired === 'function' ? await manager.store.pruneExpired(options) : 0;
    const registry = typeof manager.registry?.pruneExpired === 'function' ? await manager.registry.pruneExpired(Date.now(), options) : 0;
    return this.output({ ok: true, pruned: { store: Number(store) || 0, registry: Number(registry) || 0 } }, options);
  }
}

export class SessionRevokeCommand extends SessionCommand {
  constructor(app) { super(app); this.signature = 'session:revoke {scope} {id}'; this.description = 'Revoke one session or all sessions for a user or tenant.'; }
  async handle(scope, id, options = {}) {
    if (scope && typeof scope === 'object') { options = scope; scope = options.scope; id = options.id; }
    const manager = this.resolveManager();
    let count;
    if (scope === 'session') { await manager.destroy(id, { reason: options.reason || 'console_revoke' }); count = 1; }
    else if (scope === 'user') count = await manager.destroyUserSessions(id, { reason: options.reason || 'console_revoke_user' });
    else if (scope === 'tenant') count = await manager.destroyTenantSessions(id, { reason: options.reason || 'console_revoke_tenant' });
    else throw new Error("scope must be 'session', 'user', or 'tenant'.");
    return this.output({ ok: true, scope, id: String(id), revoked: Number(count) || 0 }, options);
  }
}

export class SessionKeysCheckCommand extends SessionCommand {
  constructor(app) { super(app); this.signature = 'session:keys:check'; this.description = 'Validate session encryption key strength and rotation metadata without revealing secrets.'; }
  async handle(options = {}) {
    const manager = this.resolveManager();
    const result = validateSessionSecrets(manager.options.keys || manager.options.keyRing || manager.options.secrets || manager.options.secret, { production: options.production ?? manager.config.production, strict: manager.config.profile === 'strict' });
    return this.output({ ok: result.ok, keys: result.keys, errors: result.errors, warnings: result.warnings }, options);
  }
}

export class SessionBenchmarkCommand extends SessionCommand {
  constructor(app) { super(app); this.signature = 'session:benchmark'; this.description = 'Run bounded serializer, token, and memory-store microbenchmarks.'; }
  async handle(options = {}) {
    const manager = this.resolveManager();
    const iterations = Math.max(1, Math.min(1_000_000, Number(options.iterations) || 10_000));
    const sample = { userId: 'u1', roles: ['admin', 'editor'], cart: { count: 3 }, csrf: 'redacted' };
    let started = performance.now();
    for (let index = 0; index < iterations; index++) manager.serializer.prepare(sample, { hash: false });
    const serializeMs = performance.now() - started;
    started = performance.now();
    for (let index = 0; index < iterations; index++) manager.tokenForStateless(sample, {}, { secure: false });
    const tokenMs = performance.now() - started;
    return this.output({ ok: true, iterations, serializer: rate(iterations, serializeMs), token: rate(iterations, tokenMs) }, options);
  }
}

function rate(iterations, milliseconds) { return { milliseconds, operationsPerSecond: milliseconds > 0 ? iterations / milliseconds * 1000 : Infinity }; }

export const SESSION_COMMANDS = Object.freeze([
  SessionDoctorCommand,
  SessionStatsCommand,
  SessionStoreProbeCommand,
  SessionPruneCommand,
  SessionRevokeCommand,
  SessionKeysCheckCommand,
  SessionBenchmarkCommand,
]);

export default SESSION_COMMANDS;
