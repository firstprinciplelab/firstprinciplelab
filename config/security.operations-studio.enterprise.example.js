'use strict';
const yes = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const bool = (name, fallback) => process.env[name] == null || process.env[name] === '' ? fallback : yes.has(String(process.env[name]).trim().toLowerCase());
const int = (name, fallback) => Number.isSafeInteger(Number(process.env[name])) ? Number(process.env[name]) : fallback;
const profile = process.env.SECURITY_STUDIO_PROFILE || process.env.SECURITY_PROFILE || 'enterprise';
const strict = ['production', 'strict', 'fips'].includes(profile.toLowerCase());
export default Object.freeze({
  enabled: bool('SECURITY_STUDIO_VNEXT_ENABLED', true),
  profile,
  strict: bool('SECURITY_STUDIO_STRICT', true),
  manifestPath: process.env.SECURITY_STUDIO_MANIFEST_PATH || 'storage/framework/security-studio/manifests/security-operations-studio.json',
  manifestRequired: bool('SECURITY_STUDIO_MANIFEST_REQUIRED', false),
  maxDefinitions: int('SECURITY_STUDIO_MAX_DEFINITIONS', 10000),
  maxManifestBytes: int('SECURITY_STUDIO_MAX_MANIFEST_BYTES', 16777216),
  legacyGuard: bool('SECURITY_STUDIO_GUARD_LEGACY_MUTATIONS', true),
  requireMfa: bool('SECURITY_STUDIO_REQUIRE_MFA', strict),
  requireRecentAuthentication: bool('SECURITY_STUDIO_REQUIRE_RECENT_AUTH', strict),
  requireTwoPerson: bool('SECURITY_STUDIO_REQUIRE_TWO_PERSON', strict),
  requirePlanInput: bool('SECURITY_STUDIO_REQUIRE_PLAN_INPUT', strict),
  enforceAuthorization: bool('SECURITY_STUDIO_ENFORCE_AUTHORIZATION', strict),
  host: process.env.SECURITY_STUDIO_HOST || '127.0.0.1',
  port: int('SECURITY_STUDIO_PORT', 0),
});
