'use strict';

import { deepFreeze } from '../support/index.js';

const BASE_LIMITS = deepFreeze({
  maxDefinitions: 20_000,
  maxApplications: 2_000,
  maxEndpoints: 50_000,
  maxContractBytes: 1_048_576,
  maxManifestBytes: 33_554_432,
  maxGraphNodes: 100_000,
  maxGraphEdges: 500_000,
  maxIssues: 5_000,
});

const BASE = deepFreeze({
  name: 'compat',
  strictConfiguration: false,
  failFast: false,
  freezeDefinitions: false,
  allowLateRegistration: true,
  allowUnknownDefinitions: true,
  requireClientParity: false,
  requireRequestLimits: false,
  requireResponseLimits: false,
  requireExplicitTimeouts: false,
  requireMutationIdempotency: false,
  requireSessionCsrf: false,
  requireManifest: false,
  verifyManifestOnBoot: false,
  discoverOnBoot: true,
  registerDefinitionsOnBoot: false,
  sourceWatch: false,
  listenerOwnership: 'forbidden',
  backgroundOwnership: 'explicit-only',
  limits: BASE_LIMITS,
});

export const HTTP_STUDIO_COMPATIBILITY_PROFILES = deepFreeze({
  compat: BASE,
  enterprise: {
    ...BASE,
    name: 'enterprise',
    strictConfiguration: true,
    requireClientParity: true,
    requireRequestLimits: true,
    requireResponseLimits: true,
    requireExplicitTimeouts: true,
    requireMutationIdempotency: true,
    requireSessionCsrf: true,
  },
  production: {
    ...BASE,
    name: 'production',
    strictConfiguration: true,
    failFast: true,
    freezeDefinitions: true,
    allowLateRegistration: false,
    allowUnknownDefinitions: false,
    requireClientParity: true,
    requireRequestLimits: true,
    requireResponseLimits: true,
    requireExplicitTimeouts: true,
    requireMutationIdempotency: true,
    requireSessionCsrf: true,
    requireManifest: true,
    verifyManifestOnBoot: true,
    discoverOnBoot: false,
  },
  strict: {
    ...BASE,
    name: 'strict',
    strictConfiguration: true,
    failFast: true,
    freezeDefinitions: true,
    allowLateRegistration: false,
    allowUnknownDefinitions: false,
    requireClientParity: true,
    requireRequestLimits: true,
    requireResponseLimits: true,
    requireExplicitTimeouts: true,
    requireMutationIdempotency: true,
    requireSessionCsrf: true,
    requireManifest: true,
    verifyManifestOnBoot: true,
  },
});

export function resolveHttpStudioCompatibility(name = 'enterprise') {
  const key = String(name || 'enterprise').trim().toLowerCase();
  return HTTP_STUDIO_COMPATIBILITY_PROFILES[key] || HTTP_STUDIO_COMPATIBILITY_PROFILES.enterprise;
}

export default resolveHttpStudioCompatibility;
