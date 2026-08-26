'use strict';

export default Object.freeze({
  enabled: true,
  profile: 'enterprise',
  strict: false,
  definitionsPaths: Object.freeze(['app/Environment/Definitions']),
  storiesPaths: Object.freeze(['resources/environment/stories']),
  manifest: Object.freeze({
    path: 'storage/framework/environment-studio/manifests/environment-studio.json',
    required: false,
    verifyOnBoot: false,
  }),
  policy: Object.freeze({
    failOnUnknownKey: false,
    failOnPrefixCollision: true,
    failOnBootstrapContamination: false,
    failOnSecretMisplacement: true,
  }),
  studio: Object.freeze({
    host: '127.0.0.1',
    port: 0,
    requireToken: true,
    readOnly: true,
    allowRemote: false,
  }),
});
