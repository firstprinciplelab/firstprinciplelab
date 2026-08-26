'use strict';

const BASE_LIMITS = Object.freeze({
  maxTokenBytes: 128 * 1024,
  maxHeaderBytes: 16 * 1024,
  maxPayloadBytes: 96 * 1024,
  maxSignatureBytes: 16 * 1024,
  maxJsonDepth: 32,
  maxJsonKeys: 4096,
  maxArrayItems: 10000,
  maxStringBytes: 64 * 1024,
  maxKidBytes: 512,
  maxTenantIdBytes: 512,
});

const V1 = Object.freeze({
  name: 'v1',
  strictBase64Url: false,
  strictUtf8: false,
  rejectDuplicateHeaderKeys: false,
  rejectDangerousKeys: false,
  strictClaimTypes: false,
  strictExpirationBoundary: false,
  requireAlgorithmAllowList: false,
  requireTokenType: false,
  optionalInvalidCredentials: 'ignore',
  minimumHmacBytes: 0,
  minimumRsaBits: 0,
  allowPrivateJwks: false,
  allowSymmetricJwks: false,
  failClosedRevocation: false,
  limits: BASE_LIMITS,
});

export const COMPATIBILITY_PROFILES = Object.freeze({
  v1: V1,
  compat: V1,
  strict: Object.freeze({
    ...V1,
    name: 'strict',
    strictBase64Url: true,
    strictUtf8: true,
    rejectDuplicateHeaderKeys: true,
    rejectDangerousKeys: true,
    strictClaimTypes: true,
    strictExpirationBoundary: true,
    optionalInvalidCredentials: 'reject',
    minimumHmacBytes: 32,
    minimumRsaBits: 2048,
  }),
  production: Object.freeze({
    ...V1,
    name: 'production',
    strictBase64Url: true,
    strictUtf8: true,
    rejectDuplicateHeaderKeys: true,
    rejectDangerousKeys: true,
    strictClaimTypes: true,
    strictExpirationBoundary: true,
    requireAlgorithmAllowList: true,
    optionalInvalidCredentials: 'reject',
    minimumHmacBytes: 32,
    minimumRsaBits: 2048,
    failClosedRevocation: true,
    limits: Object.freeze({ ...BASE_LIMITS, maxTokenBytes: 64 * 1024, maxPayloadBytes: 48 * 1024 }),
  }),
  fips: Object.freeze({
    ...V1,
    name: 'fips',
    strictBase64Url: true,
    strictUtf8: true,
    rejectDuplicateHeaderKeys: true,
    rejectDangerousKeys: true,
    strictClaimTypes: true,
    strictExpirationBoundary: true,
    requireAlgorithmAllowList: true,
    optionalInvalidCredentials: 'reject',
    minimumHmacBytes: 32,
    minimumRsaBits: 2048,
    failClosedRevocation: true,
    allowedAlgorithms: Object.freeze([
      'HS256', 'HS384', 'HS512',
      'RS256', 'RS384', 'RS512',
      'PS256', 'PS384', 'PS512',
      'ES256', 'ES384', 'ES512',
    ]),
    limits: Object.freeze({ ...BASE_LIMITS, maxTokenBytes: 64 * 1024, maxPayloadBytes: 48 * 1024 }),
  }),
});

function mergeLimits(base, supplied, overrides) {
  return Object.freeze({
    ...(base || BASE_LIMITS),
    ...(supplied || {}),
    ...(overrides || {}),
  });
}

export function resolveCompatibilityProfile(profile = 'v1', overrides = {}) {
  const supplied = profile && typeof profile === 'object' ? profile : null;
  const requestedName = typeof profile === 'string' ? profile : supplied?.name || 'v1';
  const preset = COMPATIBILITY_PROFILES[requestedName] || COMPATIBILITY_PROFILES.v1;
  const result = {
    ...preset,
    ...(supplied || {}),
    ...(overrides || {}),
    name: requestedName,
  };
  result.limits = mergeLimits(preset.limits, supplied?.limits, overrides?.limits);
  if (Array.isArray(result.allowedAlgorithms)) result.allowedAlgorithms = Object.freeze([...result.allowedAlgorithms]);
  return Object.freeze(result);
}

export default resolveCompatibilityProfile;

export function resolveProfileFromOptions(options = {}) {
  const candidate = options.compatibilityProfile ?? options.compatibility ?? options.securityProfile
    ?? ((typeof options.profile === 'string' && Object.prototype.hasOwnProperty.call(COMPATIBILITY_PROFILES, options.profile)) ? options.profile : undefined)
    ?? ((options.profile && typeof options.profile === 'object' && ('strictBase64Url' in options.profile || 'strictClaimTypes' in options.profile)) ? options.profile : undefined)
    ?? 'v1';
  return resolveCompatibilityProfile(candidate, options.compatibilityOverrides || {});
}
