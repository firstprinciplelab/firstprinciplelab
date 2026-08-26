'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfig } from '../../index.js';
import { FakeSecretProvider } from '../../src/enterprise/testing/index.js';

test('production request views require a trusted tenant resolver', async () => {
  const untrusted = createConfig({ profile: 'production', enterprise: { production: true, lastKnownGood: false } });
  try {
    assert.throws(
      () => untrusted.loadSnapshot({ tenants: { acme: { feature: { enabled: true } } } }, { profile: 'production', lastKnownGood: false }),
      (error) => error?.code === 'CONFIG_POLICY_REJECTED'
        && error.details?.errors?.some?.((item) => item.code === 'CONFIG_TENANT_RESOLVER_REQUIRED'),
    );
  } finally { await untrusted.close(); }

  const trusted = createConfig({ profile: 'production', tenantResolver: async (request) => request.auth.tenantId, enterprise: { production: true, tenantResolver: async (request) => request.auth.tenantId } });
  try {
    trusted.loadSnapshot({ tenants: { acme: { feature: { enabled: true } } } }, { profile: 'production', tenantResolver: async (request) => request.auth.tenantId });
    const view = await trusted.forRequestAsync({ auth: { tenantId: 'acme' } });
    assert.equal(view.get('feature.enabled'), true);
  } finally { await trusted.close(); }
});

test('secret references resolve through registered providers without entering snapshots', async () => {
  const config = createConfig();
  const provider = new FakeSecretProvider({ jwt: 'resolved-secret' });
  try {
    config.registerSecretProvider('memory', provider);
    const ref = config.secretRef('memory', 'jwt');
    const resolved = await config.resolveSecretRef(ref);
    assert.equal(resolved, 'resolved-secret');
    assert.equal(config.snapshot().jwt, undefined);
  } finally { await config.close(); }
});
