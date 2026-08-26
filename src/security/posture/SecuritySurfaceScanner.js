'use strict';

import { deepFreeze, redact, safeResolve } from '../support/safe.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);

/**
 * Best-effort, side-effect-free application attack-surface inventory.
 * It reads public router/manager manifests only; it never boots a server,
 * imports route files, invokes handlers, or traverses arbitrary user objects.
 */
export class SecuritySurfaceScanner {
  constructor(options = {}) {
    this.app = options.app || null;
    this.internalPrefixes = options.internalPrefixes || ['/__rawnode', '/_rawnode', '/internal', '/metrics', '/health', '/studio'];
    this.maxRoutes = Math.max(1, Number(options.maxRoutes) || 100_000);
  }

  async scan(options = {}) {
    const router = safeResolve(this.app, 'router', null) || safeResolve(this.app, 'http.router', null);
    const routeManager = safeResolve(this.app, 'routes.manager', null) || safeResolve(this.app, 'routes', null);
    const providerManager = this.app?.providerManager || safeResolve(this.app, 'provider.manager', null);
    const routes = await collectRoutes(router, routeManager, this.maxRoutes);
    const middleware = collectMiddleware(router, routeManager);
    const listeners = collectListeners(this.app);
    const bindings = collectSecurityBindings(this.app);
    const providers = providerManager?.snapshot?.()
      || providerManager?.getProviders?.().map?.((entry) => ({ id: entry.id, name: entry.name, state: entry.state, capabilities: entry.capabilities }))
      || null;
    const issues = [];

    for (const route of routes) {
      const path = String(route.path || '');
      const visibleSecurity = route.middleware.some((name) => /auth|access|security|can|guard|policy|internal|signed|csrf/i.test(name));
      const internal = route.protocol === 'http' && this.internalPrefixes.some((prefix) => path.startsWith(prefix));
      if (internal && !visibleSecurity) {
        issues.push({
          code: 'SECURITY_INTERNAL_ROUTE_UNPROTECTED',
          severity: 'high',
          message: `Internal route '${route.method} ${path}' has no visible route-level security middleware.`,
          route,
          note: 'Global middleware may still protect this route; verify the compiled route graph.',
        });
      }
      if (/debug|diagnostic|metrics|studio|profiler|inspector/i.test(path) && route.public === true) {
        issues.push({ code: 'SECURITY_DIAGNOSTIC_ROUTE_PUBLIC', severity: 'high', message: `Diagnostic route '${path}' is explicitly marked public.`, route });
      }
      if (route.protocol === 'http' && !SAFE_METHODS.has(firstMethod(route.method)) && /admin|internal|studio|security|impersonat|revoke|rotate|flush/i.test(path) && !visibleSecurity) {
        issues.push({ code: 'SECURITY_SENSITIVE_MUTATION_ROUTE_UNPROTECTED', severity: 'critical', message: `Sensitive mutation route '${route.method} ${path}' has no visible route-level security middleware.`, route });
      }
      if (route.protocol === 'websocket' && /admin|internal|security/i.test(`${route.namespace || ''}:${route.event || path}`) && !visibleSecurity) {
        issues.push({ code: 'SECURITY_REALTIME_ADMIN_ROUTE_UNPROTECTED', severity: 'high', message: 'A sensitive WebSocket route has no visible route-level security middleware.', route });
      }
    }

    return deepFreeze({
      ok: !issues.some((issue) => issue.severity === 'critical' || issue.severity === 'high'),
      scannedAt: new Date().toISOString(),
      counts: { routes: routes.length, middleware: middleware.length, listeners: listeners.length, bindings: bindings.length, issues: issues.length },
      routes,
      middleware,
      listeners,
      bindings,
      providers: redact(providers),
      issues,
    });
  }
}

