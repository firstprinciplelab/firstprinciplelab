'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'off', 'disabled']);
const bool = (name, fallback = false) => { const value = process.env[name]; if (value == null || value === '') return fallback; const normalized = String(value).trim().toLowerCase(); if (TRUE.has(normalized)) return true; if (FALSE.has(normalized)) return false; return fallback; };
const int = (name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => { const source = String(process.env[name] ?? '').trim(); if (!/^[+-]?\d+$/.test(source)) return fallback; const value = Number(source); return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback; };
const csv = (name, fallback = []) => process.env[name] == null || process.env[name] === '' ? [...fallback] : [...new Set(String(process.env[name]).split(',').map((item) => item.trim()).filter(Boolean))];

export default Object.freeze({
  enabled: bool('ENVIRONMENT_STUDIO_ENABLED', true),
  profile: process.env.ENVIRONMENT_STUDIO_PROFILE || 'enterprise',
  strict: bool('ENVIRONMENT_STUDIO_STRICT', false),
  definitionsPaths: Object.freeze(csv('ENVIRONMENT_STUDIO_DEFINITIONS_PATHS', ['app/Environment/Definitions'])),
  storiesPaths: Object.freeze(csv('ENVIRONMENT_STUDIO_STORIES_PATHS', ['resources/environment/stories'])),
  manifest: Object.freeze({
    path: process.env.ENVIRONMENT_STUDIO_MANIFEST_PATH || 'storage/framework/environment-studio/manifests/environment-studio.json',
    required: bool('ENVIRONMENT_STUDIO_MANIFEST_REQUIRED', false),
    verifyOnBoot: bool('ENVIRONMENT_STUDIO_MANIFEST_VERIFY_ON_BOOT', false),
  }),
  limits: Object.freeze({ definitions: int('ENVIRONMENT_STUDIO_MAX_DEFINITIONS', 4096, 1, 100000), fragments: int('ENVIRONMENT_STUDIO_MAX_FRAGMENTS', 256, 1, 10000) }),
  policy: Object.freeze({
    failOnUnknownKey: bool('ENVIRONMENT_STUDIO_FAIL_ON_UNKNOWN_KEY', false),
    failOnPrefixCollision: bool('ENVIRONMENT_STUDIO_FAIL_ON_PREFIX_COLLISION', true),
    failOnBootstrapContamination: bool('ENVIRONMENT_STUDIO_FAIL_ON_BOOTSTRAP_CONTAMINATION', false),
    failOnSecretMisplacement: bool('ENVIRONMENT_STUDIO_FAIL_ON_SECRET_MISPLACEMENT', true),
  }),
  studio: Object.freeze({
    host: process.env.ENVIRONMENT_STUDIO_HOST || '127.0.0.1',
    port: int('ENVIRONMENT_STUDIO_PORT', 0, 0, 65535),
    requireToken: bool('ENVIRONMENT_STUDIO_REQUIRE_TOKEN', true),
    readOnly: bool('ENVIRONMENT_STUDIO_READ_ONLY', true),
    allowRemote: bool('ENVIRONMENT_STUDIO_ALLOW_REMOTE', false),
  }),
});
