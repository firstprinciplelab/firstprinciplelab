'use strict';

export default Object.freeze({
  enabled: true,
  profile: 'enterprise',
  strict: true,
  paths: Object.freeze({
    definitions: Object.freeze([
      'app/Cache/Definitions',
      'app/Cache/Keys',
      'app/Cache/Warmers',
      'app/Cache/Observers',
      'app/Cache/Policies',
      'app/Cache/Integrations',
      'app/Cache/Presets',
    ]),
    stories: Object.freeze(['resources/cache/stories']),
  }),
  manifest: Object.freeze({
    enabled: true,
    required: false,
    verifyOnBoot: false,
    path: 'storage/framework/cache-studio/manifests/cache-studio.json',
  }),
  safety: Object.freeze({
    failOnKeyCollision: true,
    failOnTenantLeak: true,
    failOnUnboundedCardinality: true,
    failOnMissingInvalidation: false,
    failOnRedisMismatch: false,
    failOnSensitiveUnencrypted: false,
    cliMutations: false,
    requireReason: true,
    allowedOperations: Object.freeze([]),
  }),
  studio: Object.freeze({
    host: '127.0.0.1',
    port: 0,
    requireToken: true,
    readOnly: true,
    allowRemote: false,
  }),
});
