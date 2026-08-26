'use strict';

import { deepFreeze, deepMerge, isPlainObject } from '../support/safe.js';
import { SecurityConfigurationError } from '../support/errors.js';

const BASE = deepFreeze({
  name: 'compat',
  failClosed: false,
  boot: { mode: 'observe', minimumScore: 0, runPosture: false },
  capabilities: { required: [], unavailable: 'warning', probeFailure: 'warning' },
  policies: { unknown: 'allow', error: 'allow', defaultEffect: 'allow' },
  posture: { missingRequired: 'high', unhealthyCritical: 'critical', staleAfterMs: 300_000 },
  audit: { enabled: true, required: false, failClosed: false, chain: false, flushOnCritical: true },
  admission: { enabled: true, distributedRequired: false, failClosed: false },
  risk: { enabled: true, challengeAt: 55, denyAt: 80, quarantineAt: 95 },
  incidents: { enabled: true, distributedRequired: false, failClosed: false },
  cluster: { enabled: false, signed: true, failClosed: false },
  keys: { minimumBytes: 16, requireRotationMetadata: false, duplicatePurposePolicy: 'warning' },
  tenancy: { required: false, denyUnresolved: false, isolateAdmission: true, isolateIncidents: true },
  context: { trustForwardedHeaders: false, requireRequestId: false, attachToRequest: true },
  studio: { enabled: false, mutations: false, internalRoutes: false },
});

export const SECURITY_PROFILES = deepFreeze({
  compat: BASE,
  enterprise: deepMerge(BASE, {
    name: 'enterprise',
    boot: { mode: 'warn', minimumScore: 65 },
    capabilities: { unavailable: 'medium', probeFailure: 'high' },
    policies: { unknown: 'deny', error: 'deny', defaultEffect: 'deny' },
    audit: { required: true, failClosed: false, chain: true },
    admission: { failClosed: false },
    incidents: { failClosed: false },
    keys: { minimumBytes: 32, requireRotationMetadata: false },
    tenancy: { denyUnresolved: false },
  }),
  production: deepMerge(BASE, {
    name: 'production',
    failClosed: true,
    boot: { mode: 'block', minimumScore: 80, runPosture: true },
    capabilities: {
      required: ['auth', 'access', 'hash', 'http', 'logger', 'events'],
      unavailable: 'high',
      probeFailure: 'critical',
    },
    policies: { unknown: 'deny', error: 'deny', defaultEffect: 'deny' },
    audit: { required: true, failClosed: true, chain: true },
    admission: { distributedRequired: false, failClosed: true },
    risk: { challengeAt: 45, denyAt: 70, quarantineAt: 90 },
    incidents: { failClosed: true },
    cluster: { signed: true, failClosed: true },
    keys: { minimumBytes: 32, requireRotationMetadata: true, duplicatePurposePolicy: 'high' },
    tenancy: { denyUnresolved: true },
    context: { requireRequestId: true },
  }),
  strict: deepMerge(BASE, {
    name: 'strict',
    failClosed: true,
    boot: { mode: 'block', minimumScore: 90, runPosture: true },
    capabilities: {
      required: ['auth', 'access', 'hash', 'http', 'logger', 'events', 'config', 'validator'],
      unavailable: 'critical',
      probeFailure: 'critical',
    },
    policies: { unknown: 'deny', error: 'deny', defaultEffect: 'deny' },
    audit: { required: true, failClosed: true, chain: true },
    admission: { distributedRequired: true, failClosed: true },
    risk: { challengeAt: 35, denyAt: 60, quarantineAt: 80 },
    incidents: { distributedRequired: true, failClosed: true },
    cluster: { enabled: true, signed: true, failClosed: true },
    keys: { minimumBytes: 32, requireRotationMetadata: true, duplicatePurposePolicy: 'critical' },
    tenancy: { required: true, denyUnresolved: true },
    context: { requireRequestId: true },
  }),
  fips: deepMerge(BASE, {
    name: 'fips',
    failClosed: true,
    boot: { mode: 'block', minimumScore: 90, runPosture: true },
    capabilities: {
      required: ['auth', 'access', 'hash', 'http', 'logger', 'events', 'config', 'validator'],
      unavailable: 'critical',
      probeFailure: 'critical',
    },
    policies: { unknown: 'deny', error: 'deny', defaultEffect: 'deny' },
    audit: { required: true, failClosed: true, chain: true },
    admission: { distributedRequired: true, failClosed: true },
    incidents: { distributedRequired: true, failClosed: true },
    cluster: { enabled: true, signed: true, failClosed: true },
    keys: { minimumBytes: 32, requireRotationMetadata: true, duplicatePurposePolicy: 'critical', fips: true },
    tenancy: { required: true, denyUnresolved: true },
    context: { requireRequestId: true },
  }),
});

export function resolveSecurityProfile(profile = 'enterprise', overrides = {}) {
  const supplied = isPlainObject(profile) ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || 'enterprise';
  const preset = SECURITY_PROFILES[requested];
  if (!preset) {
    throw new SecurityConfigurationError(`Unsupported RawNode Security profile '${requested}'.`, {
      code: 'SECURITY_PROFILE_INVALID',
      details: { requested, supported: Object.keys(SECURITY_PROFILES) },
    });
  }
  return deepFreeze(deepMerge(preset, supplied || {}, overrides || {}, { name: requested }));
}

export default resolveSecurityProfile;
