'use strict';
import { deepFreeze, isPlainObject } from '../support/safe.js';
import { HelperConfigurationError } from '../errors/HelperError.js';
const BASE = deepFreeze({ name: 'compat', collisionPolicy: 'preserve', aliasCollisionPolicy: 'preserve', allowLateRegistration: true, freezeAfterCompile: false, compileOnBoot: true, strictContext: false, allowSingleRuntimeFallback: true, validateDependencies: false, validateCapabilities: false, protectReservedNames: false, viewExposure: true, browserExposure: true, globalInjection: false, metrics: false, flightRecorder: false, exactAsyncContracts: true, unknownHelperPolicy: 'throw', missingCapabilityPolicy: 'throw' });
export const HELPER_COMPATIBILITY_PROFILES = deepFreeze({
  compat: BASE,
  enterprise: { ...BASE, name: 'enterprise', collisionPolicy: 'error', aliasCollisionPolicy: 'error', validateDependencies: true, protectReservedNames: true, metrics: true, flightRecorder: true },
  production: { ...BASE, name: 'production', collisionPolicy: 'error', aliasCollisionPolicy: 'error', allowLateRegistration: false, freezeAfterCompile: true, strictContext: true, validateDependencies: true, protectReservedNames: true, metrics: true, flightRecorder: true },
  strict: { ...BASE, name: 'strict', collisionPolicy: 'error', aliasCollisionPolicy: 'error', allowLateRegistration: false, freezeAfterCompile: true, strictContext: true, allowSingleRuntimeFallback: false, validateDependencies: true, validateCapabilities: true, protectReservedNames: true, metrics: true, flightRecorder: true },
  test: { ...BASE, name: 'test', collisionPolicy: 'replace', aliasCollisionPolicy: 'replace', validateDependencies: true, metrics: true },
});
export function resolveHelperCompatibilityProfile(profile = 'enterprise', overrides = {}) {
  const supplied = isPlainObject(profile) ? profile : null;
  const requested = typeof profile === 'string' ? profile : supplied?.name || 'enterprise';
  const preset = HELPER_COMPATIBILITY_PROFILES[requested];
  if (!preset) throw new HelperConfigurationError(`Unsupported RawNode Helper profile '${requested}'.`, { code: 'HELPER_PROFILE_INVALID', details: { requested, supported: Object.keys(HELPER_COMPATIBILITY_PROFILES) } });
  return deepFreeze({ ...preset, ...(supplied || {}), ...(isPlainObject(overrides) ? overrides : {}), name: requested });
}
export const resolveCompatibilityProfile = resolveHelperCompatibilityProfile;
export default resolveHelperCompatibilityProfile;
