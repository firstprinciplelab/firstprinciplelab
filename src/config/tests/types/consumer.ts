import rawConfig, { auditEnvText as auditFromRoot, createConfig, PatchKeyRing, ConfigKernel } from 'rawnode-config';
import { MemoryNonceStore } from 'rawnode-config/security';
import { createTestConfig } from 'rawnode-config/testing';

const config = createConfig({ profile: 'strict', allowSet: true });
config.loadSnapshot({ app: { port: 3000 }, features: { enabled: false } });
const port: number | undefined = config.getInteger('app.port');
config('app').get('port');
config.subscribe('features.enabled', (value) => { Boolean(value); });
void config.transaction((tx) => tx.set('features.enabled', true));
const ring = new PatchKeyRing({ hmacKey: 'x'.repeat(32), kid: 'primary' });
ring.snapshot();
new MemoryNonceStore();
new ConfigKernel();
createTestConfig({ ok: true });
rawConfig.get('app.port');
void port;

import enterpriseConfig from 'rawnode-config/config';
import { resolveCompatibilityProfile } from 'rawnode-config/compatibility';
import { ConfigMetrics } from 'rawnode-config/observability';
import { DistributedConfigCoordinator } from 'rawnode-config/control-plane';
import { auditEnvText as auditFromSubpath } from 'rawnode-config/env';
void enterpriseConfig.profile;
resolveCompatibilityProfile('strict');
new ConfigMetrics();
void DistributedConfigCoordinator;
auditFromSubpath('APP_ENV=test');

const rootAudit = auditFromRoot('APP_ENV=test');
void rootAudit;
