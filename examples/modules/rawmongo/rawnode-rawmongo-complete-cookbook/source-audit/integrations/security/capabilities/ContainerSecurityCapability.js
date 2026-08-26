'use strict';

import { SecurityCapability } from '../contracts/SecurityCapability.js';
import { deepGet, redact, safeCall, safeHas, safeResolve, toArray } from '../support/safe.js';

/**
 * Lazy adapter over an existing RawNode service. It never imports or owns the
 * domain module; the domain module remains authoritative for its mechanics.
 */
export class ContainerSecurityCapability extends SecurityCapability {
  constructor(app, definition = {}) {
    const serviceKeys = Object.freeze(toArray(definition.serviceKeys || definition.serviceKey || definition.id));
    const resolveService = () => {
      for (const key of serviceKeys) {
        if (!safeHas(app, key)) continue;
        const service = safeResolve(app, key, null);
        if (service != null) return { key, service };
      }
      return { key: null, service: null };
    };

    super({
      ...definition,
      probe: async (context, options) => {
        const resolved = resolveService();
        if (!resolved.service) {
          return {
            ok: definition.optional === true,
            ready: false,
            live: true,
            available: false,
            state: 'unavailable',
            findings: [],
            snapshot: { serviceKeys, optional: definition.optional === true },
          };
        }

        const service = resolved.service;
        let health = null;
        let diagnostics = null;
        let snapshot = null;
        let capabilities = null;
        let profile = null;

        const healthCall = await safeCall(service, definition.healthMethods || ['health', 'checkHealth', 'healthCheck']);
        if (healthCall.error) throw healthCall.error;
        if (healthCall.called) health = await normalizeMaybeFunction(healthCall.value);

        if (options.diagnostics !== false) {
          const diagnosticCall = await safeCall(service, definition.diagnosticMethods || ['diagnostics', 'doctor', 'inspect']);
          if (diagnosticCall.called && !diagnosticCall.error) diagnostics = await normalizeMaybeFunction(diagnosticCall.value);
        }

        if (options.lightweight !== true) {
          const snapshotCall = await safeCall(service, definition.snapshotMethods || ['snapshot', 'stats', 'status', 'toJSON']);
          if (snapshotCall.called && !snapshotCall.error) snapshot = await normalizeMaybeFunction(snapshotCall.value);

          const capabilitiesCall = await safeCall(service, definition.capabilityMethods || ['capabilities']);
          if (capabilitiesCall.called && !capabilitiesCall.error) capabilities = await normalizeMaybeFunction(capabilitiesCall.value);
        }

        profile = firstDefined(
          health?.profile?.name,
          health?.profile,
          snapshot?.profile?.name,
          snapshot?.profile,
          service?.profile?.name,
          service?.profile,
          service?.config?.profile,
          service?.configuration?.profile?.name,
          service?.configuration?.get?.('profile'),
        );

        const base = {
          available: true,
          ok: health?.ok ?? health?.ready ?? health?.state !== 'failed',
          ready: health?.ready ?? health?.ok ?? health?.state !== 'failed',
          live: health?.live ?? health?.state !== 'closed',
          state: health?.state || snapshot?.state || 'available',
          profile,
          distributed: inferDistributed(health, diagnostics, snapshot, service),
          snapshot: redact({ binding: resolved.key, health, diagnostics, snapshot, capabilities }),
          findings: [],
        };

        if (typeof definition.analyze === 'function') {
          const analyzed = await definition.analyze({ app, service, binding: resolved.key, base, context, options });
          return { ...base, ...(analyzed || {}), snapshot: redact({ ...base.snapshot, ...(analyzed?.snapshot || {}) }) };
        }
        return base;
      },
      evaluate: definition.evaluate
        ? async (operation, context, options) => {
            const resolved = resolveService();
            return await definition.evaluate({ app, service: resolved.service, binding: resolved.key, operation, context, options });
          }
        : null,
      contain: definition.actions || definition.contain
        ? async (action, context, options) => {
            const resolved = resolveService();
            if (!resolved.service) return { supported: false, capability: definition.id, action, reason: 'service-unavailable' };
            if (typeof definition.contain === 'function') return await definition.contain({ app, service: resolved.service, binding: resolved.key, action, context, options });
            const spec = definition.actions?.[action];
            if (!spec) return { supported: false, capability: definition.id, action };
            return await invokeAction(resolved.service, spec, context, options);
          }
        : null,
      keys: definition.keys
        ? async (context, options) => {
            const resolved = resolveService();
            return resolved.service ? await definition.keys({ app, service: resolved.service, binding: resolved.key, context, options }) : [];
          }
        : null,
      metadata: { ...(definition.metadata || {}), serviceKeys },
    });
    this.app = app;
    this.serviceKeys = serviceKeys;
    this.resolveService = resolveService;
  }
}

async function invokeAction(service, spec, context, options) {
  if (typeof spec === 'function') return await spec(service, context, options);
  const methods = toArray(spec.methods || spec.method || spec);
  const args = typeof spec.args === 'function' ? await spec.args(context, options) : (spec.args || [context, options]);
  const result = await safeCall(service, methods, ...args);
  if (!result.called) return { supported: false, methods };
  if (result.error) throw result.error;
  return { supported: true, method: result.name, result: redact(result.value) };
}

async function normalizeMaybeFunction(value) {
  return typeof value === 'function' ? await value() : await value;
}

function inferDistributed(...values) {
  for (const value of values) {
    if (!value || typeof value !== 'object') continue;
    if (value.distributed === true || value.clustered === true) return true;
    if (value.distributed === false || value.clustered === false) return false;
    for (const path of ['driver', 'store.driver', 'store.name', 'revocation.driver', 'registry.driver', 'cluster.enabled']) {
      const candidate = deepGet(value, path);
      if (typeof candidate === 'string' && /redis|mongo|cluster|durable/i.test(candidate)) return true;
      if (path === 'cluster.enabled' && candidate === true) return true;
    }
  }
  return null;
}

function firstDefined(...values) {
  for (const value of values) if (value !== undefined && value !== null && value !== '') return value;
  return null;
}

export default ContainerSecurityCapability;
