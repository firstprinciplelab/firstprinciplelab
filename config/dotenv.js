'use strict';

/**
 * RawNode dotenv bootstrap configuration.
 *
 * DotenvServiceProvider imports this file before ConfigServiceProvider exists.
 * Environment-dependent defaults (production fail-fast, development watching,
 * SIGHUP reloads, and the active environment file) are therefore derived by
 * the provider only after it has read APP_ENV/NODE_ENV from the root .env.
 */
export default Object.freeze({
  // Deterministic source plan:
  // .env -> .env.d/*.env -> environment -> local -> env-local -> secrets
  layered: true,
  fragments: true,
  cascade: true,
  baseFile: '.env',
  fragmentDirectory: '.env.d',
  environmentDirectory: '.env.environments',
  envFileDynamic: true,
  envLocalFileDynamic: true,
  localFile: '.env.local',
  secretFiles: ['.env.secrets.local'],

  // Existing process-manager/container variables always win over file values.
  processEnvPrecedence: true,
  policyIncludesProcessEnv: true,

  // Duplicate definitions inside one file are always mistakes. Higher-priority
  // layer overrides remain intentional and are retained in provenance.
  sameFileDuplicatePolicy: 'error',
  missingFilePolicy: 'ignore',
  protectedKeys: ['APP_ENV', 'NODE_ENV', 'DOTENV_*'],

  // Whole-snapshot expansion and transactional commit.
  strictInterpolation: true,
  preserveUnresolved: false,
  rollbackOnFailure: true,
  unsetRemoved: true,
  enforceRoot: true,

  // Resource limits defend against accidental or hostile oversized inputs.
  maxFragments: 256,
  maxFileBytes: '16mb',
  maxLineBytes: '1mb',
  maxInterpolationDepth: 64,
  batchSize: 64,

  eagerLoad: true,
  warnUnknown: false,
  maskSensitive: true,
  emitConfigInEvents: false,
  auditSecretAccess: false,

  // The provider enables watching only outside production by default.
  watchPersistent: true,
  debounceMs: 150,

  policy: Object.freeze({
    checkFilePermissions: true,
  }),
});
