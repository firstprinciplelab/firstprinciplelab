'use strict';

import { deepFreeze, deepMerge } from '../support/safe.js';
import { MicroserviceConfigurationError } from '../errors/MicroserviceError.js';

const BASE = deepFreeze({
  name: 'compat',
  strictContracts: false,
  freezeContracts: false,
  requireServiceVersion: false,
  requireContractHash: false,
  requireDeadlines: false,
  requireIdempotencyForCommands: false,
  allowAutomaticTransportFallback: true,
  allowUnsignedEnvelopes: true,
  failClosedDiscovery: false,
  failClosedSecurity: false,
  advertiseDegradedInstances: true,
  retryNonIdempotent: false,
  localFirst: true,
  requireDistributedRegistry: false,
  requireDurableWorkflowStore: false,
  requireDurableInbox: false,
  requireDurableIdempotency: false,
  requireDurableDeadLetters: false,
  minimumSigningKeyBytes: 16,
});

export const MICROSERVICE_COMPATIBILITY_PROFILES = deepFreeze({
  compat: BASE,
  enterprise: deepMerge(BASE, {
    name: 'enterprise',
    strictContracts: true,
    freezeContracts: true,
    requireServiceVersion: true,
    requireContractHash: true,
    requireDeadlines: true,
    requireIdempotencyForCommands: true,
    allowAutomaticTransportFallback: false,
    allowUnsignedEnvelopes: false,
    failClosedSecurity: true,
    advertiseDegradedInstances: false,
    minimumSigningKeyBytes: 32,
  }),
  production: deepMerge(BASE, {
    name: 'production',
    strictContracts: true,
    freezeContracts: true,
    requireServiceVersion: true,
    requireContractHash: true,
    requireDeadlines: true,
    requireIdempotencyForCommands: true,
    allowAutomaticTransportFallback: false,
    allowUnsignedEnvelopes: false,
    failClosedDiscovery: true,
    failClosedSecurity: true,
    advertiseDegradedInstances: false,
    requireDistributedRegistry: true,
    requireDurableWorkflowStore: true,
    requireDurableInbox: true,
    requireDurableIdempotency: true,
    requireDurableDeadLetters: true,
    minimumSigningKeyBytes: 32,
  }),
  strict: deepMerge(BASE, {
    name: 'strict',
    strictContracts: true,
    freezeContracts: true,
    requireServiceVersion: true,
    requireContractHash: true,
    requireDeadlines: true,
    requireIdempotencyForCommands: true,
    allowAutomaticTransportFallback: false,
    allowUnsignedEnvelopes: false,
    failClosedDiscovery: true,
    failClosedSecurity: true,
    advertiseDegradedInstances: false,
    requireDistributedRegistry: true,
    requireDurableWorkflowStore: true,
    requireDurableInbox: true,
    requireDurableIdempotency: true,
    requireDurableDeadLetters: true,
    minimumSigningKeyBytes: 32,
  }),
  test: deepMerge(BASE, {
    name: 'test',
    strictContracts: true,
    freezeContracts: false,
    requireServiceVersion: true,
    requireDeadlines: true,
    allowAutomaticTransportFallback: false,
    failClosedDiscovery: true,
  }),
});

export function resolveMicroserviceCompatibilityProfile(profile = 'enterprise', overrides = {}) {
  const supplied = profile && typeof profile === 'object' ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || 'enterprise';
  const preset = MICROSERVICE_COMPATIBILITY_PROFILES[requested];
  if (!preset) throw new MicroserviceConfigurationError(`Unsupported microservice profile '${requested}'.`, { code: 'MICROSERVICE_PROFILE_INVALID', details: { requested, supported: Object.keys(MICROSERVICE_COMPATIBILITY_PROFILES) } });
  return deepFreeze(deepMerge(preset, supplied || {}, overrides || {}, { name: requested }));
}

export default resolveMicroserviceCompatibilityProfile;
