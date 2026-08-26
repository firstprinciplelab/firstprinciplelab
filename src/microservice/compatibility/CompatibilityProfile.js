'use strict';

import { deepFreeze, deepMerge } from '../support/safe.js';
import { MicroserviceConfigurationError } from '../errors/MicroserviceError.js';

const BASE = deepFreeze({
  name: 'compat',
  strictContracts: false,
  freezeContracts: false,
  requireServiceVersion: false,
  requireOperationVersion: false,
  requireContractHash: false,
  requireAttemptIdentity: false,
  requireDeadlines: false,
  requireIdempotencyForCommands: false,
  allowAutomaticTransportFallback: true,
  // Legacy aggregate flag retained for compatibility. Local/remote flags are
  // authoritative when explicitly present.
  allowUnsignedEnvelopes: true,
  allowUnsignedLocalEnvelopes: true,
  allowUnsignedRemoteEnvelopes: true,
  requireSigningKeyAtBoot: false,
  failClosedDiscovery: false,
  allowStaleDiscovery: true,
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
    requireOperationVersion: true,
    requireContractHash: true,
    requireAttemptIdentity: true,
    requireDeadlines: true,
    requireIdempotencyForCommands: true,
    allowAutomaticTransportFallback: false,
    allowUnsignedEnvelopes: false,
    // In-process dispatch is already inside the same trust boundary. Remote
    // envelopes are signed; this lets enterprise local development remain
    // useful without weakening network admission.
    allowUnsignedLocalEnvelopes: true,
    allowUnsignedRemoteEnvelopes: false,
    failClosedSecurity: true,
    advertiseDegradedInstances: false,
    minimumSigningKeyBytes: 32,
  }),
  production: deepMerge(BASE, {
    name: 'production',
    strictContracts: true,
    freezeContracts: true,
    requireServiceVersion: true,
    requireOperationVersion: true,
    requireContractHash: true,
    requireAttemptIdentity: true,
    requireDeadlines: true,
    requireIdempotencyForCommands: true,
    allowAutomaticTransportFallback: false,
    allowUnsignedEnvelopes: false,
    allowUnsignedLocalEnvelopes: false,
    allowUnsignedRemoteEnvelopes: false,
    requireSigningKeyAtBoot: true,
    failClosedDiscovery: true,
    allowStaleDiscovery: false,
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
    requireOperationVersion: true,
    requireContractHash: true,
    requireAttemptIdentity: true,
    requireDeadlines: true,
    requireIdempotencyForCommands: true,
    allowAutomaticTransportFallback: false,
    allowUnsignedEnvelopes: false,
    allowUnsignedLocalEnvelopes: false,
    allowUnsignedRemoteEnvelopes: false,
    requireSigningKeyAtBoot: true,
    failClosedDiscovery: true,
    allowStaleDiscovery: false,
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
    requireOperationVersion: true,
    requireAttemptIdentity: true,
    requireDeadlines: true,
    allowAutomaticTransportFallback: false,
    failClosedDiscovery: true,
    allowStaleDiscovery: false,
    advertiseDegradedInstances: false,
  }),
});

export function resolveMicroserviceCompatibilityProfile(profile = 'enterprise', overrides = {}) {
  const supplied = profile && typeof profile === 'object' ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || 'enterprise';
  const preset = MICROSERVICE_COMPATIBILITY_PROFILES[requested];
  if (!preset) {
    throw new MicroserviceConfigurationError(`Unsupported microservice profile '${requested}'.`, {
      code: 'MICROSERVICE_PROFILE_INVALID',
      details: { requested, supported: Object.keys(MICROSERVICE_COMPATIBILITY_PROFILES) },
    });
  }
  const resolved = deepMerge(preset, supplied || {}, overrides || {}, { name: requested });
  // Preserve the aggregate compatibility flag while allowing explicit local
  // and remote policy to be more precise.
  if (resolved.allowUnsignedLocalEnvelopes == null) {
    resolved.allowUnsignedLocalEnvelopes = resolved.allowUnsignedEnvelopes !== false;
  }
  if (resolved.allowUnsignedRemoteEnvelopes == null) {
    resolved.allowUnsignedRemoteEnvelopes = resolved.allowUnsignedEnvelopes !== false;
  }
  return deepFreeze(resolved);
}

export default resolveMicroserviceCompatibilityProfile;