async function collectRoutes(router, routeManager, maxRoutes) {
  const sources = [];
  for (const target of unique([routeManager, router])) {
    if (!target) continue;
    if (typeof target.list === 'function') {
      try {
        const listed = await target.list({ handlers: false });
        if (listed) sources.push(listed);
      } catch {}
    }
    for (const candidate of [target.routes, target.stack, target.routeTable, target.router?.routes]) {
      if (candidate) sources.push(candidate);
    }
  }

  const output = [];
  const seen = new Set();
  for (const source of sources) {
    for (const row of rowsFrom(source, maxRoutes - output.length)) {
      const normalized = normalizeRoute(row);
      if (!normalized) continue;
      const key = `${normalized.protocol}:${normalized.method}:${normalized.path}:${normalized.name || ''}:${normalized.event || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      output.push(normalized);
      if (output.length >= maxRoutes) break;
    }
    if (output.length >= maxRoutes) break;
  }
  return output.sort((a, b) => a.protocol.localeCompare(b.protocol) || a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

function rowsFrom(source, limit) {
  if (!source || limit <= 0) return [];
  if (Array.isArray(source)) return source.flat(3).slice(0, limit);
  if (source instanceof Map || source instanceof Set) return [...source.values()].flat(3).slice(0, limit);
  if (typeof source?.manifest === 'function') {
    try { return rowsFrom(source.manifest(), limit); } catch {}
  }
  if (typeof source === 'object') return Object.values(source).flat(3).slice(0, limit);
  return [];
}

function normalizeRoute(row) {
  if (!row || typeof row !== 'object') return null;
  const protocol = normalizeProtocol(row.protocol || (row.kind === 'rpc' ? 'tcp' : inferProtocol(row)));
  const method = row.method || row.methods || row.verb || (protocol === 'http' ? '*' : String(row.kind || row.type || '*').toUpperCase());
  const path = row.path || row.pattern || row.uri || row.route || row.matcher || row.signature || row.event || row.name || null;
  if (!path) return null;
  const rawMiddleware = row.middleware || row.middlewares || row.handlers?.middleware || row.meta?.middleware || [];
  return {
    method: Array.isArray(method) ? method.join(',') : String(method).toUpperCase(),
    path: String(path),
    name: row.name || row.routeName || row.meta?.name || null,
    namespace: row.namespace || row.namespaceValue || row.meta?.namespace || null,
    event: row.event || row.eventValue || row.meta?.event || null,
    middleware: (Array.isArray(rawMiddleware) ? rawMiddleware : [rawMiddleware]).filter(Boolean).map(middlewareName),
    public: row.public === true || row.auth === false || row.meta?.public === true,
    protocol,
    kind: row.kind || row.type || null,
  };
}

function collectMiddleware(router, routeManager) {
  const output = new Map();
  for (const target of unique([router, routeManager, routeManager?.middlewareResolver])) {
    for (const map of [target?.middlewareMap, target?.middleware, target?.aliases, target?.middlewareResolver?.aliases]) {
      if (!map) continue;
      const entries = map instanceof Map ? map.entries() : Object.entries(map);
      for (const [name, value] of entries) output.set(String(name), { name: String(name), type: typeof value === 'function' ? 'function' : value?.constructor?.name || typeof value });
    }
  }
  return [...output.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function collectListeners(app) {
  const keys = ['http.server.manager', 'websocket.server', 'ws.server', 'tcp.server', 'udp.server', 'unified.server'];
  const output = [];
  for (const key of keys) {
    const service = safeResolve(app, key, null);
    if (!service) continue;
    let address = null;
    try { address = service.address?.() || service.server?.address?.() || service.socket?.address?.() || null; } catch {}
    output.push({ key, state: service.state || service.status?.().state || null, address: redact(address) });
  }
  return output;
}

function collectSecurityBindings(app) {
  const keys = new Set();
  for (const tag of ['security', 'security.capability', 'security.policy', 'security.responder']) {
    for (const target of [app, app?.container]) {
      try { for (const key of target?.keysTagged?.(tag) || []) keys.add(String(key)); } catch {}
    }
  }
  return [...keys].sort();
}

function inferProtocol(row) {
  if (row.method || row.methods || row.verb || row.uri) return 'http';
  if (row.namespace || row.event) return 'websocket';
  return 'internal';
}
function normalizeProtocol(value) { const name = String(value || 'internal').toLowerCase(); return name === 'ws' ? 'websocket' : name; }
function middlewareName(value) { if (typeof value === 'string') return value; if (typeof value === 'function') return value.name || '[function]'; return value?.name || value?.constructor?.name || '[middleware]'; }
function firstMethod(value) { return String(value || '').split(',')[0].trim().toUpperCase(); }
function unique(values) { return [...new Set(values.filter(Boolean))]; }

export default SecuritySurfaceScanner;
