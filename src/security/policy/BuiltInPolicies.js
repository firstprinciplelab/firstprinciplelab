'use strict';

import { SecurityDecision } from '../contracts/SecurityDecision.js';
import { deepGet, redact, safeCall, safeResolve } from '../support/safe.js';

export function registerBuiltInPolicies(registry, dependencies = {}, options = {}) {
  const policies = createBuiltInPolicies(dependencies, options);
  return registry.registerMany(policies, { duplicate: options.duplicate || 'ignore' });
}

export function createBuiltInPolicies(dependencies = {}, options = {}) {
  const quarantine = dependencies.quarantine;
  const admission = dependencies.admission;
  const risk = dependencies.risk;
  const incidents = dependencies.incidents;
  const access = dependencies.access || (() => safeResolve(dependencies.app, 'access', null) || safeResolve(dependencies.app, 'gate', null));

  return [
    policy('always-allow', async () => SecurityDecision.allow({ code: 'SECURITY_ALWAYS_ALLOW' }), { terminal: true }),
    policy('always-deny', async () => SecurityDecision.deny({ code: 'SECURITY_ALWAYS_DENY' }), { terminal: true }),
    policy('authenticated', async (_operation, context) => context?.assurance?.authenticated
      ? SecurityDecision.allow({ code: 'SECURITY_AUTHENTICATED' })
      : SecurityDecision.deny({ code: 'SECURITY_AUTHENTICATION_REQUIRED', message: 'Authentication is required.', severity: 'high' })),
    policy('mfa', async (_operation, context) => context?.assurance?.mfa
      ? SecurityDecision.allow({ code: 'SECURITY_MFA_SATISFIED' })
      : SecurityDecision.challenge({ code: 'SECURITY_MFA_REQUIRED', message: 'Multi-factor authentication is required.', obligations: [{ type: 'mfa' }] })),
    policy('recent-authentication', async (_operation, context, runtime) => {
      const maximumAgeMs = Number(runtime.options?.maximumAgeMs ?? runtime.options?.maxAgeMs ?? 15 * 60_000);
      const age = Number(context?.assurance?.authenticationAgeMs);
      const recent = context?.assurance?.recentAuthentication === true || (Number.isFinite(age) && age <= maximumAgeMs);
      return recent
        ? SecurityDecision.allow({ code: 'SECURITY_RECENT_AUTHENTICATION_SATISFIED' })
        : SecurityDecision.challenge({ code: 'SECURITY_RECENT_AUTHENTICATION_REQUIRED', message: 'Recent authentication is required.', obligations: [{ type: 'reauthenticate', maximumAgeMs }] });
    }),
    policy('secure-transport', async (_operation, context) => context?.assurance?.secureTransport || context?.transport?.secure
      ? SecurityDecision.allow({ code: 'SECURITY_SECURE_TRANSPORT' })
      : SecurityDecision.deny({ code: 'SECURITY_SECURE_TRANSPORT_REQUIRED', message: 'A secure transport is required.', severity: 'critical' })),
    policy('sender-constrained-token', async (_operation, context) => context?.assurance?.senderConstrained
      ? SecurityDecision.allow({ code: 'SECURITY_SENDER_CONSTRAINED_TOKEN' })
      : SecurityDecision.deny({ code: 'SECURITY_SENDER_CONSTRAINED_TOKEN_REQUIRED', message: 'A sender-constrained token is required.', severity: 'high' })),
    policy('trusted-device', async (_operation, context) => context?.assurance?.trustedDevice
      ? SecurityDecision.allow({ code: 'SECURITY_TRUSTED_DEVICE' })
      : SecurityDecision.challenge({ code: 'SECURITY_TRUSTED_DEVICE_REQUIRED', obligations: [{ type: 'device-verification' }] })),
    policy('tenant-resolved', async (_operation, context) => context?.tenant?.id
      ? SecurityDecision.allow({ code: 'SECURITY_TENANT_RESOLVED' })
      : SecurityDecision.deny({ code: 'SECURITY_TENANT_REQUIRED', message: 'Tenant resolution is required.', severity: 'high' })),
    policy('tenant-boundary', async (_operation, context, runtime) => {
      const expected = runtime.options?.tenantId || deepGet(context?.resource, runtime.options?.resourceTenantPath || 'tenantId');
      if (!expected) return SecurityDecision.allow({ code: 'SECURITY_TENANT_BOUNDARY_NOT_APPLICABLE' });
      if (!context?.tenant?.id) {
        return SecurityDecision.deny({
          code: 'SECURITY_TENANT_BOUNDARY_UNRESOLVED',
          message: 'Tenant identity could not be resolved for a tenant-bound operation.',
          severity: 'critical',
          reasons: [{ expected: String(expected), actual: null }],
        });
      }
      if (String(expected) === String(context.tenant.id)) return SecurityDecision.allow({ code: 'SECURITY_TENANT_BOUNDARY' });
      return SecurityDecision.deny({ code: 'SECURITY_TENANT_BOUNDARY_VIOLATION', message: 'Cross-tenant access was denied.', severity: 'critical', reasons: [{ expected: String(expected), actual: String(context.tenant.id) }] });
    }),
    policy('not-quarantined', async (_operation, context) => {
      if (!quarantine) return SecurityDecision.defer({ code: 'SECURITY_QUARANTINE_UNAVAILABLE' });
      const match = await quarantine.matchContext(context);
      return match
        ? SecurityDecision.deny({ code: 'SECURITY_PRINCIPAL_QUARANTINED', message: 'The principal is quarantined.', severity: 'critical', reasons: [{ quarantine: match }] })
        : SecurityDecision.allow({ code: 'SECURITY_NOT_QUARANTINED' });
    }, { priority: -100 }),
    policy('admission', async (operation, context, runtime) => {
      if (!admission) return SecurityDecision.defer({ code: 'SECURITY_ADMISSION_UNAVAILABLE' });
      const result = await admission.admit(operation, context, runtime.options || {});
      return result.allowed
        ? SecurityDecision.allow({ code: 'SECURITY_ADMISSION_ALLOWED', metadata: result })
        : SecurityDecision.deny({ code: 'SECURITY_ADMISSION_DENIED', message: 'Security admission budget exceeded.', severity: 'medium', retryAfterMs: result.retryAfterMs, reasons: [{ admission: redact(result) }] });
    }, { priority: -80 }),
    policy('risk', async (_operation, context) => {
      if (!risk) return SecurityDecision.defer({ code: 'SECURITY_RISK_UNAVAILABLE' });
      const result = risk.evaluateContext(context);
      if (result.effect === 'quarantine') return SecurityDecision.deny({ code: 'SECURITY_RISK_QUARANTINE', severity: 'critical', riskScore: result.score, obligations: [{ type: 'quarantine' }], reasons: result.reasons });
      if (result.effect === 'deny') return SecurityDecision.deny({ code: 'SECURITY_RISK_DENIED', severity: 'high', riskScore: result.score, reasons: result.reasons });
      if (result.effect === 'challenge') return SecurityDecision.challenge({ code: 'SECURITY_RISK_CHALLENGE', riskScore: result.score, obligations: [{ type: 'step-up-authentication' }], reasons: result.reasons });
      return SecurityDecision.allow({ code: 'SECURITY_RISK_ALLOWED', riskScore: result.score, reasons: result.reasons });
    }, { priority: -70 }),
    policy('incident-mode', async (_operation, context, runtime) => {
      if (!incidents) return SecurityDecision.defer({ code: 'SECURITY_INCIDENTS_UNAVAILABLE' });
      const active = await incidents.activeForContext(context);
      if (!active.length) return SecurityDecision.allow({ code: 'SECURITY_NO_ACTIVE_INCIDENT' });
      const allow = new Set(runtime.options?.allowDuringIncident || ['security.incident.respond', 'security.incident.resolve']);
      if (allow.has(context?.operation)) return SecurityDecision.allow({ code: 'SECURITY_INCIDENT_OPERATION_ALLOWED' });
      return SecurityDecision.deny({ code: 'SECURITY_ACTIVE_INCIDENT', severity: active.some((item) => item.severity === 'critical') ? 'critical' : 'high', reasons: active.map((item) => ({ incidentId: item.id, severity: item.severity, status: item.status })) });
    }, { priority: -90 }),
    policy('access', async (operation, context, runtime) => {
      const service = typeof access === 'function' ? access() : access;
      if (!service) return SecurityDecision.deny({ code: 'SECURITY_ACCESS_UNAVAILABLE', message: 'Authorization service is unavailable.' });
      const ability = runtime.options?.ability || operation;
      const actor = context?.actor || context?.subject || null;
      const args = runtime.options?.args || [context?.resource].filter(Boolean);
      const result = await evaluateAccess(service, actor, ability, args, context);
      return result
        ? SecurityDecision.allow({ code: 'SECURITY_ACCESS_ALLOWED', policy: ability })
        : SecurityDecision.deny({ code: 'SECURITY_ACCESS_DENIED', message: `Ability '${ability}' was denied.`, severity: 'high', policy: ability });
    }),
  ];
}

function policy(name, evaluate, options = {}) { return { name, evaluate, ...options }; }

async function evaluateAccess(service, actor, ability, args, context) {
  for (const [method, methodArgs] of [
    ['allows', [ability, actor, ...args]],
    ['authorize', [actor, ability, ...args]],
    ['can', [actor, ability, ...args]],
    ['check', [ability, actor, ...args]],
  ]) {
    if (typeof service?.[method] !== 'function') continue;
    const result = await service[method](...methodArgs, context);
    if (result && typeof result === 'object' && 'allowed' in result) return result.allowed === true;
    return result === true;
  }
  const guard = service?.gate?.();
  if (guard && guard !== service) return await evaluateAccess(guard, actor, ability, args, context);
  return false;
}

export default registerBuiltInPolicies;
