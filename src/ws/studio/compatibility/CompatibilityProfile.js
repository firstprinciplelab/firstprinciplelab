'use strict';

import { deepFreeze } from '../support/index.js';

const BASE_LIMITS = deepFreeze({
  maxDefinitions: 10_000,
  maxApplications: 1_000,
  maxNamespaces: 1_024,
  maxEvents: 50_000,
  maxContractBytes: 1_048_576,
  maxManifestBytes: 16_777_216,
  maxGraphNodes: 100_000,
  maxGraphEdges: 500_000,
  maxIssues: 2_000,
});

const BASE = deepFreeze({
  name: 'compat',
  strictConfiguration: false,
  failFast: false,
  freezeDefinitions: false,
  allowLateRegistration: true,
  allowUnknownDefinitions: true,
  requireClientParity: false,
  requireAuthenticationForCommands: false,
  requireAuthorizationForMutations: false,
  requireExplicitAck: false,
  requireExplicitBackpressure: false,
  requireManifest: false,
  verifyManifestOnBoot: false,
  discoverOnBoot: true,
  registerDefinitionsOnBoot: false,
  sourceWatch: false,
  listenerOwnership: 'forbidden',
  backgroundOwnership: 'explicit-only',
  limits: BASE_LIMITS,
});

export const WS_STUDIO_COMPATIBILITY_PROFILES = deepFreeze({
  compat: BASE,
  enterprise: {
    ...BASE,
    name: 'enterprise',
    strictConfiguration: true,
    requireClientParity: true,
    requireAuthenticationForCommands: true,
    requireAuthorizationForMutations: true,
    requireExplicitAck: true,
    requireExplicitBackpressure: true,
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
    requireAuthenticationForCommands: true,
    requireAuthorizationForMutations: true,
    requireExplicitAck: true,
    requireExplicitBackpressure: true,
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
    requireAuthenticationForCommands: true,
    requireAuthorizationForMutations: true,
    requireExplicitAck: true,
    requireExplicitBackpressure: true,
    requireManifest: true,
    verifyManifestOnBoot: true,
  },
});

export function resolveWebSocketStudioCompatibility(name = 'enterprise') {
  const key = String(name || 'enterprise').trim().toLowerCase();
  return WS_STUDIO_COMPATIBILITY_PROFILES[key] || WS_STUDIO_COMPATIBILITY_PROFILES.enterprise;
}

export default resolveWebSocketStudioCompatibility;
