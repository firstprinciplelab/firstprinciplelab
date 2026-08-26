'use strict';

// src/session/doctor.js
// Production-readiness diagnostics with redacted output and capability checks.

import { validateSessionSecrets } from './crypto.js';
import { storeCapabilities } from './store-capabilities.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}
function configGet(config, key, fallback = undefined) {
  try {
    if (config?.get) {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}
function check(list, ok, code, message, details = {}) {
  list.push({ ok: ok !== false, code, message, details });
}

export class SessionDoctorCommand {
  constructor(appOrManager, options = {}) {
    this.app = appOrManager?.resolve ? appOrManager : null;
    this.manager = appOrManager?.getSession ? appOrManager : null;
    this.options = options;
    this.signature = 'session:doctor';
    this.description = 'Inspect session security, storage guarantees, lifecycle, distribution, and production readiness.';
  }

  async handle(args = {}) {
    const report = await this.inspect(args);
    if (args.return === true || args.json === false) return report;
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return report.ok ? 0 : 1;
  }

  async inspect(args = {}) {
    const manager = this.manager || safeResolve(this.app, 'session') || safeResolve(this.app, 'session.manager');
    const configService = safeResolve(this.app, 'config');
    const configured = configGet(configService, 'session', this.options) || this.options;
    const checks = [];
    if (!manager) {
      check(checks, false, 'manager_unavailable', 'Session manager could not be resolved.');
      return report(checks, null);
    }

    const production = args.production === true || manager.config?.production === true || process.env.NODE_ENV === 'production';
    const secretInput = configured.keys || configured.secrets || configured.secret
      || manager.options?.keys || manager.options?.keyRing || manager.options?.secrets || manager.options?.secret;
    const secrets = validateSessionSecrets(secretInput, { production, strict: manager.config?.profile === 'strict' });
    check(checks, secrets.ok, 'secrets', secrets.ok ? 'Session key ring satisfies the active policy.' : 'Session key ring violates the active policy.', {
      keys: secrets.keys,
      errors: secrets.errors,
      warnings: secrets.warnings,
    });

    const cookie = manager.cookieOptions || {};
    const sameSite = String(cookie.sameSite || 'Lax').toLowerCase();
    check(checks, !(sameSite === 'none' && cookie.secure === false), 'cookie_same_site', 'SameSite=None must be paired with Secure.', { sameSite, secure: cookie.secure });
    check(checks, cookie.httpOnly !== false, 'cookie_http_only', 'Session cookie should remain HttpOnly.', { httpOnly: cookie.httpOnly !== false });
    check(checks, !!manager.baseCookieName, 'cookie_name', 'Session cookie name is configured.', { cookieName: manager.baseCookieName });
    check(checks, manager.ttlMs() >= 0, 'idle_ttl', 'Idle lifetime is valid.', { ttlMs: manager.ttlMs() });
    check(checks, Number(manager.config?.token?.writeVersion) >= (production ? 3 : 2), 'token_version', production ? 'Production should write v3 purpose-bound tokens.' : 'Token version is supported.', { writeVersion: manager.config?.token?.writeVersion });
    check(checks, Number(manager.config?.serializer?.maxSessionBytes) > 0, 'serializer_bound', 'Session serialization has a hard byte ceiling.', { maxSessionBytes: manager.config?.serializer?.maxSessionBytes });

    const capabilities = storeCapabilities(manager.store);
    const needsCas = manager.conflict !== 'last-write-wins';
    check(checks, !needsCas || capabilities.atomicCompareAndSwap, 'atomic_cas', 'Conflict policy must be backed by atomic compare-and-swap.', { conflict: manager.conflict, capabilities });
    check(checks, !production || manager.store == null || capabilities.ttl, 'store_ttl', 'Production stateful stores should support TTL.', { capabilities });

    const health = await manager.health();
    check(checks, health.store?.ok !== false, 'store_health', 'Session store health probe.', health.store || {});
    check(checks, health.registry?.ok !== false, 'registry_health', 'Session registry health probe.', health.registry || {});
    check(checks, health.revocation?.ok !== false || !manager.config?.revocation?.failClosed, 'revocation_health', 'Revocation epoch service health probe.', health.revocation || {});
    check(checks, health.invalidation?.ok !== false || !manager.config?.invalidation?.required, 'invalidation_health', 'Invalidation transport health probe.', health.invalidation || {});

    const queue = health.commitQueue || {};
    const queueRatio = queue.maxQueued ? Number(queue.queued || 0) / queue.maxQueued : 0;
    check(checks, queueRatio < 0.9, 'commit_backpressure', 'Commit queue has safe remaining capacity.', { queued: queue.queued || 0, maxQueued: queue.maxQueued || 0, utilization: queueRatio });

    const middleware = safeResolve(this.app, 'session.middleware');
    if (this.app) check(checks, typeof middleware === 'function', 'middleware_callable', 'session.middleware resolves to a callable function.');
    const csrf = safeResolve(this.app, 'session.csrf.middleware');
    if (this.app) check(checks, csrf == null || typeof csrf === 'function', 'csrf_callable', 'session.csrf.middleware is callable when registered.');

    return report(checks, {
      profile: manager.config?.profile,
      stateful: !!manager.store,
      driver: manager.store?.name || 'stateless',
      capabilities,
      health,
      statistics: manager.stats(),
    });
  }
}

function report(checks, context) {
  const failed = checks.filter((item) => item.ok === false);
  const warnings = checks.filter((item) => item.details?.warnings?.length);
  return {
    ok: failed.length === 0,
    checkedAt: new Date().toISOString(),
    summary: { total: checks.length, passed: checks.length - failed.length, failed: failed.length, warnings: warnings.length },
    checks,
    context,
  };
}

export default SessionDoctorCommand;
