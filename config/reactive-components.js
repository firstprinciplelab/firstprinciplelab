'use strict';

const bool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
};

const int = (name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
};

const development = (process.env.APP_ENV || process.env.NODE_ENV || 'production') !== 'production';

export default Object.freeze({
  enabled: bool('REACTIVE_COMPONENTS_ENABLED', true),
  profile: process.env.REACTIVE_COMPONENTS_PROFILE || (development ? 'development' : 'production'),

  registry: Object.freeze({
    duplicate: process.env.REACTIVE_COMPONENTS_DUPLICATE || 'error',
    maxDefinitions: int('REACTIVE_COMPONENTS_MAX_DEFINITIONS', 4096, 1),
    maxInstances: int('REACTIVE_COMPONENTS_MAX_INSTANCES', 100_000, 1),
    maxPropsBytes: int('REACTIVE_COMPONENTS_MAX_PROPS_BYTES', 64 * 1024, 128),
    maxStateBytes: int('REACTIVE_COMPONENTS_MAX_STATE_BYTES', 512 * 1024, 1024),
    maxStateDepth: int('REACTIVE_COMPONENTS_MAX_STATE_DEPTH', 32, 1, 128),
    maxStateKeys: int('REACTIVE_COMPONENTS_MAX_STATE_KEYS', 8192, 1),
    mutationBatchSize: int('REACTIVE_COMPONENTS_MUTATION_BATCH', 256, 1),
    mutationBudgetMs: int('REACTIVE_COMPONENTS_MUTATION_BUDGET_MS', 5, 1, 1000),
    maxMutationQueue: int('REACTIVE_COMPONENTS_MUTATION_QUEUE', 20_000, 64),
    includeStateInDiagnostics: bool('REACTIVE_COMPONENTS_DIAGNOSTIC_STATE', false),
    development,
    rendering: Object.freeze({
      maxHtmlBytes: int('REACTIVE_COMPONENTS_MAX_HTML_BYTES', 512 * 1024, 1024),
      maxOperations: int('REACTIVE_COMPONENTS_MAX_MORPH_OPERATIONS', 100_000, 100),
      allowPlainStringTemplates: bool('REACTIVE_COMPONENTS_ALLOW_STRING_TEMPLATES', true),
    }),
  }),

  boot: Object.freeze({
    observe: bool('REACTIVE_COMPONENTS_OBSERVE', true),
    freeze: bool('REACTIVE_COMPONENTS_FREEZE', !development),
  }),

  live: Object.freeze({
    timeoutMs: int('REACTIVE_COMPONENTS_LIVE_TIMEOUT_MS', 15_000, 100),
    requireSignedSnapshot: bool('REACTIVE_COMPONENTS_LIVE_REQUIRE_SIGNATURE', true),
    waitForPatch: bool('REACTIVE_COMPONENTS_LIVE_WAIT_FOR_PATCH', true),
  }),
});
