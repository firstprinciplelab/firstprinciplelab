'use strict';

/**
 * RawNode Console compatibility profiles.
 *
 * Compatibility is the default contract. Enterprise and production strengthen
 * lifecycle, observability and deployment behavior without changing how the
 * existing command surface parses arguments or receives legacy options.
 * `strict` is the opt-in contract-enforcement profile.
 */
const BASE = Object.freeze({
  name: 'compat',
  duplicatePolicy: 'priority',
  aliasConflictPolicy: 'priority',
  rejectUnknownOptions: false,
  validateRequiredArguments: false,
  rejectExtraArguments: false,
  allowLateRegistration: true,
  freezeAfterFinalize: false,
  legacyProcessExitCode: true,
  legacyConstructorProbe: true,
  legacyHandlerArguments: true,
  legacyGlobalArgvFallback: true,
  serializeLegacyProcessState: true,
  captureMachineOutput: true,
  guardProcessExit: true,
  strictJson: true,
  discoverInProduction: true,
  requireManifestIntegrity: false,
  failOnDiscoveryError: false,
  failOnUnresolvableBinding: false,
  diagnostics: true,
  metrics: true,
  audit: false,
  destructiveConfirmation: false,
  sanitizeTerminalOutput: false,
  refreshTaggedCommandsOnDispatch: true,
});

export const CONSOLE_COMPATIBILITY_PROFILES = Object.freeze({
  compat: BASE,

  enterprise: Object.freeze({
    ...BASE,
    name: 'enterprise',
    discoverInProduction: false,
    audit: true,
    destructiveConfirmation: true,
    sanitizeTerminalOutput: true,
  }),

  production: Object.freeze({
    ...BASE,
    name: 'production',
    allowLateRegistration: false,
    freezeAfterFinalize: true,
    discoverInProduction: false,
    requireManifestIntegrity: true,
    audit: true,
    destructiveConfirmation: true,
    sanitizeTerminalOutput: true,
    refreshTaggedCommandsOnDispatch: false,
  }),

  strict: Object.freeze({
    ...BASE,
    name: 'strict',
    duplicatePolicy: 'error',
    aliasConflictPolicy: 'error',
    rejectUnknownOptions: true,
    validateRequiredArguments: true,
    rejectExtraArguments: true,
    allowLateRegistration: false,
    freezeAfterFinalize: true,
    legacyProcessExitCode: false,
    legacyConstructorProbe: false,
    legacyHandlerArguments: false,
    legacyGlobalArgvFallback: false,
    serializeLegacyProcessState: true,
    discoverInProduction: false,
    requireManifestIntegrity: true,
    failOnDiscoveryError: true,
    failOnUnresolvableBinding: true,
    audit: true,
    destructiveConfirmation: true,
    sanitizeTerminalOutput: true,
    refreshTaggedCommandsOnDispatch: false,
  }),
});

export function resolveConsoleCompatibilityProfile(profile = 'compat', overrides = {}) {
  const requested = typeof profile === 'string' ? profile : profile?.name || 'compat';
  const name = Object.prototype.hasOwnProperty.call(CONSOLE_COMPATIBILITY_PROFILES, requested)
    ? requested
    : 'compat';
  const preset = CONSOLE_COMPATIBILITY_PROFILES[name];
  const supplied = profile && typeof profile === 'object' ? profile : null;
  return Object.freeze({ ...preset, ...(supplied || {}), ...(overrides || {}), name });
}

export default resolveConsoleCompatibilityProfile;
