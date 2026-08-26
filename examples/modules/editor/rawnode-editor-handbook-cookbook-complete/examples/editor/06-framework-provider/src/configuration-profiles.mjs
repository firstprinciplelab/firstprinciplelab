'use strict';

import {
  EDITOR_CONFIG_PROFILES,
  createEditorConfig,
  validateEditorConfig,
} from 'rawnode/editor';

const profiles = Array.from(EDITOR_CONFIG_PROFILES);
const snapshots = Object.fromEntries(profiles.map((profile) => {
  const config = createEditorConfig({ profile });
  return [profile, {
    routes: config.routes.enabled,
    realtime: config.realtime.enabled,
    outboxWorker: config.outbox.worker,
    authentication: config.security.requireAuthentication,
    defaultAuthorization: config.security.defaultAuthorization,
  }];
}));
const productionValidation = validateEditorConfig(createEditorConfig({ profile: 'production' }));

process.stdout.write(`${JSON.stringify({
  coreProfiles: profiles,
  foundationAliases: { enterprise: 'production' },
  coreStrictProfileAvailable: false,
  snapshots,
  productionValid: productionValidation.ok,
}, null, 2)}\n`);
